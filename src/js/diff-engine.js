/**
 * DiffView Core Diff Engine
 * Pure JavaScript, zero-dependency line & word-level diffing (Myers O(ND) + LCS).
 * Works in browser (window.DiffEngine) and CommonJS (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DiffEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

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
   * Myers O(ND) diff algorithm on two arrays of strings (or comparable primitives).
   * Returns a list of operations: { type: 'equal'|'delete'|'insert', oldIndex, newIndex, value }.
   */
  function myersDiff(a, b, equalsFn) {
    const n = a.length;
    const m = b.length;
    const eq = equalsFn || ((x, y) => x === y);

    if (n === 0 && m === 0) return [];
    if (n === 0) {
      return b.map((val, j) => ({ type: 'insert', oldIndex: -1, newIndex: j, value: val }));
    }
    if (m === 0) {
      return a.map((val, i) => ({ type: 'delete', oldIndex: i, newIndex: -1, value: val }));
    }

    // Trim common prefix and suffix first for speed and clean boundaries
    let prefix = 0;
    while (prefix < n && prefix < m && eq(a[prefix], b[prefix])) {
      prefix++;
    }

    let suffix = 0;
    while (
      suffix < n - prefix &&
      suffix < m - prefix &&
      eq(a[n - 1 - suffix], b[m - 1 - suffix])
    ) {
      suffix++;
    }

    const aMid = a.slice(prefix, n - suffix);
    const bMid = b.slice(prefix, m - suffix);
    const nMid = aMid.length;
    const mMid = bMid.length;

    const ops = [];

    for (let i = 0; i < prefix; i++) {
      ops.push({ type: 'equal', oldIndex: i, newIndex: i, value: a[i], newValue: b[i] });
    }

    if (nMid === 0 && mMid > 0) {
      for (let j = 0; j < mMid; j++) {
        ops.push({ type: 'insert', oldIndex: -1, newIndex: prefix + j, value: bMid[j] });
      }
    } else if (mMid === 0 && nMid > 0) {
      for (let i = 0; i < nMid; i++) {
        ops.push({ type: 'delete', oldIndex: prefix + i, newIndex: -1, value: aMid[i] });
      }
    } else if (nMid > 0 && mMid > 0) {
      const maxD = nMid + mMid;
      // Guard against pathological huge completely-different files (> 6000 combined middle lines)
      if (maxD > 6000) {
        for (let i = 0; i < nMid; i++) {
          ops.push({ type: 'delete', oldIndex: prefix + i, newIndex: -1, value: aMid[i] });
        }
        for (let j = 0; j < mMid; j++) {
          ops.push({ type: 'insert', oldIndex: -1, newIndex: prefix + j, value: bMid[j] });
        }
      } else {
        const midOps = runMyersCore(aMid, bMid, eq, prefix);
        for (let k = 0; k < midOps.length; k++) {
          ops.push(midOps[k]);
        }
      }
    }

    for (let s = 0; s < suffix; s++) {
      const i = n - suffix + s;
      const j = m - suffix + s;
      ops.push({ type: 'equal', oldIndex: i, newIndex: j, value: a[i], newValue: b[j] });
    }

    return ops;
  }

  function runMyersCore(a, b, eq, offset) {
    const n = a.length;
    const m = b.length;
    const max = n + m;
    const vSize = 2 * max + 1;
    let v = new Int32Array(vSize);
    v.fill(-1);
    v[max + 1] = 0;

    const trace = [];

    for (let d = 0; d <= max; d++) {
      trace.push(v.slice());
      for (let k = -d; k <= d; k += 2) {
        let x;
        if (k === -d || (k !== d && v[max + k - 1] < v[max + k + 1])) {
          x = v[max + k + 1];
        } else {
          x = v[max + k - 1] + 1;
        }
        let y = x - k;
        while (x < n && y < m && eq(a[x], b[y])) {
          x++;
          y++;
        }
        v[max + k] = x;
        if (x >= n && y >= m) {
          return backtrackMyers(trace, a, b, max, offset);
        }
      }
    }
    return [];
  }

  function backtrackMyers(trace, a, b, max, offset) {
    const ops = [];
    let x = a.length;
    let y = b.length;

    for (let d = trace.length - 1; d >= 0; d--) {
      const v = trace[d];
      const k = x - y;
      let prevK;
      if (k === -d || (k !== d && v[max + k - 1] < v[max + k + 1])) {
        prevK = k + 1;
      } else {
        prevK = k - 1;
      }
      const prevX = v[max + prevK];
      const prevY = prevX - prevK;

      while (x > prevX && y > prevY) {
        x--;
        y--;
        ops.push({
          type: 'equal',
          oldIndex: offset + x,
          newIndex: offset + y,
          value: a[x],
          newValue: b[y],
        });
      }

      if (d > 0) {
        if (x === prevX) {
          y--;
          ops.push({
            type: 'insert',
            oldIndex: -1,
            newIndex: offset + y,
            value: b[y],
          });
        } else {
          x--;
          ops.push({
            type: 'delete',
            oldIndex: offset + x,
            newIndex: -1,
            value: a[x],
          });
        }
      }
    }

    ops.reverse();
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
  function computeWordDiff(oldLine, newLine) {
    const tokensA = tokenizeLine(oldLine);
    const tokensB = tokenizeLine(newLine);

    // If lines are huge, skip fine-grained word diff to stay responsive
    if (tokensA.length + tokensB.length > 600) {
      return {
        left: [{ text: oldLine, changed: true }],
        right: [{ text: newLine, changed: true }],
      };
    }

    const ops = myersDiff(tokensA, tokensB);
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
      },
      options || {}
    );

    const linesA = splitLines(textA);
    const linesB = splitLines(textB);

    const normA = linesA.map((l) => normalizeLine(l, opts));
    const normB = linesB.map((l) => normalizeLine(l, opts));

    const ops = myersDiff(normA, normB);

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
          const oldText = linesA[deletes[p].oldIndex];
          const newText = linesB[inserts[p].newIndex];
          const wordResult = opts.wordDiff ? computeWordDiff(oldText, newText) : null;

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

  return {
    splitLines,
    myersDiff,
    computeWordDiff,
    buildDiffRows,
    collapseUnchangedRows,
    generateUnifiedPatch,
  };
}));
