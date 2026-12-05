'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const ShareExport = require('../src/js/share-export.js');

describe('ShareExport payload encoding and validation', () => {
  it('round-trips valid share payloads safely', () => {
    const state = {
      fileAName: 'before.js',
      fileBName: 'after.js',
      textA: 'const a = "<script>alert(1)</script>";',
      textB: 'const a = "safe 🚀";',
    };
    const encoded = ShareExport.encodeSharePayload(state, 'https://example.com/DiffView/');
    assert.equal(encoded.ok, true);
    assert.ok(encoded.hash.startsWith('#share='));

    const decoded = ShareExport.decodeShareHash(encoded.hash);
    assert.equal(decoded.ok, true);
    assert.deepEqual(decoded.data, {
      fileAName: 'before.js',
      fileBName: 'after.js',
      textA: state.textA,
      textB: state.textB,
    });
  });

  it('rejects oversized encode payloads', () => {
    const huge = 'x'.repeat(20000);
    const encoded = ShareExport.encodeSharePayload({
      fileAName: 'a.txt',
      fileBName: 'b.txt',
      textA: huge,
      textB: 'y',
    });
    assert.equal(encoded.ok, false);
    assert.equal(encoded.reason, 'oversized');
  });

  it('rejects empty, malformed, oversized, and invalid-schema share hashes', () => {
    assert.equal(ShareExport.decodeShareHash('').reason, 'not_share');
    assert.equal(ShareExport.decodeShareHash('#share=').reason, 'empty');
    assert.equal(ShareExport.decodeShareHash('#share=!!!invalid!!!').reason, 'malformed');
    assert.equal(
      ShareExport.decodeShareHash(`#share=${'A'.repeat(ShareExport.MAX_SHARE_ENCODED_LENGTH + 1)}`).reason,
      'oversized'
    );

    const toHash = (obj) =>
      `#share=${Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url')}`;

    assert.equal(ShareExport.decodeShareHash(toHash([1, 2, 3])).reason, 'invalid_schema');
    assert.equal(ShareExport.decodeShareHash(toHash(null)).reason, 'invalid_schema');
    assert.equal(ShareExport.decodeShareHash(toHash({ na: 'a.txt' })).reason, 'invalid_schema');
    assert.equal(ShareExport.decodeShareHash(toHash({ a: 123, b: 'ok' })).reason, 'invalid_schema');
    assert.equal(ShareExport.decodeShareHash(toHash({ a: 'ok', b: {}, na: 'x' })).reason, 'invalid_schema');
    assert.equal(ShareExport.decodeShareHash(toHash({ a: 'ok', b: 'ok', na: 42 })).reason, 'invalid_schema');
  });

  it('sanitizes control characters and blank filenames', () => {
    assert.equal(ShareExport.sanitizeFileName('  \x00\nfoo.txt\r  ', 'fallback.txt'), 'foo.txt');
    assert.equal(ShareExport.sanitizeFileName('   ', 'fallback.txt'), 'fallback.txt');
    assert.equal(ShareExport.sanitizeFileName(null, 'fallback.txt'), 'fallback.txt');
  });
});
