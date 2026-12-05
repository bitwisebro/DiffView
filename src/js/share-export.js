/**
 * DiffView Share-Link Validation & Export Helpers
 * Preserves local-first URL fragment sharing with explicit privacy warning and strict payload validation.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DiffView = root.DiffView || {};
    root.DiffView.ShareExport = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_SHARE_ENCODED_LENGTH = 16000;
  const MAX_SHARE_DECODED_BYTES = 64000;
  const MAX_FILENAME_LENGTH = 255;

  function sanitizeFileName(name, fallback) {
    if (typeof name !== 'string') return fallback;
    const cleaned = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_FILENAME_LENGTH);
    return cleaned || fallback;
  }

  function encodeSharePayload(state, baseUrl) {
    try {
      const payload = JSON.stringify({
        v: 1,
        na: sanitizeFileName(state.fileAName, 'original.txt'),
        nb: sanitizeFileName(state.fileBName, 'modified.txt'),
        a: typeof state.textA === 'string' ? state.textA : '',
        b: typeof state.textB === 'string' ? state.textB : '',
      });
      const bytes = new TextEncoder().encode(payload);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      const encoded = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      if (encoded.length > MAX_SHARE_ENCODED_LENGTH) {
        return {
          ok: false,
          reason: 'oversized',
          error: 'Diff is too large for a URL link. Use .patch export instead.',
        };
      }
      const hash = `#share=${encoded}`;
      return {
        ok: true,
        encoded,
        hash,
        url: baseUrl ? `${baseUrl}${hash}` : hash,
      };
    } catch {
      return {
        ok: false,
        reason: 'encode_failed',
        error: 'Unable to generate share link.',
      };
    }
  }

  function decodeShareHash(hash) {
    if (typeof hash !== 'string' || !hash.startsWith('#share=')) {
      return { ok: false, reason: 'not_share' };
    }
    const raw = hash.slice(7);
    if (!raw) {
      return { ok: false, reason: 'empty', error: 'Shared URL payload is empty or incomplete.' };
    }
    if (raw.length > MAX_SHARE_ENCODED_LENGTH) {
      return {
        ok: false,
        reason: 'oversized',
        error: 'Shared URL payload exceeds the maximum supported size.',
      };
    }
    if (!/^[A-Za-z0-9_-]+={0,2}$/.test(raw)) {
      return {
        ok: false,
        reason: 'malformed',
        error: 'Shared URL payload contains invalid characters.',
      };
    }

    try {
      let b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const bin = atob(b64);
      if (bin.length > MAX_SHARE_DECODED_BYTES) {
        return {
          ok: false,
          reason: 'oversized',
          error: 'Shared URL payload exceeds the maximum decoded size.',
        };
      }
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const jsonStr = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const data = JSON.parse(jsonStr);

      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return { ok: false, reason: 'invalid_schema', error: 'Shared URL payload has an invalid format.' };
      }
      if (typeof data.a !== 'string' || typeof data.b !== 'string') {
        return {
          ok: false,
          reason: 'invalid_schema',
          error: 'Shared URL payload is incomplete or has invalid text fields.',
        };
      }
      if (data.na !== undefined && typeof data.na !== 'string') {
        return { ok: false, reason: 'invalid_schema', error: 'Shared URL payload has an invalid filename.' };
      }
      if (data.nb !== undefined && typeof data.nb !== 'string') {
        return { ok: false, reason: 'invalid_schema', error: 'Shared URL payload has an invalid filename.' };
      }

      return {
        ok: true,
        data: {
          fileAName: sanitizeFileName(data.na, 'original.txt'),
          fileBName: sanitizeFileName(data.nb, 'modified.txt'),
          textA: data.a,
          textB: data.b,
        },
      };
    } catch {
      return {
        ok: false,
        reason: 'malformed',
        error: 'Unable to decode shared URL payload. The link may be corrupted or truncated.',
      };
    }
  }

  function createShareController(options) {
    const { el, state, showToast, announce } = options;
    let pendingShare = null;
    let returnFocusEl = null;

    function isOpen() {
      return Boolean(el.shareDialogBackdrop && !el.shareDialogBackdrop.hidden);
    }

    function openDialog(triggerEl) {
      if (!el.shareDialogBackdrop) return;
      returnFocusEl = triggerEl || document.activeElement;

      const baseUrl = `${window.location.origin}${window.location.pathname}`;
      const result = encodeSharePayload(state, baseUrl);
      pendingShare = result.ok ? result : null;

      if (result.ok) {
        el.sharePreviewGroup.hidden = false;
        el.shareUrlPreview.value = result.url;
        el.shareSizeError.hidden = true;
        el.shareSizeError.textContent = '';
        el.btnConfirmShareCopy.disabled = false;
      } else {
        el.sharePreviewGroup.hidden = true;
        el.shareUrlPreview.value = '';
        el.shareSizeError.hidden = false;
        el.shareSizeError.textContent = result.error;
        el.btnConfirmShareCopy.disabled = true;
      }

      el.shareDialogBackdrop.hidden = false;
      if (announce) {
        announce('Share link privacy warning dialog opened.');
      }

      requestAnimationFrame(() => {
        if (!el.btnConfirmShareCopy.disabled) {
          el.btnConfirmShareCopy.focus();
        } else {
          el.btnCancelShare.focus();
        }
      });
    }

    function closeDialog() {
      if (!el.shareDialogBackdrop || el.shareDialogBackdrop.hidden) return;
      el.shareDialogBackdrop.hidden = true;
      pendingShare = null;
      if (returnFocusEl && typeof returnFocusEl.focus === 'function') {
        returnFocusEl.focus();
      }
      returnFocusEl = null;
    }

    function confirmCopy() {
      if (!pendingShare) return;
      const { hash, url } = pendingShare;
      history.replaceState(null, '', hash);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(
          () => showToast('Shareable link copied to clipboard'),
          () => showToast('Updated URL hash (clipboard blocked)')
        );
      } else {
        showToast('Updated URL hash');
      }
      closeDialog();
    }

    function getFocusableElements() {
      if (!el.shareDialog) return [];
      return Array.from(
        el.shareDialog.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])')
      ).filter((node) => !node.closest('[hidden]'));
    }

    function bind() {
      if (!el.shareDialogBackdrop) return;
      if (el.btnCloseShareDialog) {
        el.btnCloseShareDialog.addEventListener('click', closeDialog);
      }
      if (el.btnCancelShare) {
        el.btnCancelShare.addEventListener('click', closeDialog);
      }
      if (el.btnConfirmShareCopy) {
        el.btnConfirmShareCopy.addEventListener('click', confirmCopy);
      }
      el.shareDialogBackdrop.addEventListener('click', (e) => {
        if (e.target === el.shareDialogBackdrop) {
          closeDialog();
        }
      });
      el.shareDialogBackdrop.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeDialog();
          return;
        }
        if (e.key === 'Tab') {
          const focusables = getFocusableElements();
          if (focusables.length === 0) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      });
    }

    return {
      bind,
      openDialog,
      closeDialog,
      isOpen,
    };
  }

  function copyPatchToClipboard(DiffEngine, state, showToast) {
    const patch = DiffEngine.generateUnifiedPatch(
      state.fileAName,
      state.fileBName,
      state.textA,
      state.textB,
      { ignoreWhitespace: state.ignoreWhitespace, ignoreCase: state.ignoreCase }
    );
    navigator.clipboard.writeText(patch).then(
      () => showToast('Unified diff copied to clipboard'),
      () => showToast('Failed to copy to clipboard')
    );
  }

  function downloadPatchFile(DiffEngine, state, showToast) {
    const patch = DiffEngine.generateUnifiedPatch(
      state.fileAName,
      state.fileBName,
      state.textA,
      state.textB,
      { ignoreWhitespace: state.ignoreWhitespace, ignoreCase: state.ignoreCase }
    );
    const blob = new Blob([patch], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const baseName = sanitizeFileName(state.fileAName, 'original').replace(/\.[^/.]+$/, '');
    a.download = `${baseName || 'original'}_diff.patch`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded .patch file');
  }

  function downloadHtmlReport(state, diffContainer, escapeHtml, showToast) {
    const diffHtml = diffContainer ? diffContainer.innerHTML : '';
    const theme = state.theme === 'dark' ? 'dark' : 'light';
    const reportHtml = `<!DOCTYPE html>
<html lang="en" data-theme="${theme}">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="script-src 'none';">
  <title>Diff Report: ${escapeHtml(state.fileAName)} vs ${escapeHtml(state.fileBName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif; background: #f5f4f0; color: #181715; padding: 24px; }
    [data-theme="dark"] body { background: #141413; color: #eae7e1; }
    h1 { font-size: 20px; margin-bottom: 8px; }
    .meta { font-size: 13px; color: #57534e; margin-bottom: 20px; }
    [data-theme="dark"] .meta { color: #aba59b; }
    table { width: 100%; border-collapse: collapse; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 13px; }
    .diff-gutter { padding: 2px 8px; color: #5f5a54; text-align: right; user-select: none; border-right: 1px solid #e2dfd7; }
    .diff-sign { padding: 2px 4px; text-align: center; }
    .diff-code { padding: 2px 8px; white-space: pre-wrap; overflow-wrap: break-word; }
    .row-added { background: #e9f5ec; }
    .row-removed { background: #fceceb; }
    .row-modified { background: #faf4e1; }
    [data-theme="dark"] .row-added { background: rgba(46, 160, 67, 0.14); }
    [data-theme="dark"] .row-removed { background: rgba(229, 83, 75, 0.15); }
    [data-theme="dark"] .row-modified { background: rgba(210, 153, 34, 0.13); }
    .word-changed-del { background: #f7c7c3; border-bottom: 1.5px dashed #9f1d1d; text-decoration: none; }
    .word-changed-add { background: #bce4c6; border-bottom: 1.5px solid #166534; text-decoration: none; }
    .merge-actions, .sr-only { display: none; }
  </style>
</head>
<body>
  <h1>DiffView Report</h1>
  <div class="meta">Original: ${escapeHtml(state.fileAName)} | Modified: ${escapeHtml(
      state.fileBName
    )} | Generated: ${escapeHtml(new Date().toLocaleString())}</div>
  <div>${diffHtml}</div>
</body>
</html>`;

    const blob = new Blob([reportHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'diff_report.html';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded standalone HTML diff report');
  }

  return {
    MAX_SHARE_ENCODED_LENGTH,
    MAX_SHARE_DECODED_BYTES,
    sanitizeFileName,
    encodeSharePayload,
    decodeShareHash,
    createShareController,
    copyPatchToClipboard,
    downloadPatchFile,
    downloadHtmlReport,
  };
}));
