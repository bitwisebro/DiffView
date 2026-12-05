'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const DiffEngine = require('../src/js/diff-engine.js');

/**
 * Independent classic O(N*M) DP LCS length reference for small/medium sequences
 * to verify optimality of Myers diff.
 */
function referenceLcsLength(a, b) {
  const n = a.length;
  const m = b.length;
  let prev = new Uint32Array(m + 1);
  let curr = new Uint32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (a[i - 1] === b[j - 1]) {
        curr[j] = prev[j - 1] + 1;
      } else {
        curr[j] = prev[j] >= curr[j - 1] ? prev[j] : curr[j - 1];
      }
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
    curr.fill(0);
  }
  return prev[m];
}

function reconstructFromOps(ops) {
  const rebuiltA = [];
  const rebuiltB = [];
  for (const op of ops) {
    if (op.type === 'equal') {
      rebuiltA.push(op.value);
      rebuiltB.push(op.newValue !== undefined ? op.newValue : op.value);
    } else if (op.type === 'delete') {
      rebuiltA.push(op.value);
    } else if (op.type === 'insert') {
      rebuiltB.push(op.value);
    }
  }
  return { rebuiltA, rebuiltB };
}

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('DiffEngine.splitLines', () => {
  it('returns empty array for empty string', () => {
    assert.deepEqual(DiffEngine.splitLines(''), []);
  });

  it('normalizes CRLF, CR, and LF line endings', () => {
    assert.deepEqual(DiffEngine.splitLines('a\r\nb\rc\n'), ['a', 'b', 'c', '']);
  });
});

describe('DiffEngine.myersDiff', () => {
  it('handles empty inputs', () => {
    assert.deepEqual(DiffEngine.myersDiff([], []), []);
  });

  it('handles pure insertion into empty array', () => {
    const ops = DiffEngine.myersDiff([], ['a', 'b']);
    assert.deepEqual(
      ops.map((o) => [o.type, o.value]),
      [['insert', 'a'], ['insert', 'b']]
    );
  });

  it('handles pure deletion to empty array', () => {
    const ops = DiffEngine.myersDiff(['a', 'b'], []);
    assert.deepEqual(
      ops.map((o) => [o.type, o.value]),
      [['delete', 'a'], ['delete', 'b']]
    );
  });

  it('handles identical inputs', () => {
    const arr = ['alpha', 'beta', 'gamma'];
    const ops = DiffEngine.myersDiff(arr, arr);
    assert.equal(ops.length, 3);
    assert.ok(ops.every((o) => o.type === 'equal'));
  });

  it('handles single insertion at start, middle, and end', () => {
    for (const [a, b] of [
      [['b', 'c'], ['a', 'b', 'c']],
      [['a', 'c'], ['a', 'b', 'c']],
      [['a', 'b'], ['a', 'b', 'c']],
    ]) {
      const ops = DiffEngine.myersDiff(a, b);
      const { rebuiltA, rebuiltB } = reconstructFromOps(ops);
      assert.deepEqual(rebuiltA, a);
      assert.deepEqual(rebuiltB, b);
      assert.equal(ops.filter((o) => o.type === 'insert').length, 1);
      assert.equal(ops.filter((o) => o.type === 'delete').length, 0);
    }
  });

  it('handles single deletion at start, middle, and end', () => {
    for (const [a, b] of [
      [['a', 'b', 'c'], ['b', 'c']],
      [['a', 'b', 'c'], ['a', 'c']],
      [['a', 'b', 'c'], ['a', 'b']],
    ]) {
      const ops = DiffEngine.myersDiff(a, b);
      const { rebuiltA, rebuiltB } = reconstructFromOps(ops);
      assert.deepEqual(rebuiltA, a);
      assert.deepEqual(rebuiltB, b);
      assert.equal(ops.filter((o) => o.type === 'delete').length, 1);
      assert.equal(ops.filter((o) => o.type === 'insert').length, 0);
    }
  });

  it('handles completely different content', () => {
    const a = ['x1', 'x2', 'x3', 'x4'];
    const b = ['y1', 'y2', 'y3'];
    const ops = DiffEngine.myersDiff(a, b);
    const { rebuiltA, rebuiltB } = reconstructFromOps(ops);
    assert.deepEqual(rebuiltA, a);
    assert.deepEqual(rebuiltB, b);
    assert.equal(ops.filter((o) => o.type === 'equal').length, 0);
  });

  it('finds optimal edit script on repeated ambiguous sequences', () => {
    const a = ['A', 'B', 'C', 'A', 'B', 'B', 'A'];
    const b = ['C', 'B', 'A', 'B', 'A', 'C'];
    const ops = DiffEngine.myersDiff(a, b);
    const { rebuiltA, rebuiltB } = reconstructFromOps(ops);
    assert.deepEqual(rebuiltA, a);
    assert.deepEqual(rebuiltB, b);
    const eqCount = ops.filter((o) => o.type === 'equal').length;
    assert.equal(eqCount, referenceLcsLength(a, b));
  });

  it('supports custom equality function', () => {
    const a = ['Hello', 'World'];
    const b = ['hello', 'WORLD'];
    const ops = DiffEngine.myersDiff(a, b, (x, y) => x.toLowerCase() === y.toLowerCase());
    assert.equal(ops.length, 2);
    assert.ok(ops.every((o) => o.type === 'equal'));
  });

  it('supports cancellation via shouldCancel callback', () => {
    const a = Array.from({ length: 500 }, (_, i) => `a_${i}`);
    const b = Array.from({ length: 500 }, (_, i) => `b_${i}`);
    let calls = 0;
    assert.throws(
      () =>
        DiffEngine.myersDiff(a, b, {
          shouldCancel: () => ++calls >= 1,
        }),
      (err) => err instanceof DiffEngine.DiffCancelledError && err.code === 'DIFF_CANCELLED'
    );
  });

  it('degrades gracefully when maxEditDistance is exceeded without losing correctness', () => {
    const a = Array.from({ length: 50 }, (_, i) => `left_${i}`);
    const b = Array.from({ length: 50 }, (_, i) => `right_${i}`);
    const ops = DiffEngine.myersDiff(a, b, { maxEditDistance: 4 });
    const { rebuiltA, rebuiltB } = reconstructFromOps(ops);
    assert.deepEqual(rebuiltA, a);
    assert.deepEqual(rebuiltB, b);
  });
});

