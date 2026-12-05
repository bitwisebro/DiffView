/**
 * DiffView Core Diff Engine
 * Pure JavaScript, zero-dependency line & word-level diffing (Linear-Space Myers O(ND)).
 * Works in browser (window.DiffEngine), Web Workers (self.DiffEngine), and CommonJS (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DiffEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_MAX_EDIT_DISTANCE = 10000;
  const DEFAULT_WORD_DIFF_TOKEN_LIMIT = 600;

  class DiffCancelledError extends Error {
    constructor(message) {
      super(message || 'Diff computation cancelled');
      this.name = 'DiffCancelledError';
      this.code = 'DIFF_CANCELLED';
    }
  }

  /**
   * Normalize line endings to \n and split into lines.
   * Returns [] for empty string so empty files have 0 lines.
   */
  function splitLines(text) {
    if (!text) return [];
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  }

  /**
   * Normalize a line for comparison according to options.
   */
  function normalizeLine(line, options) {
    let result = line;
    if (options.ignoreWhitespace) {
      result = result.replace(/\s+/g, ' ').trim();
    }
    if (options.ignoreCase) {
      result = result.toLowerCase();
    }
    return result;
  }

  /**
   * Intern array elements into dense 32-bit integer IDs so inner Myers loops
   * compare integers instead of arbitrary strings.
   */
  function internSequences(a, b) {
    const map = new Map();
    let nextId = 1;
    const idsA = new Int32Array(a.length);
    const idsB = new Int32Array(b.length);

    for (let i = 0; i < a.length; i++) {
      const val = a[i];
      let id = map.get(val);
      if (id === undefined) {
        id = nextId++;
        map.set(val, id);
      }
      idsA[i] = id;
    }

    for (let j = 0; j < b.length; j++) {
      const val = b[j];
      let id = map.get(val);
      if (id === undefined) {
        id = nextId++;
        map.set(val, id);
      }
      idsB[j] = id;
    }

    return { idsA, idsB };
  }

  /**
   * Myers O(ND) diff algorithm using linear-space divide-and-conquer (O(N+M) memory).
   * Returns a list of operations: { type: 'equal'|'delete'|'insert', oldIndex, newIndex, value }.
   *
   * Third argument may be an equality function (legacy signature) or an options object:
   *   { equals?: (x, y) => boolean, maxEditDistance?: number, shouldCancel?: () => boolean }
   */
  function myersDiff(a, b, equalsOrOptions) {
    let customEq = null;
    let maxEditDistance = DEFAULT_MAX_EDIT_DISTANCE;
    let shouldCancel = null;

    if (typeof equalsOrOptions === 'function') {
      customEq = equalsOrOptions;
    } else if (equalsOrOptions && typeof equalsOrOptions === 'object') {
      if (typeof equalsOrOptions.equals === 'function') {
        customEq = equalsOrOptions.equals;
      }
      if (typeof equalsOrOptions.maxEditDistance === 'number' && equalsOrOptions.maxEditDistance > 0) {
        maxEditDistance = equalsOrOptions.maxEditDistance;
      }
      if (typeof equalsOrOptions.shouldCancel === 'function') {
        shouldCancel = equalsOrOptions.shouldCancel;
      }
    }

    const n = a.length;
    const m = b.length;

    if (n === 0 && m === 0) return [];
    if (n === 0) {
      return b.map((val, j) => ({ type: 'insert', oldIndex: -1, newIndex: j, value: val }));
    }
    if (m === 0) {
      return a.map((val, i) => ({ type: 'delete', oldIndex: i, newIndex: -1, value: val }));
    }

    // Fast path: use integer-interned arrays when comparing with strict equality
    let cmpA = a;
    let cmpB = b;
    let eq;
    if (!customEq) {
      const interned = internSequences(a, b);
      cmpA = interned.idsA;
      cmpB = interned.idsB;
      eq = (x, y) => x === y;
    } else {
      eq = customEq;
    }

    const ops = [];
    const maxScratch = Math.ceil((n + m) / 2) + 2;
    const vf = new Int32Array(2 * maxScratch + 1);
    const vb = new Int32Array(2 * maxScratch + 1);

    let checkCounter = 0;
    function checkCancellation() {
      if (shouldCancel) {
        checkCounter++;
        if ((checkCounter & 63) === 1 && shouldCancel()) {
          throw new DiffCancelledError();
        }
      }
    }

    function pushEqualRange(aStart, bStart, count) {
      for (let i = 0; i < count; i++) {
        const oi = aStart + i;
        const ni = bStart + i;
        ops.push({
          type: 'equal',
          oldIndex: oi,
          newIndex: ni,
          value: a[oi],
          newValue: b[ni],
        });
      }
    }

    function pushDeleteRange(aStart, count) {
      for (let i = 0; i < count; i++) {
        const oi = aStart + i;
        ops.push({
          type: 'delete',
          oldIndex: oi,
          newIndex: -1,
          value: a[oi],
        });
      }
    }

    function pushInsertRange(bStart, count) {
      for (let j = 0; j < count; j++) {
        const ni = bStart + j;
        ops.push({
          type: 'insert',
          oldIndex: -1,
          newIndex: ni,
          value: b[ni],
        });
      }
    }

    /**
     * Find the middle snake for cmpA[aStart..aEnd) and cmpB[bStart..bEnd)
     * in O((N+M)*D) time and O(N+M) space using bidirectional Myers search.
     * Assumes common prefix and suffix have already been trimmed.
     */
    function findMiddleSnake(aStart, aEnd, bStart, bEnd) {
      const nSub = aEnd - aStart;
      const mSub = bEnd - bStart;
      const delta = nSub - mSub;
      const odd = (delta & 1) !== 0;
      const maxD = Math.min(Math.ceil((nSub + mSub) / 2), Math.ceil(maxEditDistance / 2));
      const offset = maxD + 1;

      vf[offset + 1] = 0;
      vb[offset + 1] = 0;

      for (let d = 0; d <= maxD; d++) {
        checkCancellation();

        // Forward pass
        for (let k = -d; k <= d; k += 2) {
          let x0;
          let prevK;
          if (k === -d || (k !== d && vf[offset + k - 1] < vf[offset + k + 1])) {
            prevK = k + 1;
            x0 = vf[offset + prevK];
          } else {
            prevK = k - 1;
            x0 = vf[offset + prevK];
          }

          let xStart = prevK === k - 1 ? x0 + 1 : x0;
          let yStart = xStart - k;
          let x = xStart;
          let y = yStart;

          if (!customEq) {
            while (x < nSub && y < mSub && cmpA[aStart + x] === cmpB[bStart + y]) {
              x++;
              y++;
            }
          } else {
            while (x < nSub && y < mSub && eq(cmpA[aStart + x], cmpB[bStart + y])) {
              x++;
              y++;
            }
          }

          vf[offset + k] = x;

          if (odd) {
            const c = delta - k;
            if (c >= -(d - 1) && c <= d - 1) {
              const uBack = vb[offset + c];
              if (x + uBack >= nSub) {
                if (d === 0) {
                  return {
                    leftAEnd: aStart + xStart,
                    leftBEnd: bStart + yStart,
                    snakeAStart: aStart + xStart,
                    snakeBStart: bStart + yStart,
                    snakeLen: x - xStart,
                    edit: null,
                    rightAStart: aStart + x,
                    rightBStart: bStart + y,
                  };
                }
                const edit = prevK === k - 1
                  ? { type: 'delete', oldIndex: aStart + x0, newIndex: -1, value: a[aStart + x0] }
                  : { type: 'insert', oldIndex: -1, newIndex: bStart + (x0 - prevK), value: b[bStart + (x0 - prevK)] };
                return {
                  leftAEnd: aStart + x0,
                  leftBEnd: bStart + (x0 - prevK),
                  snakeAStart: aStart + xStart,
                  snakeBStart: bStart + yStart,
                  snakeLen: x - xStart,
                  edit,
                  rightAStart: aStart + x,
                  rightBStart: bStart + y,
                };
              }
            }
          }
        }

        // Backward pass
        for (let c = -d; c <= d; c += 2) {
          let u0;
          let prevC;
          if (c === -d || (c !== d && vb[offset + c - 1] < vb[offset + c + 1])) {
            prevC = c + 1;
            u0 = vb[offset + prevC];
          } else {
            prevC = c - 1;
            u0 = vb[offset + prevC];
          }

          let uStart = prevC === c - 1 ? u0 + 1 : u0;
          let vStart = uStart - c;
          let u = uStart;
          let v = vStart;

          if (!customEq) {
            while (u < nSub && v < mSub && cmpA[aEnd - 1 - u] === cmpB[bEnd - 1 - v]) {
              u++;
              v++;
            }
          } else {
            while (u < nSub && v < mSub && eq(cmpA[aEnd - 1 - u], cmpB[bEnd - 1 - v])) {
              u++;
              v++;
            }
          }

          vb[offset + c] = u;

          if (!odd) {
            const k = delta - c;
            if (k >= -d && k <= d) {
              const xFwd = vf[offset + k];
              if (xFwd + u >= nSub) {
                const snakeAStart = aEnd - u;
                const snakeBStart = bEnd - v;
                const snakeLen = u - uStart;
                if (d === 0) {
                  return {
                    leftAEnd: snakeAStart,
                    leftBEnd: snakeBStart,
                    snakeAStart,
                    snakeBStart,
                    snakeLen,
                    edit: null,
                    rightAStart: aEnd - u0,
                    rightBStart: bEnd - (u0 - prevC),
                  };
                }
                const edit = prevC === c - 1
                  ? { type: 'delete', oldIndex: aEnd - uStart, newIndex: -1, value: a[aEnd - uStart] }
                  : { type: 'insert', oldIndex: -1, newIndex: bEnd - vStart, value: b[bEnd - vStart] };
                return {
                  leftAEnd: snakeAStart,
                  leftBEnd: snakeBStart,
                  snakeAStart,
                  snakeBStart,
                  snakeLen,
                  edit,
                  rightAStart: aEnd - u0,
                  rightBStart: bEnd - (u0 - prevC),
                };
              }
            }
          }
        }
      }

      return null;
    }

    function diffRange(aStart, aEnd, bStart, bEnd) {
      checkCancellation();

      // Trim common prefix
      let prefix = 0;
      const maxPrefix = Math.min(aEnd - aStart, bEnd - bStart);
      if (!customEq) {
        while (prefix < maxPrefix && cmpA[aStart + prefix] === cmpB[bStart + prefix]) {
          prefix++;
        }
      } else {
        while (prefix < maxPrefix && eq(cmpA[aStart + prefix], cmpB[bStart + prefix])) {
          prefix++;
        }
      }
      if (prefix > 0) {
        pushEqualRange(aStart, bStart, prefix);
        aStart += prefix;
        bStart += prefix;
      }

      // Trim common suffix
      let suffix = 0;
      const maxSuffix = Math.min(aEnd - aStart, bEnd - bStart);
      if (!customEq) {
        while (suffix < maxSuffix && cmpA[aEnd - 1 - suffix] === cmpB[bEnd - 1 - suffix]) {
          suffix++;
        }
      } else {
        while (suffix < maxSuffix && eq(cmpA[aEnd - 1 - suffix], cmpB[bEnd - 1 - suffix])) {
          suffix++;
        }
      }
      const sufAStart = aEnd - suffix;
      const sufBStart = bEnd - suffix;
      aEnd = sufAStart;
      bEnd = sufBStart;

      const nSub = aEnd - aStart;
      const mSub = bEnd - bStart;

      if (nSub === 0 && mSub === 0) {
        if (suffix > 0) pushEqualRange(sufAStart, sufBStart, suffix);
        return;
      }
      if (nSub === 0) {
        pushInsertRange(bStart, mSub);
        if (suffix > 0) pushEqualRange(sufAStart, sufBStart, suffix);
        return;
      }
      if (mSub === 0) {
        pushDeleteRange(aStart, nSub);
        if (suffix > 0) pushEqualRange(sufAStart, sufBStart, suffix);
        return;
      }
      if (nSub === 1 && mSub === 1) {
        pushDeleteRange(aStart, 1);
        pushInsertRange(bStart, 1);
        if (suffix > 0) pushEqualRange(sufAStart, sufBStart, suffix);
        return;
      }

      const mid = findMiddleSnake(aStart, aEnd, bStart, bEnd);
      if (!mid) {
        // Edit distance exceeded maxEditDistance; degrade gracefully for this subrange
        pushDeleteRange(aStart, nSub);
        pushInsertRange(bStart, mSub);
        if (suffix > 0) pushEqualRange(sufAStart, sufBStart, suffix);
        return;
      }

      // Recurse left
      diffRange(aStart, mid.leftAEnd, bStart, mid.leftBEnd);

      // Emit middle edit & snake in forward order:
      // Forward overlap: edit precedes snake; backward overlap: snake precedes edit.
      if (mid.edit && mid.leftAEnd < mid.snakeAStart || (mid.edit && mid.leftBEnd < mid.snakeBStart)) {
        ops.push(mid.edit);
        if (mid.snakeLen > 0) {
          pushEqualRange(mid.snakeAStart, mid.snakeBStart, mid.snakeLen);
        }
      } else {
        if (mid.snakeLen > 0) {
          pushEqualRange(mid.snakeAStart, mid.snakeBStart, mid.snakeLen);
        }
        if (mid.edit) {
          ops.push(mid.edit);
        }
      }

      // Recurse right
      diffRange(mid.rightAStart, aEnd, mid.rightBStart, bEnd);

      if (suffix > 0) {
        pushEqualRange(sufAStart, sufBStart, suffix);
      }
    }

    diffRange(0, n, 0, m);
    return ops;
  }

  /**
   * Tokenize a line into words, whitespace, and punctuation for crisp inline diffs.
   */
  function tokenizeLine(line) {
    if (!line) return [];
    return line.match(/[A-Za-z0-9_]+|\s+|[^\sA-Za-z0-9_]/g) || [];
  }

  /**
   * Compute word-level diff segments for a modified line pair.
   * Returns { left: [{ text, changed }], right: [{ text, changed }] }
   */
  function computeWordDiff(oldLine, newLine, options) {
    const tokensA = tokenizeLine(oldLine);
    const tokensB = tokenizeLine(newLine);

    // If lines are huge, skip fine-grained word diff to stay responsive
    if (tokensA.length + tokensB.length > DEFAULT_WORD_DIFF_TOKEN_LIMIT) {
      return {
        left: [{ text: oldLine, changed: true }],
        right: [{ text: newLine, changed: true }],
      };
    }

    const ops = myersDiff(tokensA, tokensB, options && options.shouldCancel ? { shouldCancel: options.shouldCancel } : undefined);
    const left = [];
    const right = [];

    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      if (op.type === 'equal') {
        pushSegment(left, op.value, false);
        pushSegment(right, op.value, false);
      } else if (op.type === 'delete') {
        pushSegment(left, op.value, true);
      } else if (op.type === 'insert') {
        pushSegment(right, op.value, true);
      }
    }

    return { left, right };
  }

  function pushSegment(arr, text, changed) {
    if (!text) return;
    if (arr.length > 0 && arr[arr.length - 1].changed === changed) {
      arr[arr.length - 1].text += text;
    } else {
      arr.push({ text, changed });
    }
  }

  /**
   * Align raw Myers ops into side-by-side rows and compute stats + inline word diffs.
   * Adjacent delete + insert blocks are paired into 'modified' rows.
   */
  function buildDiffRows(textA, textB, options) {
    const opts = Object.assign(
      {
        ignoreWhitespace: false,
        ignoreCase: false,
        wordDiff: true,
        maxEditDistance: DEFAULT_MAX_EDIT_DISTANCE,
        shouldCancel: null,
      },
      options || {}
    );

    const linesA = splitLines(textA);
    const linesB = splitLines(textB);

    const needsNorm = opts.ignoreWhitespace || opts.ignoreCase;
    const normA = needsNorm ? linesA.map((l) => normalizeLine(l, opts)) : linesA;
    const normB = needsNorm ? linesB.map((l) => normalizeLine(l, opts)) : linesB;

    const ops = myersDiff(normA, normB, {
      maxEditDistance: opts.maxEditDistance,
      shouldCancel: opts.shouldCancel,
    });

    const rows = [];
    const stats = {
      added: 0,
      removed: 0,
      modified: 0,
      unchanged: 0,
      totalLinesA: linesA.length,
      totalLinesB: linesB.length,
    };

    let idx = 0;
    let changeGroupId = 0;

    while (idx < ops.length) {
      const op = ops[idx];
      if (op.type === 'equal') {
        rows.push({
          type: 'equal',
          oldLineNum: op.oldIndex + 1,
          newLineNum: op.newIndex + 1,
          oldText: linesA[op.oldIndex],
          newText: linesB[op.newIndex],
          leftSegments: null,
          rightSegments: null,
          changeGroupId: null,
        });
        stats.unchanged++;
        idx++;
      } else {
        // Collect contiguous delete & insert run
        const deletes = [];
        const inserts = [];
        while (idx < ops.length && ops[idx].type !== 'equal') {
          if (ops[idx].type === 'delete') {
            deletes.push(ops[idx]);
          } else {
            inserts.push(ops[idx]);
          }
          idx++;
        }

        const currentGroup = changeGroupId++;
        const pairedCount = Math.min(deletes.length, inserts.length);

        for (let p = 0; p < pairedCount; p++) {
          if (opts.shouldCancel && (p & 63) === 0 && opts.shouldCancel()) {
            throw new DiffCancelledError();
          }
          const oldText = linesA[deletes[p].oldIndex];
          const newText = linesB[inserts[p].newIndex];
          const wordResult = opts.wordDiff ? computeWordDiff(oldText, newText, opts) : null;

          rows.push({
            type: 'modified',
            oldLineNum: deletes[p].oldIndex + 1,
            newLineNum: inserts[p].newIndex + 1,
            oldText,
            newText,
            leftSegments: wordResult ? wordResult.left : null,
            rightSegments: wordResult ? wordResult.right : null,
            changeGroupId: currentGroup,
          });
          stats.modified++;
        }

        for (let d = pairedCount; d < deletes.length; d++) {
          rows.push({
            type: 'removed',
            oldLineNum: deletes[d].oldIndex + 1,
            newLineNum: null,
            oldText: linesA[deletes[d].oldIndex],
            newText: null,
            leftSegments: null,
            rightSegments: null,
            changeGroupId: currentGroup,
          });
          stats.removed++;
        }

        for (let ins = pairedCount; ins < inserts.length; ins++) {
          rows.push({
            type: 'added',
            oldLineNum: null,
            newLineNum: inserts[ins].newIndex + 1,
            oldText: null,
            newText: linesB[inserts[ins].newIndex],
            leftSegments: null,
            rightSegments: null,
            changeGroupId: currentGroup,
          });
          stats.added++;
        }
      }
    }

    return {
      rows,
      stats,
      changeCount: changeGroupId,
      linesA,
      linesB,
    };
  }

  /**
   * Collapse unchanged runs longer than (2 * context + 1) into expandable fold placeholders.
   */
  function collapseUnchangedRows(rows, contextLines, expandedIds) {
    const ctx = typeof contextLines === 'number' ? contextLines : 3;
    const expanded = expandedIds || new Set();

    if (rows.length === 0) return [];

    // Mark which rows are within `ctx` distance of a changed row
    const keep = new Uint8Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].type !== 'equal') {
        const start = Math.max(0, i - ctx);
        const end = Math.min(rows.length - 1, i + ctx);
        for (let k = start; k <= end; k++) {
          keep[k] = 1;
        }
      }
    }

    const result = [];
    let i = 0;
    while (i < rows.length) {
      if (keep[i]) {
        result.push({ kind: 'row', row: rows[i], index: i });
        i++;
      } else {
        const start = i;
        while (i < rows.length && !keep[i]) {
          i++;
        }
        const count = i - start;
        const foldId = `fold-${start}-${i}`;
        if (count <= 2 || expanded.has(foldId)) {
          for (let k = start; k < i; k++) {
            result.push({ kind: 'row', row: rows[k], index: k });
          }
        } else {
          result.push({
            kind: 'fold',
            foldId,
            startIndex: start,
            endIndex: i,
            count,
          });
        }
      }
    }

    return result;
  }

  /**
   * Generate a standard Unified Diff (.patch) string.
   */
  function generateUnifiedPatch(nameA, nameB, textA, textB, options) {
    const diff = buildDiffRows(textA, textB, options);
    const rows = diff.rows;
    const context = 3;
    const header = `--- a/${nameA || 'original.txt'}\n+++ b/${nameB || 'modified.txt'}\n`;

    // Flatten rows into unified lines: equal, delete, insert
    const unified = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.type === 'equal') {
        unified.push({ op: ' ', text: r.oldText, oldLine: r.oldLineNum, newLine: r.newLineNum });
      } else if (r.type === 'removed') {
        unified.push({ op: '-', text: r.oldText, oldLine: r.oldLineNum, newLine: null });
      } else if (r.type === 'added') {
        unified.push({ op: '+', text: r.newText, oldLine: null, newLine: r.newLineNum });
      } else if (r.type === 'modified') {
        unified.push({ op: '-', text: r.oldText, oldLine: r.oldLineNum, newLine: null });
        unified.push({ op: '+', text: r.newText, oldLine: null, newLine: r.newLineNum });
      }
    }

    // Find hunks
    const hunks = [];
    let idx = 0;
    while (idx < unified.length) {
      if (unified[idx].op === ' ') {
        idx++;
        continue;
      }
      const hunkStart = Math.max(0, idx - context);
      let hunkEnd = idx;
      while (hunkEnd < unified.length) {
        if (unified[hunkEnd].op !== ' ') {
          hunkEnd++;
          continue;
        }
        // Check if another change is within 2 * context
        let nextChange = -1;
        for (let look = hunkEnd; look < Math.min(unified.length, hunkEnd + context * 2 + 1); look++) {
          if (unified[look].op !== ' ') {
            nextChange = look;
            break;
          }
        }
        if (nextChange !== -1) {
          hunkEnd = nextChange + 1;
        } else {
          hunkEnd = Math.min(unified.length, hunkEnd + context);
          break;
        }
      }

      const slice = unified.slice(hunkStart, hunkEnd);
      let oldCount = 0;
      let newCount = 0;
      let oldStart = 0;
      let newStart = 0;

      for (let s = 0; s < slice.length; s++) {
        if (slice[s].op !== '+') {
          if (oldStart === 0) oldStart = slice[s].oldLine;
          oldCount++;
        }
        if (slice[s].op !== '-') {
          if (newStart === 0) newStart = slice[s].newLine;
          newCount++;
        }
      }

      const hunkHeader = `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@\n`;
      const body = slice.map((l) => `${l.op}${l.text}`).join('\n');
      hunks.push(hunkHeader + body);
      idx = hunkEnd;
    }

    if (hunks.length === 0) {
      return header + '@@ No differences found @@\n';
    }

    return header + hunks.join('\n') + '\n';
  }

  /**
   * Apply a unified diff (.patch) generated by generateUnifiedPatch (or standard unified diffs)
   * to source text. Supports { reverse: boolean } to invert patch application.
   * Throws an Error on malformed or mismatched patches.
   */
  function applyUnifiedPatch(sourceText, patchText, options) {
    if (typeof sourceText !== 'string' || typeof patchText !== 'string') {
      throw new Error('Invalid input: sourceText and patchText must be strings');
    }
    const reverse = Boolean(options && options.reverse);
    const normalizedPatch = patchText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const patchLines = normalizedPatch.split('\n');
    if (patchLines.length > 0 && patchLines[patchLines.length - 1] === '') {
      patchLines.pop();
    }

    if (patchLines.length === 0) {
      throw new Error('Invalid patch: empty patch');
    }

    const hunks = [];
    let i = 0;
    let sawNoDiffMarker = false;
    let sawFileHeader = false;

    while (i < patchLines.length) {
      const line = patchLines[i];
      if (line.startsWith('--- ') || line.startsWith('+++ ')) {
        sawFileHeader = true;
        i++;
        continue;
      }
      if (line === '@@ No differences found @@') {
        sawNoDiffMarker = true;
        i++;
        continue;
      }
      if (line.startsWith('@@ ')) {
        const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
        if (!match) {
          throw new Error(`Invalid hunk header: ${line}`);
        }
        const oldStart = parseInt(match[1], 10);
        const oldCount = match[2] !== undefined ? parseInt(match[2], 10) : 1;
        const newStart = parseInt(match[3], 10);
        const newCount = match[4] !== undefined ? parseInt(match[4], 10) : 1;
        i++;

        const hunkOps = [];
        let seenOld = 0;
        let seenNew = 0;

        while (i < patchLines.length && !patchLines[i].startsWith('@@ ')) {
          const opLine = patchLines[i];
          if (opLine === '\\ No newline at end of file') {
            i++;
            continue;
          }
          if (opLine.length === 0) {
            throw new Error('Invalid patch: unexpected empty line inside hunk');
          }
          const prefix = opLine[0];
          const text = opLine.slice(1);
          if (prefix === ' ') {
            seenOld++;
            seenNew++;
            hunkOps.push({ op: ' ', text });
          } else if (prefix === '-') {
            seenOld++;
            hunkOps.push({ op: reverse ? '+' : '-', text });
          } else if (prefix === '+') {
            seenNew++;
            hunkOps.push({ op: reverse ? '-' : '+', text });
          } else if (opLine.startsWith('--- ') || opLine.startsWith('+++ ')) {
            break;
          } else {
            throw new Error(`Invalid patch line prefix: ${prefix}`);
          }
          i++;
          if (seenOld === oldCount && seenNew === newCount) {
            break;
          }
        }

        if (seenOld !== oldCount || seenNew !== newCount) {
          throw new Error(
            `Hunk line count mismatch: expected -${oldCount} +${newCount}, got -${seenOld} +${seenNew}`
          );
        }

        hunks.push({
          start: reverse ? newStart : oldStart,
          count: reverse ? newCount : oldCount,
          ops: hunkOps,
        });
      } else {
        throw new Error(`Unexpected patch content: ${line}`);
      }
    }

    if (hunks.length === 0) {
      if (sawNoDiffMarker && sawFileHeader) {
        return splitLines(sourceText).join('\n');
      }
      throw new Error('Invalid patch: no hunks found');
    }

    const srcLines = splitLines(sourceText);
    const outLines = [];
    let srcCursor = 0;

    for (let h = 0; h < hunks.length; h++) {
      const hunk = hunks[h];
      const targetIndex = hunk.count === 0 ? hunk.start : hunk.start - 1;
      if (targetIndex < srcCursor || targetIndex > srcLines.length) {
        throw new Error(`Hunk start out of range: ${hunk.start}`);
      }

      while (srcCursor < targetIndex) {
        outLines.push(srcLines[srcCursor++]);
      }

      for (let k = 0; k < hunk.ops.length; k++) {
        const entry = hunk.ops[k];
        if (entry.op === ' ') {
          if (srcCursor >= srcLines.length || srcLines[srcCursor] !== entry.text) {
            throw new Error(`Context mismatch at source line ${srcCursor + 1}`);
          }
          outLines.push(srcLines[srcCursor++]);
        } else if (entry.op === '-') {
          if (srcCursor >= srcLines.length || srcLines[srcCursor] !== entry.text) {
            throw new Error(`Delete mismatch at source line ${srcCursor + 1}`);
          }
          srcCursor++;
        } else if (entry.op === '+') {
          outLines.push(entry.text);
        }
      }
    }

    while (srcCursor < srcLines.length) {
      outLines.push(srcLines[srcCursor++]);
    }

    return outLines.join('\n');
  }

  return {
    DiffCancelledError,
    splitLines,
    myersDiff,
    computeWordDiff,
    buildDiffRows,
    collapseUnchangedRows,
    generateUnifiedPatch,
    applyUnifiedPatch,
  };
}));
