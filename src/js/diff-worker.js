/**
 * DiffView Web Worker
 * Runs DiffEngine.buildDiffRows off the main thread for large inputs.
 */
/* global importScripts, DiffEngine */
'use strict';

importScripts('./diff-engine.js');

self.addEventListener('message', (event) => {
  const payload = event.data || {};
  const id = payload.id;
  try {
    const result = DiffEngine.buildDiffRows(
      payload.textA || '',
      payload.textB || '',
      payload.options || {}
    );
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err && err.message ? err.message : 'Worker diff calculation failed',
    });
  }
});
