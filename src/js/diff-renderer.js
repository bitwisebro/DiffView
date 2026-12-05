/**
 * DiffView Rendering, Minimap & Search Highlighting Module
 */
(function (root) {
  'use strict';

  root.DiffView = root.DiffView || {};

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    if (root.SyntaxHighlight && root.SyntaxHighlight.escapeHtml) {
      return root.SyntaxHighlight.escapeHtml(String(str));
    }
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function createRenderer(ctx) {
    const { el, state, getScrollBehavior, onLoadSample, onExpandFold, onMergeHunk } = ctx;

    let minimapRows = [];
    let minimapCursorIndex = 0;

    function getActiveLanguage() {
      if (state.lang && state.lang !== 'auto') return state.lang;
      if (root.SyntaxHighlight) {
        return root.SyntaxHighlight.detectLanguage(
          state.fileAName || state.fileBName,
          state.textA || state.textB
        );
      }
      return 'plain';
    }

    function highlightSyntax(text, lang) {
      if (root.SyntaxHighlight && lang && lang !== 'plain') {
        return root.SyntaxHighlight.highlightLine(text, lang);
      }
      return escapeHtml(text);
    }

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

    function clearMinimap() {
      minimapRows = [];
      minimapCursorIndex = 0;
      if (!el.diffMinimap) return;
      el.diffMinimap.innerHTML = '';
      el.diffMinimap.classList.remove('has-cursor');
      el.diffMinimap.setAttribute('tabindex', '-1');
      el.diffMinimap.setAttribute('aria-hidden', 'true');
      el.diffMinimap.setAttribute('aria-valuemax', '1');
      el.diffMinimap.setAttribute('aria-valuenow', '1');
      el.diffMinimap.removeAttribute('aria-valuetext');
    }

    function renderLoadingSkeleton() {
      clearMinimap();
      el.diffContainer.innerHTML = `
        <div class="skeleton-diff" aria-label="Calculating diff">
          <div class="skeleton-line w-60"></div>
          <div class="skeleton-line w-85"></div>
          <div class="skeleton-line w-45"></div>
          <div class="skeleton-line w-75"></div>
        </div>
      `;
    }

    function renderEmptyState(title, subtitle, showSampleActions) {
      clearMinimap();
      const sampleActionsHtml = showSampleActions
        ? `<div class="empty-state-actions">
             <button type="button" class="btn btn-sm" data-empty-sample="javascript">Try JavaScript sample</button>
             <button type="button" class="btn btn-sm" data-empty-sample="json">Try JSON sample</button>
           </div>`
        : '';

      el.diffContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">${escapeHtml(title)}</div>
          <div class="empty-state-subtitle">${escapeHtml(subtitle)}</div>
          ${sampleActionsHtml}
        </div>
      `;

      if (showSampleActions && onLoadSample) {
        el.diffContainer.querySelectorAll('[data-empty-sample]').forEach((btn) => {
          btn.addEventListener('click', () => {
            onLoadSample(btn.getAttribute('data-empty-sample'));
          });
        });
      }
    }

    function renderMinimap(rows) {
      if (!el.diffMinimap) return;
      if (!rows || rows.length === 0) {
        clearMinimap();
        return;
      }

      minimapRows = rows;
      minimapCursorIndex = 0;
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
      ticks.push('<div class="minimap-cursor" id="minimapCursor" style="top:0%"></div>');
      el.diffMinimap.innerHTML = ticks.join('');
      el.diffMinimap.setAttribute('tabindex', '0');
      el.diffMinimap.setAttribute('aria-hidden', 'false');
      el.diffMinimap.setAttribute('aria-valuemin', '1');
      el.diffMinimap.setAttribute('aria-valuemax', String(total));
      updateMinimapCursor(0, false);
    }

    function updateMinimapCursor(rowIdx, scrollIntoView) {
      if (!el.diffMinimap || minimapRows.length === 0) return;
      const clamped = Math.max(0, Math.min(minimapRows.length - 1, rowIdx));
      minimapCursorIndex = clamped;

      const cursorEl = el.diffMinimap.querySelector('#minimapCursor');
      if (cursorEl) {
        const topPct = ((clamped / minimapRows.length) * 100).toFixed(2);
        cursorEl.style.top = `${topPct}%`;
      }

      const row = minimapRows[clamped];
      const label = row ? row.type : 'equal';
      el.diffMinimap.setAttribute('aria-valuenow', String(clamped + 1));
      el.diffMinimap.setAttribute(
        'aria-valuetext',
        `Row ${clamped + 1} of ${minimapRows.length} (${label})`
      );

      if (scrollIntoView) {
        el.diffMinimap.classList.add('has-cursor');
        const tbody = el.diffContainer.querySelector('tbody');
        if (!tbody) return;
        const domRows = tbody.querySelectorAll('tr');
        const targetIndex = Math.min(
          domRows.length - 1,
          Math.floor((clamped / minimapRows.length) * domRows.length)
        );
        if (domRows[targetIndex]) {
          domRows[targetIndex].scrollIntoView({ behavior: getScrollBehavior(), block: 'center' });
        }
      }
    }

    function bindMinimapEvents() {
      if (!el.diffMinimap) return;
      el.diffMinimap.addEventListener('click', (e) => {
        if (minimapRows.length === 0) return;
        const rect = el.diffMinimap.getBoundingClientRect();
        const ratio = rect.height > 0 ? Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)) : 0;
        const idx = Math.min(minimapRows.length - 1, Math.floor(ratio * minimapRows.length));
        updateMinimapCursor(idx, true);
      });

      el.diffMinimap.addEventListener('keydown', (e) => {
        if (minimapRows.length === 0) return;
        const total = minimapRows.length;
        const smallStep = Math.max(1, Math.ceil(total * 0.05));
        const pageStep = Math.max(1, Math.ceil(total * 0.15));
        let nextIdx = null;

        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
          nextIdx = minimapCursorIndex + smallStep;
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          nextIdx = minimapCursorIndex - smallStep;
        } else if (e.key === 'PageDown') {
          nextIdx = minimapCursorIndex + pageStep;
        } else if (e.key === 'PageUp') {
          nextIdx = minimapCursorIndex - pageStep;
        } else if (e.key === 'Home') {
          nextIdx = 0;
        } else if (e.key === 'End') {
          nextIdx = total - 1;
        } else if (e.key === 'Enter' || e.key === ' ') {
          nextIdx = minimapCursorIndex;
        }

        if (nextIdx !== null) {
          e.preventDefault();
          updateMinimapCursor(nextIdx, true);
        }
      });
    }

    function renderFoldRowHtml(item, colSpan) {
      return `
        <tr class="diff-fold-row" data-fold-id="${item.foldId}" tabindex="0" role="button" aria-label="Expand ${item.count} unchanged lines, lines ${item.startIndex + 1} to ${item.endIndex}">
          <td colspan="${colSpan}" class="diff-fold-cell">
            Expand ${item.count} unchanged lines (lines ${item.startIndex + 1} to ${item.endIndex})
          </td>
        </tr>
      `;
    }

    function bindFoldClicks() {
      const foldRows = el.diffContainer.querySelectorAll('.diff-fold-row');
      foldRows.forEach((row) => {
        const expand = () => {
          const foldId = row.getAttribute('data-fold-id');
          if (foldId && onExpandFold) {
            onExpandFold(foldId);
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

    function bindMergeButtons() {
      el.diffContainer.querySelectorAll('.merge-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const gid = parseInt(btn.getAttribute('data-group'), 10);
          const dir = btn.getAttribute('data-dir');
          if (!Number.isNaN(gid) && dir && onMergeHunk) {
            onMergeHunk(gid, dir);
          }
        });
      });
    }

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
          html += renderFoldRowHtml(item, 6);
          continue;
        }

        const r = item.row;
        const changeAttr = r.changeGroupId !== null ? ` data-change-group="${r.changeGroupId}"` : '';
        let rowClass = 'diff-row';
        if (r.type === 'added') rowClass += ' row-added';
        else if (r.type === 'removed') rowClass += ' row-removed';
        else if (r.type === 'modified') rowClass += ' row-modified';

        const leftGutter = r.oldLineNum !== null ? r.oldLineNum : '';
        const leftSign = r.type === 'removed' || r.type === 'modified' ? '-' : '';
        let leftCode = '';
        if (r.type === 'equal' || r.type === 'removed') {
          leftCode = highlightSyntax(r.oldText, lang);
        } else if (r.type === 'modified') {
          leftCode = r.leftSegments
            ? renderSegments(r.leftSegments, 'word-changed-del')
            : highlightSyntax(r.oldText, lang);
        }

        const rightGutter = r.newLineNum !== null ? r.newLineNum : '';
        const rightSign = r.type === 'added' || r.type === 'modified' ? '+' : '';
        let rightCode = '';
        if (r.type === 'equal' || r.type === 'added') {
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
            `<button class="merge-btn" type="button" data-group="${r.changeGroupId}" data-dir="AtoB" title="Apply Original change to Modified" aria-label="Apply change block ${r.changeGroupId + 1} from Original to Modified">&rarr;</button>` +
            `<button class="merge-btn" type="button" data-group="${r.changeGroupId}" data-dir="BtoA" title="Apply Modified change to Original" aria-label="Apply change block ${r.changeGroupId + 1} from Modified to Original">&larr;</button>` +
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
          html += renderFoldRowHtml(item, 4);
          continue;
        }

        const r = item.row;
        const changeAttr = r.changeGroupId !== null ? ` data-change-group="${r.changeGroupId}"` : '';

        if (r.type === 'equal') {
          html += `
            <tr class="unified-row"${changeAttr}>
              <td class="diff-gutter">${r.oldLineNum}</td>
              <td class="diff-gutter">${r.newLineNum}</td>
              <td class="diff-sign" aria-hidden="true">&nbsp;</td>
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

    function highlightTextInNode(node, query, counter) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent;
        const lower = text.toLowerCase();
        const index = lower.indexOf(query);
        if (index !== -1) {
          const matchText = text.substring(index, index + query.length);
          const span = document.createElement('span');
          span.className = 'search-match';
          span.textContent = matchText;
          counter.count++;

          const after = node.splitText(index);
          after.textContent = after.textContent.substring(query.length);
          node.parentNode.insertBefore(span, after);
          highlightTextInNode(after, query, counter);
        }
      } else if (
        node.nodeType === Node.ELEMENT_NODE &&
        !node.classList.contains('search-match') &&
        !node.classList.contains('sr-only') &&
        !node.classList.contains('merge-actions')
      ) {
        for (let i = 0; i < node.childNodes.length; i++) {
          highlightTextInNode(node.childNodes[i], query, counter);
        }
      }
    }

    function applySearchHighlight() {
      const query = state.searchQuery;
      const codeCells = el.diffContainer.querySelectorAll('.diff-code');

      // Remove existing highlights before re-highlighting
      codeCells.forEach((cell) => {
        const matches = cell.querySelectorAll('.search-match');
        matches.forEach((m) => {
          const parent = m.parentNode;
          parent.replaceChild(document.createTextNode(m.textContent), m);
          parent.normalize();
        });
      });

      if (!query) {
        if (el.searchCount) el.searchCount.textContent = '';
        return;
      }

      const counter = { count: 0 };
      codeCells.forEach((cell) => {
        highlightTextInNode(cell, query, counter);
      });

      if (el.searchCount) {
        el.searchCount.textContent = counter.count === 1 ? '1 match' : `${counter.count} matches`;
      }
    }

    bindMinimapEvents();

    return {
      renderEmptyState,
      renderLoadingSkeleton,
      renderSplitView,
      renderUnifiedView,
      renderMinimap,
      applySearchHighlight,
    };
  }

  root.DiffView.Renderer = {
    escapeHtml,
    createRenderer,
  };
}(typeof self !== 'undefined' ? self : this));
