/**
 * DiffView Main Application Controller
 * Handles UI interactions, rendering, drag-and-drop, options, and exports.
 */
(function () {
  'use strict';

  // State
  const state = {
    fileAName: 'original.txt',
    fileBName: 'modified.txt',
    textA: '',
    textB: '',
    viewMode: 'split', // 'split' | 'unified'
    ignoreWhitespace: false,
    ignoreCase: false,
    wordDiff: true,
    collapseUnchanged: false,
    onlyDiffs: false,
    lang: 'auto',
    undoStack: [],
    contextLines: 3,
    expandedFolds: new Set(),
    currentChangeIndex: -1,
    searchQuery: '',
    theme: localStorage.getItem('diffview_theme') || 'dark',
  };

  // DOM Elements
  const el = {
    // Theme
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeIcon: document.getElementById('themeIcon'),

    // Input panels
    textareaA: document.getElementById('textareaA'),
    textareaB: document.getElementById('textareaB'),
    dropzoneA: document.getElementById('dropzoneA'),
    dropzoneB: document.getElementById('dropzoneB'),
    fileInputA: document.getElementById('fileInputA'),
    fileInputB: document.getElementById('fileInputB'),
    fileNameA: document.getElementById('fileNameA'),
    fileNameB: document.getElementById('fileNameB'),
    fileStatsA: document.getElementById('fileStatsA'),
    fileStatsB: document.getElementById('fileStatsB'),
    btnBrowseA: document.getElementById('btnBrowseA'),
    btnBrowseB: document.getElementById('btnBrowseB'),
    btnPasteA: document.getElementById('btnPasteA'),
    btnCopyA: document.getElementById('btnCopyA'),
    btnPasteB: document.getElementById('btnPasteB'),
    btnCopyB: document.getElementById('btnCopyB'),

    // Top actions
    sampleSelect: document.getElementById('sampleSelect'),
    btnSwap: document.getElementById('btnSwap'),
    btnClear: document.getElementById('btnClear'),
    btnFormatJson: document.getElementById('btnFormatJson'),
    btnSortLines: document.getElementById('btnSortLines'),
    toggleInputsBtn: document.getElementById('toggleInputsBtn'),
    inputsGrid: document.getElementById('inputsGrid'),

    // Toolbar
    btnViewSplit: document.getElementById('btnViewSplit'),
    btnViewUnified: document.getElementById('btnViewUnified'),
    chkCollapse: document.getElementById('chkCollapse'),
    chkOnlyDiffs: document.getElementById('chkOnlyDiffs'),
    chkIgnoreWhitespace: document.getElementById('chkIgnoreWhitespace'),
    chkIgnoreCase: document.getElementById('chkIgnoreCase'),
    chkWrapLines: document.getElementById('chkWrapLines'),
    langSelect: document.getElementById('langSelect'),
    btnUndoMerge: document.getElementById('btnUndoMerge'),
    chkWordDiff: document.getElementById('chkWordDiff'),
    btnPrevChange: document.getElementById('btnPrevChange'),
    btnNextChange: document.getElementById('btnNextChange'),
    changeCounter: document.getElementById('changeCounter'),
    searchInput: document.getElementById('searchInput'),

    // Exports
    btnShareLink: document.getElementById('btnShareLink'),
    btnCopyPatch: document.getElementById('btnCopyPatch'),
    btnDownloadPatch: document.getElementById('btnDownloadPatch'),
    btnDownloadReport: document.getElementById('btnDownloadReport'),

    // Stats
    statAdded: document.getElementById('statAdded'),
    statRemoved: document.getElementById('statRemoved'),
    statModified: document.getElementById('statModified'),
    statUnchanged: document.getElementById('statUnchanged'),
    statSummaryText: document.getElementById('statSummaryText'),

    // Viewport
    diffViewport: document.getElementById('diffViewport'),
    diffContainer: document.getElementById('diffContainer'),
    diffMinimap: document.getElementById('diffMinimap'),
    toastContainer: document.getElementById('toastContainer'),
  };

  // Initialize
  function init() {
    applyTheme(state.theme);
    if (window.innerWidth <= 640) {
      state.viewMode = 'unified';
      el.btnViewUnified.classList.add('active');
      el.btnViewUnified.setAttribute('aria-pressed', 'true');
      el.btnViewSplit.classList.remove('active');
      el.btnViewSplit.setAttribute('aria-pressed', 'false');
    }
    bindEvents();
    registerServiceWorker();

    if (loadFromShareHash()) {
      return;
    }

    // Start with empty inputs so users can paste or drop files immediately
    updateFileLabels();
    renderDiff();
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('diffview_theme', theme);
    if (el.themeIcon) {
      el.themeIcon.textContent = theme === 'light' ? '🌙' : '☀️';
    }
  }

  function bindEvents() {
    // Theme toggle
    el.themeToggleBtn.addEventListener('click', () => {
      applyTheme(state.theme === 'light' ? 'dark' : 'light');
    });

    // Text area inputs
    let debounceTimer;
    function onTextChange() {
      state.textA = el.textareaA.value;
      state.textB = el.textareaB.value;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        updateFileLabels();
        renderDiff();
      }, 150);
    }
    el.textareaA.addEventListener('input', onTextChange);
    el.textareaB.addEventListener('input', onTextChange);

    // Browse, Paste, Copy buttons
    el.btnBrowseA.addEventListener('click', () => el.fileInputA.click());
    el.btnBrowseB.addEventListener('click', () => el.fileInputB.click());

    if (el.btnPasteA) el.btnPasteA.addEventListener('click', () => pasteFromClipboard('A'));
    if (el.btnPasteB) el.btnPasteB.addEventListener('click', () => pasteFromClipboard('B'));
    if (el.btnCopyA) el.btnCopyA.addEventListener('click', () => copySideText('A'));
    if (el.btnCopyB) el.btnCopyB.addEventListener('click', () => copySideText('B'));

    el.fileInputA.addEventListener('change', (e) => handleFileSelect(e, 'A'));
    el.fileInputB.addEventListener('change', (e) => handleFileSelect(e, 'B'));

    // Drag and Drop
    setupDropzone(el.dropzoneA, 'A');
    setupDropzone(el.dropzoneB, 'B');

    // Sample selection
    el.sampleSelect.addEventListener('change', (e) => {
      if (e.target.value) {
        loadSample(e.target.value);
      }
    });

    // Swap files
    el.btnSwap.addEventListener('click', swapFiles);

    // Clear
    el.btnClear.addEventListener('click', clearFiles);

    // Format JSON & Sort Lines
    if (el.btnFormatJson) {
      el.btnFormatJson.addEventListener('click', formatBothJson);
    }
    if (el.btnSortLines) {
      el.btnSortLines.addEventListener('click', sortBothLines);
    }

    // Toggle Input Collapsing to maximize diff reading space
    let inputsVisible = true;
    el.toggleInputsBtn.addEventListener('click', () => {
      inputsVisible = !inputsVisible;
      el.inputsGrid.style.display = inputsVisible ? 'grid' : 'none';
      el.toggleInputsBtn.setAttribute('aria-expanded', String(inputsVisible));
      el.toggleInputsBtn.textContent = inputsVisible ? 'Hide Input Panels ▲' : 'Show Input Panels ▼';
    });

    // View Mode toggles
    el.btnViewSplit.addEventListener('click', () => setViewMode('split'));
    el.btnViewUnified.addEventListener('click', () => setViewMode('unified'));

    // Checkboxes
    el.chkCollapse.addEventListener('change', (e) => {
      state.collapseUnchanged = e.target.checked;
      state.expandedFolds.clear();
      renderDiff();
    });

    if (el.chkOnlyDiffs) {
      el.chkOnlyDiffs.addEventListener('change', (e) => {
        state.onlyDiffs = e.target.checked;
        renderDiff();
      });
    }

    el.chkIgnoreWhitespace.addEventListener('change', (e) => {
      state.ignoreWhitespace = e.target.checked;
      renderDiff();
    });

    el.chkIgnoreCase.addEventListener('change', (e) => {
      state.ignoreCase = e.target.checked;
      renderDiff();
    });

    if (el.chkWrapLines) {
      el.chkWrapLines.addEventListener('change', (e) => {
        el.diffViewport.classList.toggle('no-wrap', !e.target.checked);
      });
    }

    if (el.langSelect) {
      el.langSelect.addEventListener('change', (e) => {
        state.lang = e.target.value;
        renderDiff();
      });
    }

    if (el.btnUndoMerge) {
      el.btnUndoMerge.addEventListener('click', undoLastMerge);
    }

    if (el.diffMinimap) {
      el.diffMinimap.addEventListener('click', (e) => {
        const rect = el.diffMinimap.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        const targetEl = el.diffContainer.querySelector('tbody');
        if (!targetEl) return;
        const rows = targetEl.querySelectorAll('tr');
        const idx = Math.min(rows.length - 1, Math.floor(ratio * rows.length));
        if (rows[idx]) {
          rows[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }

    el.chkWordDiff.addEventListener('change', (e) => {
      state.wordDiff = e.target.checked;
      renderDiff();
    });

    // Change navigation
    el.btnPrevChange.addEventListener('click', () => navigateChange(-1));
    el.btnNextChange.addEventListener('click', () => navigateChange(1));

    // Search inside diff
    el.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value.trim().toLowerCase();
      applySearchHighlight();
    });

    // Export buttons
    if (el.btnShareLink) {
      el.btnShareLink.addEventListener('click', copyShareLink);
    }
    el.btnCopyPatch.addEventListener('click', copyPatchToClipboard);
    el.btnDownloadPatch.addEventListener('click', downloadPatchFile);
    el.btnDownloadReport.addEventListener('click', downloadHtmlReport);

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      // Don't intercept when user is actively typing in textareas or search
      if (['TEXTAREA', 'INPUT'].includes(e.target.tagName)) {
        if (e.key === 'Escape') {
          e.target.blur();
        }
        return;
      }
      if (e.key === 'j' || (e.altKey && e.key === 'ArrowDown')) {
        e.preventDefault();
        navigateChange(1);
      } else if (e.key === 'k' || (e.altKey && e.key === 'ArrowUp')) {
        e.preventDefault();
        navigateChange(-1);
      } else if (e.altKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        swapFiles();
      } else if (e.altKey && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        setViewMode(state.viewMode === 'split' ? 'unified' : 'split');
      }
    });
  }

  function setupDropzone(dropzone, side) {
    ['dragenter', 'dragover'].forEach((eventName) => {
      dropzone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('drag-over');
      });
    });

    ['dragleave', 'drop'].forEach((eventName) => {
      dropzone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('drag-over');
      });
    });

    dropzone.addEventListener('drop', (e) => {
      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        readFile(files[0], side);
      }
    });
  }

  function handleFileSelect(e, side) {
    const file = e.target.files[0];
    if (file) {
      readFile(file, side);
    }
  }

  function readFile(file, side) {
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target.result;
      if (side === 'A') {
        state.fileAName = file.name;
        state.textA = content;
        el.textareaA.value = content;
      } else {
        state.fileBName = file.name;
        state.textB = content;
        el.textareaB.value = content;
      }
      updateFileLabels();
      renderDiff();
      showToast(`Loaded ${file.name}`);
    };
    reader.onerror = () => {
      showToast(`Error reading ${file.name}`);
    };
    reader.readAsText(file);
  }

  function updateFileLabels() {
    el.fileNameA.textContent = state.fileAName;
    el.fileNameB.textContent = state.fileBName;

    const linesA = state.textA ? state.textA.split(/\r?\n/).length : 0;
    const linesB = state.textB ? state.textB.split(/\r?\n/).length : 0;
    const sizeA = formatBytes(new Blob([state.textA]).size);
    const sizeB = formatBytes(new Blob([state.textB]).size);

    el.fileStatsA.textContent = `${linesA} lines (${sizeA})`;
    el.fileStatsB.textContent = `${linesB} lines (${sizeB})`;
  }

  function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  function loadSample(key) {
    const sample = window.DiffSamples && window.DiffSamples[key];
    if (!sample) return;
    state.fileAName = sample.fileA;
    state.fileBName = sample.fileB;
    state.textA = sample.textA;
    state.textB = sample.textB;
    el.textareaA.value = sample.textA;
    el.textareaB.value = sample.textB;
    updateFileLabels();
    renderDiff();
    showToast(`Loaded "${sample.name}" sample`);
  }

  function swapFiles() {
    const tempName = state.fileAName;
    state.fileAName = state.fileBName;
    state.fileBName = tempName;

    const tempText = state.textA;
    state.textA = state.textB;
    state.textB = tempText;

    el.textareaA.value = state.textA;
    el.textareaB.value = state.textB;

    updateFileLabels();
    renderDiff();
    showToast('Swapped Original and Modified files');
  }

  async function pasteFromClipboard(side) {
    try {
      const text = await navigator.clipboard.readText();
      if (side === 'A') {
        state.textA = text;
        el.textareaA.value = text;
      } else {
        state.textB = text;
        el.textareaB.value = text;
      }
      updateFileLabels();
      renderDiff();
      showToast(`Pasted clipboard into File ${side}`);
    } catch {
      showToast('Clipboard read blocked — press Ctrl+V inside the box');
      (side === 'A' ? el.textareaA : el.textareaB).focus();
    }
  }

  function copySideText(side) {
    const text = side === 'A' ? state.textA : state.textB;
    if (!text) {
      showToast(`File ${side} is empty`);
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => showToast(`Copied File ${side} to clipboard`),
      () => showToast('Failed to copy to clipboard')
    );
  }

  function clearFiles() {
    state.fileAName = 'original.txt';
    state.fileBName = 'modified.txt';
    state.textA = '';
    state.textB = '';
    el.textareaA.value = '';
    el.textareaB.value = '';
    updateFileLabels();
    renderDiff();
    showToast('Cleared inputs');
  }

  function setViewMode(mode) {
    state.viewMode = mode;
    if (mode === 'split') {
      el.btnViewSplit.classList.add('active');
      el.btnViewSplit.setAttribute('aria-pressed', 'true');
      el.btnViewUnified.classList.remove('active');
      el.btnViewUnified.setAttribute('aria-pressed', 'false');
    } else {
      el.btnViewUnified.classList.add('active');
      el.btnViewUnified.setAttribute('aria-pressed', 'true');
      el.btnViewSplit.classList.remove('active');
      el.btnViewSplit.setAttribute('aria-pressed', 'false');
    }
    renderDiff();
  }

  function formatBothJson() {
    let formattedCount = 0;
    try {
      if (state.textA.trim()) {
        state.textA = JSON.stringify(JSON.parse(state.textA), null, 2);
        el.textareaA.value = state.textA;
        formattedCount++;
      }
      if (state.textB.trim()) {
        state.textB = JSON.stringify(JSON.parse(state.textB), null, 2);
        el.textareaB.value = state.textB;
        formattedCount++;
      }
      if (formattedCount > 0) {
        updateFileLabels();
        renderDiff();
        showToast('Formatted JSON in both panels');
      } else {
        showToast('Nothing to format');
      }
    } catch {
      showToast('Invalid JSON detected — unable to format');
    }
  }

  function sortBothLines() {
    if (!state.textA && !state.textB) {
      showToast('Nothing to sort');
      return;
    }
    if (state.textA) {
      state.textA = state.textA.replace(/\r\n/g, '\n').split('\n').sort().join('\n');
      el.textareaA.value = state.textA;
    }
    if (state.textB) {
      state.textB = state.textB.replace(/\r\n/g, '\n').split('\n').sort().join('\n');
      el.textareaB.value = state.textB;
    }
    updateFileLabels();
    renderDiff();
    showToast('Sorted lines alphabetically');
  }

  function copyShareLink() {
    try {
      const payload = JSON.stringify({
        na: state.fileAName,
        nb: state.fileBName,
        a: state.textA,
        b: state.textB,
      });
      const bytes = new TextEncoder().encode(payload);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      const encoded = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      if (encoded.length > 16000) {
        showToast('Diff is too large for a URL link — use .patch export instead');
        return;
      }
      const url = `${window.location.origin}${window.location.pathname}#share=${encoded}`;
      history.replaceState(null, '', `#share=${encoded}`);
      navigator.clipboard.writeText(url).then(
        () => showToast('Shareable link copied to clipboard!'),
        () => showToast('Updated URL hash (clipboard blocked)')
      );
    } catch {
      showToast('Unable to generate share link');
    }
  }

  function loadFromShareHash() {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#share=')) return false;
    try {
      let b64 = hash.slice(7).replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const data = JSON.parse(new TextDecoder().decode(bytes));
      state.fileAName = data.na || 'original.txt';
      state.fileBName = data.nb || 'modified.txt';
      state.textA = data.a || '';
      state.textB = data.b || '';
      el.textareaA.value = state.textA;
      el.textareaB.value = state.textB;
      updateFileLabels();
      renderDiff();
      showToast('Loaded shared diff from URL');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Escape HTML to safely render source code
   */
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Render word-diff segments with semantic <del>/<ins> tags for accessibility
   */
  function renderSegments(segments, changedClass) {
    if (!segments || segments.length === 0) return '';
    const tag = changedClass === 'word-changed-del' ? 'del' : 'ins';
    return segments
      .map((seg) => {
        const text = escapeHtml(seg.text);
        return seg.changed ? `<${tag} class="${changedClass}">${text}</${tag}>` : text;
      })
      .join('');
  }

  /**
   * Main Render function
   */
  let lastDiffResult = null;

  function renderDiff() {
    state.currentChangeIndex = -1;

    // Both files empty
    if (!state.textA && !state.textB) {
      renderEmptyState('No files or text provided', 'Paste text above or drop two files to compare differences.');
      updateStats({ added: 0, removed: 0, modified: 0, unchanged: 0 }, 0);
      return;
    }

    const diffResult = DiffEngine.buildDiffRows(state.textA, state.textB, {
      ignoreWhitespace: state.ignoreWhitespace,
      ignoreCase: state.ignoreCase,
      wordDiff: state.wordDiff,
    });
    lastDiffResult = diffResult;

    updateStats(diffResult.stats, diffResult.changeCount);

    if (state.textA === state.textB) {
      renderEmptyState('Files are identical', 'Zero differences detected between the two files.');
      return;
    }

    let rowsToRender;
    if (state.onlyDiffs) {
      rowsToRender = diffResult.rows
        .map((r, i) => ({ kind: 'row', row: r, index: i }))
        .filter((item) => item.row.type !== 'equal');
    } else if (state.collapseUnchanged) {
      rowsToRender = DiffEngine.collapseUnchangedRows(
        diffResult.rows,
        state.contextLines,
        state.expandedFolds
      );
    } else {
      rowsToRender = diffResult.rows.map((r, i) => ({ kind: 'row', row: r, index: i }));
    }

    if (state.viewMode === 'split') {
      renderSplitView(rowsToRender);
    } else {
      renderUnifiedView(rowsToRender);
    }

    renderMinimap(diffResult.rows);
    applySearchHighlight();
  }

  function updateStats(stats, changeCount) {
    el.statAdded.textContent = `+${stats.added}`;
    el.statRemoved.textContent = `-${stats.removed}`;
    el.statModified.textContent = `~${stats.modified}`;
    el.statUnchanged.textContent = `${stats.unchanged}`;

    const totalDiffLines = stats.added + stats.removed + stats.modified;
    el.statSummaryText.textContent = `${totalDiffLines} changed lines in ${changeCount} change block${
      changeCount === 1 ? '' : 's'
    }`;
    el.changeCounter.textContent = changeCount > 0 ? `0 of ${changeCount}` : '0 changes';
  }

  function renderEmptyState(title, subtitle) {
    if (el.diffMinimap) el.diffMinimap.innerHTML = '';
    el.diffContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-title">${escapeHtml(title)}</div>
        <div class="empty-state-subtitle">${escapeHtml(subtitle)}</div>
      </div>
    `;
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function getActiveLanguage() {
    if (state.lang && state.lang !== 'auto') return state.lang;
    if (window.SyntaxHighlight) {
      return window.SyntaxHighlight.detectLanguage(
        state.fileAName || state.fileBName,
        state.textA || state.textB
      );
    }
    return 'plain';
  }

  function highlightSyntax(text, lang) {
    if (window.SyntaxHighlight && lang && lang !== 'plain') {
      return window.SyntaxHighlight.highlightLine(text, lang);
    }
    return escapeHtml(text);
  }

  function renderMinimap(rows) {
    if (!el.diffMinimap) return;
    if (!rows || rows.length === 0) {
      el.diffMinimap.innerHTML = '';
      return;
    }
    const total = rows.length;
    const ticks = [];
    for (let i = 0; i < total; i++) {
      const t = rows[i].type;
      if (t !== 'equal') {
        const topPct = ((i / total) * 100).toFixed(2);
        const hPct = Math.max(0.8, (1 / total) * 100).toFixed(2);
        ticks.push(`<div class="minimap-tick ${t}" style="top:${topPct}%;height:${hPct}%"></div>`);
      }
    }
    el.diffMinimap.innerHTML = ticks.join('');
  }

  function updateUndoButton() {
    if (el.btnUndoMerge) {
      el.btnUndoMerge.disabled = state.undoStack.length === 0;
    }
  }

  function mergeHunk(groupId, direction) {
    if (!lastDiffResult) return;
    const rows = lastDiffResult.rows;
    const hunkRows = rows.filter((r) => r.changeGroupId === groupId);
    if (hunkRows.length === 0) return;

    state.undoStack.push({
      textA: state.textA,
      textB: state.textB,
    });
    updateUndoButton();

    const newLinesA = [];
    const newLinesB = [];
    let mergedAdded = false;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.changeGroupId === groupId) {
        if (!mergedAdded) {
          mergedAdded = true;
          if (direction === 'AtoB') {
            hunkRows.forEach((hr) => {
              if (hr.oldText !== null) {
                newLinesA.push(hr.oldText);
                newLinesB.push(hr.oldText);
              }
            });
          } else {
            hunkRows.forEach((hr) => {
              if (hr.newText !== null) {
                newLinesA.push(hr.newText);
                newLinesB.push(hr.newText);
              }
            });
          }
        }
      } else {
        if (r.oldText !== null) newLinesA.push(r.oldText);
        if (r.newText !== null) newLinesB.push(r.newText);
      }
    }

    state.textA = newLinesA.join('\n');
    state.textB = newLinesB.join('\n');
    el.textareaA.value = state.textA;
    el.textareaB.value = state.textB;
    updateFileLabels();
    renderDiff();
    showToast(direction === 'AtoB' ? 'Merged change to Modified (B)' : 'Merged change to Original (A)');
  }

  function undoLastMerge() {
    if (state.undoStack.length === 0) return;
    const prev = state.undoStack.pop();
    state.textA = prev.textA;
    state.textB = prev.textB;
    el.textareaA.value = state.textA;
    el.textareaB.value = state.textB;
    updateUndoButton();
    updateFileLabels();
    renderDiff();
    showToast('Undid last merge');
  }

  function bindMergeButtons() {
    el.diffContainer.querySelectorAll('.merge-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const gid = parseInt(btn.getAttribute('data-group'), 10);
        const dir = btn.getAttribute('data-dir');
        if (!Number.isNaN(gid) && dir) {
          mergeHunk(gid, dir);
        }
      });
    });
  }

  /**
   * Render Side-by-Side (Split) View
   */
  function renderSplitView(items) {
    const lang = getActiveLanguage();
    const seenGroups = new Set();
    let html = `
      <table class="diff-table">
        <colgroup>
          <col class="col-gutter">
          <col class="col-sign">
          <col class="col-code">
          <col class="col-gutter">
          <col class="col-sign">
          <col class="col-code">
        </colgroup>
        <tbody>
    `;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'fold') {
        html += `
          <tr class="diff-fold-row" data-fold-id="${item.foldId}" tabindex="0" role="button" aria-label="Expand ${item.count} unchanged lines, lines ${item.startIndex + 1} to ${item.endIndex}">
            <td colspan="6" class="diff-fold-cell">
              ↕ Expand ${item.count} unchanged lines (lines ${item.startIndex + 1}–${item.endIndex})
            </td>
          </tr>
        `;
        continue;
      }

      const r = item.row;
      const changeAttr = r.changeGroupId !== null ? ` data-change-group="${r.changeGroupId}"` : '';
      let rowClass = 'diff-row';
      if (r.type === 'added') rowClass += ' row-added';
      else if (r.type === 'removed') rowClass += ' row-removed';
      else if (r.type === 'modified') rowClass += ' row-modified';

      // Left column content
      let leftGutter = r.oldLineNum !== null ? r.oldLineNum : '';
      let leftSign = r.type === 'removed' || r.type === 'modified' ? '-' : '';
      let leftCode = '';
      if (r.type === 'equal') {
        leftCode = highlightSyntax(r.oldText, lang);
      } else if (r.type === 'removed') {
        leftCode = highlightSyntax(r.oldText, lang);
      } else if (r.type === 'modified') {
        leftCode = r.leftSegments
          ? renderSegments(r.leftSegments, 'word-changed-del')
          : highlightSyntax(r.oldText, lang);
      }

      // Right column content
      let rightGutter = r.newLineNum !== null ? r.newLineNum : '';
      let rightSign = r.type === 'added' || r.type === 'modified' ? '+' : '';
      let rightCode = '';
      if (r.type === 'equal') {
        rightCode = highlightSyntax(r.newText, lang);
      } else if (r.type === 'added') {
        rightCode = highlightSyntax(r.newText, lang);
      } else if (r.type === 'modified') {
        rightCode = r.rightSegments
          ? renderSegments(r.rightSegments, 'word-changed-add')
          : highlightSyntax(r.newText, lang);
      }

      let mergeHtml = '';
      if (r.changeGroupId !== null && !seenGroups.has(r.changeGroupId)) {
        seenGroups.add(r.changeGroupId);
        mergeHtml = `<span class="merge-actions">` +
          `<button class="merge-btn" type="button" data-group="${r.changeGroupId}" data-dir="AtoB" title="Apply File A change to File B" aria-label="Apply change block ${r.changeGroupId + 1} from A to B">→</button>` +
          `<button class="merge-btn" type="button" data-group="${r.changeGroupId}" data-dir="BtoA" title="Apply File B change to File A" aria-label="Apply change block ${r.changeGroupId + 1} from B to A">←</button>` +
          `</span>`;
      }

      const leftEmptyClass = r.type === 'added' ? ' diff-empty' : '';
      const rightEmptyClass = r.type === 'removed' ? ' diff-empty' : '';

      const leftSrPrefix = r.type === 'removed' ? '<span class="sr-only">Removed: </span>' : r.type === 'modified' ? '<span class="sr-only">Original: </span>' : '';
      const rightSrPrefix = r.type === 'added' ? '<span class="sr-only">Added: </span>' : r.type === 'modified' ? '<span class="sr-only">Modified: </span>' : '';

      html += `
        <tr class="${rowClass}"${changeAttr}>
          <td class="diff-gutter side-left${leftEmptyClass}">${leftGutter}</td>
          <td class="diff-sign side-left${leftEmptyClass}" aria-hidden="true">${leftSign}</td>
          <td class="diff-code side-left${leftEmptyClass}">${mergeHtml}${leftSrPrefix}${leftCode || '&nbsp;'}</td>

          <td class="diff-gutter side-right${rightEmptyClass}">${rightGutter}</td>
          <td class="diff-sign side-right${rightEmptyClass}" aria-hidden="true">${rightSign}</td>
          <td class="diff-code side-right${rightEmptyClass}">${rightSrPrefix}${rightCode || '&nbsp;'}</td>
        </tr>
      `;
    }

    html += `</tbody></table>`;
    el.diffContainer.innerHTML = html;
    bindFoldClicks();
    bindMergeButtons();
  }

  /**
   * Render Unified (Inline) View
   */
  function renderUnifiedView(items) {
    const lang = getActiveLanguage();
    let html = `
      <table class="unified-table">
        <colgroup>
          <col class="col-gutter-a">
          <col class="col-gutter-b">
          <col class="col-sign">
          <col class="col-code">
        </colgroup>
        <tbody>
    `;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'fold') {
        html += `
          <tr class="diff-fold-row" data-fold-id="${item.foldId}" tabindex="0" role="button" aria-label="Expand ${item.count} unchanged lines, lines ${item.startIndex + 1} to ${item.endIndex}">
            <td colspan="4" class="diff-fold-cell">
              ↕ Expand ${item.count} unchanged lines (lines ${item.startIndex + 1}–${item.endIndex})
            </td>
          </tr>
        `;
        continue;
      }

      const r = item.row;
      const changeAttr = r.changeGroupId !== null ? ` data-change-group="${r.changeGroupId}"` : '';

      if (r.type === 'equal') {
        html += `
          <tr class="unified-row" ${changeAttr}>
            <td class="diff-gutter">${r.oldLineNum}</td>
            <td class="diff-gutter">${r.newLineNum}</td>
            <td class="diff-sign">&nbsp;</td>
            <td class="diff-code">${highlightSyntax(r.oldText, lang) || '&nbsp;'}</td>
          </tr>
        `;
      } else if (r.type === 'removed') {
        html += `
          <tr class="unified-row row-removed"${changeAttr}>
            <td class="diff-gutter">${r.oldLineNum}</td>
            <td class="diff-gutter"></td>
            <td class="diff-sign" aria-hidden="true">-</td>
            <td class="diff-code"><span class="sr-only">Removed: </span>${highlightSyntax(r.oldText, lang) || '&nbsp;'}</td>
          </tr>
        `;
      } else if (r.type === 'added') {
        html += `
          <tr class="unified-row row-added"${changeAttr}>
            <td class="diff-gutter"></td>
            <td class="diff-gutter">${r.newLineNum}</td>
            <td class="diff-sign" aria-hidden="true">+</td>
            <td class="diff-code"><span class="sr-only">Added: </span>${highlightSyntax(r.newText, lang) || '&nbsp;'}</td>
          </tr>
        `;
      } else if (r.type === 'modified') {
        // Red line followed by Green line
        const leftCode = r.leftSegments
          ? renderSegments(r.leftSegments, 'word-changed-del')
          : highlightSyntax(r.oldText, lang);
        const rightCode = r.rightSegments
          ? renderSegments(r.rightSegments, 'word-changed-add')
          : highlightSyntax(r.newText, lang);

        html += `
          <tr class="unified-row row-removed"${changeAttr}>
            <td class="diff-gutter">${r.oldLineNum}</td>
            <td class="diff-gutter"></td>
            <td class="diff-sign" aria-hidden="true">-</td>
            <td class="diff-code"><span class="sr-only">Removed: </span>${leftCode || '&nbsp;'}</td>
          </tr>
          <tr class="unified-row row-added"${changeAttr}>
            <td class="diff-gutter"></td>
            <td class="diff-gutter">${r.newLineNum}</td>
            <td class="diff-sign" aria-hidden="true">+</td>
            <td class="diff-code"><span class="sr-only">Added: </span>${rightCode || '&nbsp;'}</td>
          </tr>
        `;
      }
    }

    html += `</tbody></table>`;
    el.diffContainer.innerHTML = html;
    bindFoldClicks();
  }

  function bindFoldClicks() {
    const foldRows = el.diffContainer.querySelectorAll('.diff-fold-row');
    foldRows.forEach((row) => {
      const expand = () => {
        const foldId = row.getAttribute('data-fold-id');
        if (foldId) {
          state.expandedFolds.add(foldId);
          renderDiff();
        }
      };
      row.addEventListener('click', expand);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          expand();
        }
      });
    });
  }

  /**
   * Navigate between changes
   */
  function navigateChange(direction) {
    if (!lastDiffResult || lastDiffResult.changeCount === 0) return;
    const total = lastDiffResult.changeCount;

    if (state.currentChangeIndex === -1) {
      state.currentChangeIndex = direction > 0 ? 0 : total - 1;
    } else {
      state.currentChangeIndex = (state.currentChangeIndex + direction + total) % total;
    }

    el.changeCounter.textContent = `${state.currentChangeIndex + 1} of ${total}`;

    // Clear previous focus highlight
    const prevFocus = el.diffContainer.querySelectorAll('.current-change-focus');
    prevFocus.forEach((node) => node.classList.remove('current-change-focus'));

    // Find rows matching changeGroupId
    const matchingRows = el.diffContainer.querySelectorAll(
      `[data-change-group="${state.currentChangeIndex}"]`
    );
    if (matchingRows.length > 0) {
      matchingRows.forEach((r) => r.classList.add('current-change-focus'));
      matchingRows[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  /**
   * Search / Find highlighting
   */
  function applySearchHighlight() {
    const query = state.searchQuery;
    const codeCells = el.diffContainer.querySelectorAll('.diff-code');
    if (!query) {
      codeCells.forEach((cell) => {
        const matches = cell.querySelectorAll('.search-match');
        matches.forEach((m) => {
          const parent = m.parentNode;
          parent.replaceChild(document.createTextNode(m.textContent), m);
          parent.normalize();
        });
      });
      return;
    }

    codeCells.forEach((cell) => {
      highlightTextInNode(cell, query);
    });
  }

  function highlightTextInNode(node, query) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent;
      const lower = text.toLowerCase();
      const index = lower.indexOf(query);
      if (index !== -1) {
        const matchText = text.substring(index, index + query.length);
        const span = document.createElement('span');
        span.className = 'search-match';
        span.textContent = matchText;

        const after = node.splitText(index);
        after.textContent = after.textContent.substring(query.length);
        node.parentNode.insertBefore(span, after);
        highlightTextInNode(after, query);
      }
    } else if (node.nodeType === Node.ELEMENT_NODE && !node.classList.contains('search-match')) {
      for (let i = 0; i < node.childNodes.length; i++) {
        highlightTextInNode(node.childNodes[i], query);
      }
    }
  }

  /**
   * Export & Copy Utilities
   */
  function copyPatchToClipboard() {
    const patch = DiffEngine.generateUnifiedPatch(
      state.fileAName,
      state.fileBName,
      state.textA,
      state.textB,
      { ignoreWhitespace: state.ignoreWhitespace, ignoreCase: state.ignoreCase }
    );
    navigator.clipboard.writeText(patch).then(
      () => showToast('Unified diff copied to clipboard!'),
      () => showToast('Failed to copy to clipboard')
    );
  }

  function downloadPatchFile() {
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
    a.download = `${state.fileAName.replace(/\.[^/.]+$/, '')}_diff.patch`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded .patch file');
  }

  function downloadHtmlReport() {
    const diffHtml = el.diffContainer.innerHTML;
    const reportHtml = `<!DOCTYPE html>
<html lang="en" data-theme="${state.theme}">
<head>
  <meta charset="UTF-8">
  <title>Diff Report: ${escapeHtml(state.fileAName)} vs ${escapeHtml(state.fileBName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0d1117; color: #c9d1d9; padding: 24px; }
    [data-theme="light"] body { background: #fff; color: #1f2328; }
    h1 { font-size: 20px; margin-bottom: 8px; }
    .meta { font-size: 13px; color: #8b949e; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; font-family: monospace; font-size: 13px; }
    .diff-gutter { padding: 2px 8px; color: #6e7681; text-align: right; user-select: none; border-right: 1px solid #30363d; }
    .diff-sign { padding: 2px 4px; text-align: center; }
    .diff-code { padding: 2px 8px; white-space: pre-wrap; word-break: break-all; }
    .row-added { background: rgba(46, 160, 67, 0.18); }
    .row-removed { background: rgba(248, 81, 73, 0.18); }
    .row-modified { background: rgba(210, 153, 34, 0.15); }
    .word-changed-del { background: rgba(248, 81, 73, 0.5); }
    .word-changed-add { background: rgba(46, 160, 67, 0.5); }
  </style>
</head>
<body>
  <h1>DiffView Report</h1>
  <div class="meta">Original: ${escapeHtml(state.fileAName)} | Modified: ${escapeHtml(
      state.fileBName
    )} | Generated: ${new Date().toLocaleString()}</div>
  <div>${diffHtml}</div>
</body>
</html>`;

    const blob = new Blob([reportHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diff_report.html`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded standalone HTML diff report');
  }

  function showToast(message) {
    if (!el.toastContainer) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    el.toastContainer.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 250);
    }, 2500);
  }

  // Launch when ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
