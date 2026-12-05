/**
 * DiffView Main Application Controller
 * Coordinates application state, Web Worker diff execution, input handling, and UI modules.
 */
(function () {
  'use strict';

  const WORKER_LINE_THRESHOLD = 1500;
  const WORKER_CHAR_THRESHOLD = 60000;

  const THEME_ICONS = {
    light: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><path d="M13.5 9.8A5.8 5.8 0 0 1 6.2 2.5a5.8 5.8 0 1 0 7.3 7.3Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
    dark: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="3" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  };

  const ShareExport = window.DiffView && window.DiffView.ShareExport;
  const RendererMod = window.DiffView && window.DiffView.Renderer;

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
    theme: localStorage.getItem('diffview_theme') || 'light',
  };

  const el = {
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeIcon: document.getElementById('themeIcon'),
    themeColorMeta: document.getElementById('themeColorMeta'),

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

    sampleSelect: document.getElementById('sampleSelect'),
    btnSwap: document.getElementById('btnSwap'),
    btnClear: document.getElementById('btnClear'),
    btnFormatJson: document.getElementById('btnFormatJson'),
    btnSortLines: document.getElementById('btnSortLines'),
    toggleInputsBtn: document.getElementById('toggleInputsBtn'),
    inputsGrid: document.getElementById('inputsGrid'),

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
    searchCount: document.getElementById('searchCount'),

    btnShareLink: document.getElementById('btnShareLink'),
    btnCopyPatch: document.getElementById('btnCopyPatch'),
    btnDownloadPatch: document.getElementById('btnDownloadPatch'),
    btnDownloadReport: document.getElementById('btnDownloadReport'),

    shareDialogBackdrop: document.getElementById('shareDialogBackdrop'),
    shareDialog: document.getElementById('shareDialog'),
    btnCloseShareDialog: document.getElementById('btnCloseShareDialog'),
    btnCancelShare: document.getElementById('btnCancelShare'),
    btnConfirmShareCopy: document.getElementById('btnConfirmShareCopy'),
    sharePreviewGroup: document.getElementById('sharePreviewGroup'),
    shareUrlPreview: document.getElementById('shareUrlPreview'),
    shareSizeError: document.getElementById('shareSizeError'),

    statAdded: document.getElementById('statAdded'),
    statRemoved: document.getElementById('statRemoved'),
    statModified: document.getElementById('statModified'),
    statUnchanged: document.getElementById('statUnchanged'),
    statSummaryText: document.getElementById('statSummaryText'),

    diffViewport: document.getElementById('diffViewport'),
    diffContainer: document.getElementById('diffContainer'),
    diffMinimap: document.getElementById('diffMinimap'),
    statusAnnouncement: document.getElementById('statusAnnouncement'),
    toastContainer: document.getElementById('toastContainer'),
  };

  let lastDiffResult = null;
  let activeDiffRequestId = 0;
  let activeWorker = null;
  let workerBusy = false;
  let workerDisabled = false;
  let skeletonTimer = null;

  const renderer = RendererMod.createRenderer({
    el,
    state,
    getScrollBehavior,
    onLoadSample: loadSample,
    onExpandFold: (foldId) => {
      state.expandedFolds.add(foldId);
      renderDiff();
    },
    onMergeHunk: mergeHunk,
  });

  const shareController = ShareExport.createShareController({
    el,
    state,
    showToast,
    announce,
  });

  function init() {
    applyTheme(state.theme);
    if (window.innerWidth <= 640) {
      state.viewMode = 'unified';
      syncViewToggleButtons('unified');
    }
    shareController.bind();
    bindEvents();
    registerServiceWorker();

    if (loadFromShareHash()) {
      return;
    }

    updateFileLabels();
    renderDiff();
  }

  function applyTheme(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    state.theme = resolved;
    document.documentElement.setAttribute('data-theme', resolved);
    localStorage.setItem('diffview_theme', resolved);

    if (el.themeIcon) {
      el.themeIcon.innerHTML = THEME_ICONS[resolved];
    }
    if (el.themeToggleBtn) {
      el.themeToggleBtn.setAttribute(
        'aria-label',
        resolved === 'light' ? 'Switch to dark theme' : 'Switch to light theme'
      );
    }
    if (el.themeColorMeta) {
      el.themeColorMeta.setAttribute('content', resolved === 'light' ? '#f5f4f0' : '#141413');
    }
  }

  function getScrollBehavior() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';
  }

  function announce(message) {
    if (!el.statusAnnouncement) return;
    el.statusAnnouncement.textContent = message;
  }

  function bindEvents() {
    el.themeToggleBtn.addEventListener('click', () => {
      applyTheme(state.theme === 'light' ? 'dark' : 'light');
    });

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

    el.btnBrowseA.addEventListener('click', () => el.fileInputA.click());
    el.btnBrowseB.addEventListener('click', () => el.fileInputB.click());

    if (el.btnPasteA) el.btnPasteA.addEventListener('click', () => pasteFromClipboard('A'));
    if (el.btnPasteB) el.btnPasteB.addEventListener('click', () => pasteFromClipboard('B'));
    if (el.btnCopyA) el.btnCopyA.addEventListener('click', () => copySideText('A'));
    if (el.btnCopyB) el.btnCopyB.addEventListener('click', () => copySideText('B'));

    el.fileInputA.addEventListener('change', (e) => handleFileSelect(e, 'A'));
    el.fileInputB.addEventListener('change', (e) => handleFileSelect(e, 'B'));

    setupDropzone(el.dropzoneA, 'A');
    setupDropzone(el.dropzoneB, 'B');

    el.sampleSelect.addEventListener('change', (e) => {
      if (e.target.value) {
        loadSample(e.target.value);
      }
    });

    el.btnSwap.addEventListener('click', swapFiles);
    el.btnClear.addEventListener('click', clearFiles);

    if (el.btnFormatJson) el.btnFormatJson.addEventListener('click', formatBothJson);
    if (el.btnSortLines) el.btnSortLines.addEventListener('click', sortBothLines);

    let inputsVisible = true;
    el.toggleInputsBtn.addEventListener('click', () => {
      inputsVisible = !inputsVisible;
      el.inputsGrid.classList.toggle('is-collapsed', !inputsVisible);
      el.toggleInputsBtn.setAttribute('aria-expanded', String(inputsVisible));
      el.toggleInputsBtn.textContent = inputsVisible ? 'Hide inputs' : 'Show inputs';
    });

    el.btnViewSplit.addEventListener('click', () => setViewMode('split'));
    el.btnViewUnified.addEventListener('click', () => setViewMode('unified'));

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

    el.chkWordDiff.addEventListener('change', (e) => {
      state.wordDiff = e.target.checked;
      renderDiff();
    });

    el.btnPrevChange.addEventListener('click', () => navigateChange(-1));
    el.btnNextChange.addEventListener('click', () => navigateChange(1));

    el.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value.trim().toLowerCase();
      renderer.applySearchHighlight();
    });

    if (el.btnShareLink) {
      el.btnShareLink.addEventListener('click', () => shareController.openDialog(el.btnShareLink));
    }
    window.addEventListener('hashchange', () => {
      loadFromShareHash();
    });
    el.btnCopyPatch.addEventListener('click', () =>
      ShareExport.copyPatchToClipboard(DiffEngine, state, showToast)
    );
    el.btnDownloadPatch.addEventListener('click', () =>
      ShareExport.downloadPatchFile(DiffEngine, state, showToast)
    );
    el.btnDownloadReport.addEventListener('click', () =>
      ShareExport.downloadHtmlReport(state, el.diffContainer, RendererMod.escapeHtml, showToast)
    );

    window.addEventListener('keydown', (e) => {
      if (shareController.isOpen()) return;
      if (['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target.tagName)) {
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
    renderer.renderLoadingSkeleton();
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
      renderer.renderEmptyState(
        'Unable to read file',
        `Could not read ${file.name}. Verify the file is accessible plain text.`,
        false
      );
      showToast(`Error reading ${file.name}`);
    };
    reader.readAsText(file);
  }

  function countLinesFast(text) {
    if (!text) return 0;
    let count = 1;
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) count++;
    }
    return count;
  }

  function updateFileLabels() {
    el.fileNameA.textContent = state.fileAName;
    el.fileNameB.textContent = state.fileBName;

    const linesA = countLinesFast(state.textA);
    const linesB = countLinesFast(state.textB);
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
    if (el.sampleSelect) {
      el.sampleSelect.value = key;
    }
    updateFileLabels();
    renderDiff();
    showToast(`Loaded ${sample.name} sample`);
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
      showToast(`Pasted clipboard into ${side === 'A' ? 'Original' : 'Modified'}`);
    } catch {
      showToast('Clipboard read blocked. Press Ctrl+V inside the box.');
      (side === 'A' ? el.textareaA : el.textareaB).focus();
    }
  }

  function copySideText(side) {
    const text = side === 'A' ? state.textA : state.textB;
    const label = side === 'A' ? 'Original' : 'Modified';
    if (!text) {
      showToast(`${label} input is empty`);
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => showToast(`Copied ${label} text to clipboard`),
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
    if (el.sampleSelect) {
      el.sampleSelect.selectedIndex = 0;
    }
    updateFileLabels();
    renderDiff();
    showToast('Cleared inputs');
  }

  function syncViewToggleButtons(mode) {
    const isSplit = mode === 'split';
    el.btnViewSplit.classList.toggle('active', isSplit);
    el.btnViewSplit.setAttribute('aria-pressed', String(isSplit));
    el.btnViewUnified.classList.toggle('active', !isSplit);
    el.btnViewUnified.setAttribute('aria-pressed', String(!isSplit));
  }

  function setViewMode(mode) {
    state.viewMode = mode;
    syncViewToggleButtons(mode);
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
      showToast('Invalid JSON detected. Unable to format.');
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

  function loadFromShareHash() {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#share=')) return false;

    const decoded = ShareExport.decodeShareHash(hash);
    if (!decoded.ok) {
      updateFileLabels();
      renderDiff();
      showToast(decoded.error || 'Unable to load shared link.');
      announce(decoded.error || 'Unable to load shared link.');
      return true;
    }

    state.fileAName = decoded.data.fileAName;
    state.fileBName = decoded.data.fileBName;
    state.textA = decoded.data.textA;
    state.textB = decoded.data.textB;
    el.textareaA.value = state.textA;
    el.textareaB.value = state.textB;
    updateFileLabels();
    renderDiff();
    showToast('Loaded shared diff from URL');
    return true;
  }

  function shouldUseWorker(textA, textB) {
    if (workerDisabled || typeof Worker === 'undefined') return false;
    if (window.location && window.location.protocol === 'file:') return false;
    const totalChars = textA.length + textB.length;
    if (totalChars >= WORKER_CHAR_THRESHOLD) return true;
    return countLinesFast(textA) + countLinesFast(textB) >= WORKER_LINE_THRESHOLD;
  }

  function terminateActiveWorker() {
    if (activeWorker) {
      activeWorker.terminate();
      activeWorker = null;
    }
    workerBusy = false;
  }

  function getOrCreateWorker() {
    if (activeWorker) return activeWorker;
    activeWorker = new Worker('./src/js/diff-worker.js');
    return activeWorker;
  }

  function runDiffInWorker(requestId, textA, textB, diffOptions) {
    if (workerBusy) {
      terminateActiveWorker();
    }

    clearTimeout(skeletonTimer);
    skeletonTimer = setTimeout(() => {
      if (requestId === activeDiffRequestId) {
        renderer.renderLoadingSkeleton();
      }
    }, 80);

    let worker;
    try {
      worker = getOrCreateWorker();
    } catch {
      clearTimeout(skeletonTimer);
      workerDisabled = true;
      const syncResult = DiffEngine.buildDiffRows(textA, textB, diffOptions);
      applyDiffResult(syncResult);
      return;
    }

    workerBusy = true;

    const cleanupHandlers = () => {
      worker.onmessage = null;
      worker.onerror = null;
    };

    worker.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.id !== activeDiffRequestId) return;
      clearTimeout(skeletonTimer);
      workerBusy = false;
      cleanupHandlers();

      if (msg.ok && msg.result) {
        applyDiffResult(msg.result);
      } else {
        workerDisabled = true;
        terminateActiveWorker();
        const fallback = DiffEngine.buildDiffRows(textA, textB, diffOptions);
        applyDiffResult(fallback);
      }
    };

    worker.onerror = () => {
      if (requestId !== activeDiffRequestId) return;
      clearTimeout(skeletonTimer);
      cleanupHandlers();
      workerDisabled = true;
      terminateActiveWorker();
      const fallback = DiffEngine.buildDiffRows(textA, textB, diffOptions);
      applyDiffResult(fallback);
    };

    worker.postMessage({
      id: requestId,
      textA,
      textB,
      options: diffOptions,
    });
  }

  function applyDiffResult(diffResult) {
    lastDiffResult = diffResult;
    updateStats(diffResult.stats, diffResult.changeCount);

    if (state.textA === state.textB) {
      renderer.renderEmptyState('Files are identical', 'Zero differences detected between the two inputs.', false);
      if (el.searchCount) el.searchCount.textContent = '';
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
      renderer.renderSplitView(rowsToRender);
    } else {
      renderer.renderUnifiedView(rowsToRender);
    }

    renderer.renderMinimap(diffResult.rows);
    renderer.applySearchHighlight();
  }

  function renderDiff() {
    state.currentChangeIndex = -1;
    const requestId = ++activeDiffRequestId;
    clearTimeout(skeletonTimer);

    if (!state.textA && !state.textB) {
      if (workerBusy) terminateActiveWorker();
      lastDiffResult = null;
      renderer.renderEmptyState(
        'No files or text provided',
        'Paste text above, drop two files, or load a sample to inspect differences.',
        true
      );
      updateStats({ added: 0, removed: 0, modified: 0, unchanged: 0 }, 0);
      if (el.searchCount) el.searchCount.textContent = '';
      return;
    }

    const diffOptions = {
      ignoreWhitespace: state.ignoreWhitespace,
      ignoreCase: state.ignoreCase,
      wordDiff: state.wordDiff,
    };

    if (state.textA === state.textB) {
      if (workerBusy) terminateActiveWorker();
      const lines = DiffEngine.splitLines(state.textA);
      applyDiffResult({
        rows: [],
        stats: {
          added: 0,
          removed: 0,
          modified: 0,
          unchanged: lines.length,
          totalLinesA: lines.length,
          totalLinesB: lines.length,
        },
        changeCount: 0,
        linesA: lines,
        linesB: lines,
      });
      return;
    }

    if (shouldUseWorker(state.textA, state.textB)) {
      runDiffInWorker(requestId, state.textA, state.textB, diffOptions);
      return;
    }

    if (workerBusy) {
      terminateActiveWorker();
    }
    const diffResult = DiffEngine.buildDiffRows(state.textA, state.textB, diffOptions);
    applyDiffResult(diffResult);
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

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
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
    showToast(direction === 'AtoB' ? 'Merged change to Modified' : 'Merged change to Original');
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

  function navigateChange(direction) {
    if (!lastDiffResult || lastDiffResult.changeCount === 0) return;
    const total = lastDiffResult.changeCount;

    if (state.currentChangeIndex === -1) {
      state.currentChangeIndex = direction > 0 ? 0 : total - 1;
    } else {
      state.currentChangeIndex = (state.currentChangeIndex + direction + total) % total;
    }

    el.changeCounter.textContent = `${state.currentChangeIndex + 1} of ${total}`;

    const prevFocus = el.diffContainer.querySelectorAll('.current-change-focus');
    prevFocus.forEach((node) => node.classList.remove('current-change-focus'));

    const matchingRows = el.diffContainer.querySelectorAll(
      `[data-change-group="${state.currentChangeIndex}"]`
    );
    if (matchingRows.length > 0) {
      matchingRows.forEach((r) => r.classList.add('current-change-focus'));
      matchingRows[0].scrollIntoView({ behavior: getScrollBehavior(), block: 'center' });
    }
  }

  let toastTimer = null;

  function showToast(message) {
    if (!el.toastContainer) return;
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    el.toastContainer.innerHTML = '';

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    el.toastContainer.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => {
        if (toast.parentNode) toast.remove();
      }, 200);
    }, 2500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