describe('DiffEngine.buildDiffRows', () => {
  it('handles empty files and empty-vs-non-empty files', () => {
    const bothEmpty = DiffEngine.buildDiffRows('', '');
    assert.equal(bothEmpty.rows.length, 0);
    assert.equal(bothEmpty.changeCount, 0);

    const addFromEmpty = DiffEngine.buildDiffRows('', 'first\nsecond');
    assert.equal(addFromEmpty.stats.added, 2);
    assert.equal(addFromEmpty.stats.removed, 0);
    assert.equal(addFromEmpty.changeCount, 1);

    const delToEmpty = DiffEngine.buildDiffRows('first\nsecond', '');
    assert.equal(delToEmpty.stats.removed, 2);
    assert.equal(delToEmpty.stats.added, 0);
    assert.equal(delToEmpty.changeCount, 1);
  });

  it('detects single and multiple modifications with word diff segments', () => {
    const single = DiffEngine.buildDiffRows('const port = 3000;', 'const port = 8080;');
    assert.equal(single.stats.modified, 1);
    assert.equal(single.changeCount, 1);
    assert.ok(single.rows[0].leftSegments.some((s) => s.changed && s.text === '3000'));
    assert.ok(single.rows[0].rightSegments.some((s) => s.changed && s.text === '8080'));

    const multi = DiffEngine.buildDiffRows(
      'a\nold1\nb\nc\nold2\nd',
      'a\nnew1\nb\nc\nnew2\nd'
    );
    assert.equal(multi.stats.modified, 2);
    assert.equal(multi.stats.unchanged, 4);
    assert.equal(multi.changeCount, 2);
  });

  it('preserves leading and trailing newline differences', () => {
    const lead = DiffEngine.buildDiffRows('\nhello', 'hello');
    assert.equal(lead.stats.removed, 1);
    assert.equal(lead.stats.unchanged, 1);

    const trail = DiffEngine.buildDiffRows('hello', 'hello\n');
    assert.equal(trail.stats.added, 1);
    assert.equal(trail.stats.unchanged, 1);
  });

  it('normalizes CRLF vs LF identically', () => {
    const res = DiffEngine.buildDiffRows('line1\r\nline2\r\nline3', 'line1\nline2\nline3');
    assert.equal(res.stats.unchanged, 3);
    assert.equal(res.changeCount, 0);
  });

  it('handles Unicode, emoji, and multibyte characters accurately', () => {
    const a = 'const greeting = "こんにちは 世界 🚀";\nconst café = true;';
    const b = 'const greeting = "こんにちは 東京 🎉";\nconst café = true;';
    const res = DiffEngine.buildDiffRows(a, b);
    assert.equal(res.stats.modified, 1);
    assert.equal(res.stats.unchanged, 1);
    const leftCombined = res.rows[0].leftSegments.map((s) => s.text).join('');
    const rightCombined = res.rows[0].rightSegments.map((s) => s.text).join('');
    assert.equal(leftCombined, 'const greeting = "こんにちは 世界 🚀";');
    assert.equal(rightCombined, 'const greeting = "こんにちは 東京 🎉";');
  });

  it('handles long lines (>600 tokens) without hanging', () => {
    const longA = 'tok '.repeat(800) + 'END_A';
    const longB = 'tok '.repeat(800) + 'END_B';
    const res = DiffEngine.buildDiffRows(longA, longB);
    assert.equal(res.stats.modified, 1);
    assert.deepEqual(res.rows[0].leftSegments, [{ text: longA, changed: true }]);
    assert.deepEqual(res.rows[0].rightSegments, [{ text: longB, changed: true }]);
  });

  it('handles large 10,000-line files with sparse edits accurately', () => {
    const linesA = Array.from({ length: 10000 }, (_, i) => `row_${i}_data`);
    const linesB = linesA.slice();
    linesB[0] = 'row_0_EDITED';
    linesB[5000] = 'row_5000_EDITED';
    linesB[9999] = 'row_9999_EDITED';

    const res = DiffEngine.buildDiffRows(linesA.join('\n'), linesB.join('\n'));
    assert.equal(res.stats.modified, 3);
    assert.equal(res.stats.unchanged, 9997);
    assert.equal(res.changeCount, 3);
  });

  it('handles large completely different inputs (3,000 lines)', () => {
    const a = Array.from({ length: 3000 }, (_, i) => `left_${i}`).join('\n');
    const b = Array.from({ length: 3000 }, (_, i) => `right_${i}`).join('\n');
    const res = DiffEngine.buildDiffRows(a, b, { wordDiff: false });
    assert.equal(res.stats.modified, 3000);
    assert.equal(res.changeCount, 1);
  });

  it('respects ignoreWhitespace, ignoreCase, and wordDiff: false', () => {
    const res = DiffEngine.buildDiffRows(
      '  Hello   WORLD  \nSecond Line',
      'hello world\nSECOND line!',
      { ignoreWhitespace: true, ignoreCase: true, wordDiff: false }
    );
    assert.equal(res.stats.unchanged, 1);
    assert.equal(res.stats.modified, 1);
    assert.equal(res.rows[1].leftSegments, null);
    assert.equal(res.rows[1].rightSegments, null);
  });
});

describe('DiffEngine.collapseUnchangedRows', () => {
  it('collapses long unchanged runs and respects expandedIds', () => {
    const linesA = Array.from({ length: 20 }, (_, i) => `line ${i}`);
    const linesB = linesA.slice();
    linesB[10] = 'CHANGED';
    const diff = DiffEngine.buildDiffRows(linesA.join('\n'), linesB.join('\n'));
    const collapsed = DiffEngine.collapseUnchangedRows(diff.rows, 2);
    const folds = collapsed.filter((item) => item.kind === 'fold');
    assert.equal(folds.length, 2);

    const expanded = DiffEngine.collapseUnchangedRows(diff.rows, 2, new Set([folds[0].foldId]));
    assert.equal(expanded.filter((item) => item.kind === 'fold').length, 1);
  });
});

describe('DiffEngine unified patch generation and application', () => {
  it('round-trips forward and reverse across diverse edge cases', () => {
    const cases = [
      ['', ''],
      ['', 'alpha\nbeta'],
      ['alpha\nbeta', ''],
      ['same\nlines', 'same\nlines'],
      ['a\nb\nc\nd\ne\nf\ng\nh\ni\nj', 'a\nB\nc\nd\ne\nf\ng\nh\nI\nj\nk'],
      ['\nleading\ntrailing\n', 'leading\nmiddle\ntrailing'],
      ['emoji 🚀\n日本語', 'emoji 🎉\n日本語\nextra'],
    ];

    for (const [a, b] of cases) {
      const patch = DiffEngine.generateUnifiedPatch('orig.txt', 'mod.txt', a, b);
      const applied = DiffEngine.applyUnifiedPatch(a, patch);
      assert.equal(applied, b, `Forward patch failed for ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);

      const reversed = DiffEngine.applyUnifiedPatch(b, patch, { reverse: true });
      assert.equal(reversed, a, `Reverse patch failed for ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
    }
  });

  it('rejects invalid, malformed, and mismatched patches safely', () => {
    assert.throws(() => DiffEngine.applyUnifiedPatch(null, '--- a\n+++ b\n'));
    assert.throws(() => DiffEngine.applyUnifiedPatch('a', ''));
    assert.throws(() => DiffEngine.applyUnifiedPatch('a', 'not a valid patch'));
    assert.throws(() => DiffEngine.applyUnifiedPatch('a', '@@ bad header @@\n-a\n+b\n'));
    assert.throws(() =>
      DiffEngine.applyUnifiedPatch('a\nb', '--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n-a\n+z\n')
    );
    assert.throws(() =>
      DiffEngine.applyUnifiedPatch('wrong\ntext', '--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n-a\n+z\n b\n')
    );
    assert.throws(() =>
      DiffEngine.applyUnifiedPatch('a', '--- a/x\n+++ b/x\n@@ -10,1 +10,1 @@\n-a\n+b\n')
    );
  });
});

describe('DiffEngine property-based randomized verification', () => {
  it('preserves exact reconstruction, LCS optimality, and patch round-trip over 150 random inputs', () => {
    const rng = createRng(0x5f3759df);
    const alphabet = ['alpha', 'beta', 'gamma', 'delta', ''];

    for (let trial = 0; trial < 150; trial++) {
      const lenA = Math.floor(rng() * 60);
      const lenB = Math.floor(rng() * 60);
      const a = Array.from({ length: lenA }, () => alphabet[Math.floor(rng() * alphabet.length)]);
      const b = Array.from({ length: lenB }, () => alphabet[Math.floor(rng() * alphabet.length)]);

      const ops = DiffEngine.myersDiff(a, b);
      const { rebuiltA, rebuiltB } = reconstructFromOps(ops);
      assert.deepEqual(rebuiltA, a, `Trial ${trial}: rebuiltA mismatch`);
      assert.deepEqual(rebuiltB, b, `Trial ${trial}: rebuiltB mismatch`);

      const eqCount = ops.filter((o) => o.type === 'equal').length;
      const expectedLcs = referenceLcsLength(a, b);
      assert.equal(eqCount, expectedLcs, `Trial ${trial}: non-optimal LCS`);

      if (lenA > 0 && lenB > 0) {
        const textA = a.join('\n');
        const textB = b.join('\n');
        const patch = DiffEngine.generateUnifiedPatch('a.txt', 'b.txt', textA, textB);
        assert.equal(DiffEngine.applyUnifiedPatch(textA, patch), textB, `Trial ${trial}: forward patch mismatch`);
        assert.equal(
          DiffEngine.applyUnifiedPatch(textB, patch, { reverse: true }),
          textA,
          `Trial ${trial}: reverse patch mismatch`
        );
      }
    }
  });
});
