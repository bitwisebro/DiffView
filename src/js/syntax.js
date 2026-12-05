/**
 * DiffView Lightweight Zero-Dependency Syntax Highlighter
 * Supports: js, json, python, html, css, markdown, plain (with auto-detection).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SyntaxHighlight = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function detectLanguage(fileName, sampleText) {
    const name = (fileName || '').toLowerCase();
    if (name.endsWith('.json')) return 'json';
    if (/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(name)) return 'js';
    if (/\.py$/.test(name)) return 'python';
    if (/\.(html|htm|xml|svg)$/.test(name)) return 'html';
    if (/\.(css|scss|less)$/.test(name)) return 'css';
    if (/\.(md|markdown)$/.test(name)) return 'markdown';

    const text = (sampleText || '').trim();
    if (!text) return 'plain';
    if ((text.startsWith('{') || text.startsWith('[')) && /"\s*:/.test(text)) return 'json';
    if (/^\s*</.test(text) && /<\/[a-zA-Z0-9-]+>/.test(text)) return 'html';
    if (/\b(def |import |from |elif |None|True|False)\b/.test(text)) return 'python';
    if (/\b(function |const |let |var |async |await |=>|console\.)\b/.test(text)) return 'js';
    if (/^#{1,6}\s/m.test(text)) return 'markdown';
    return 'plain';
  }

  const RULES = {
    js: [
      { cls: 'tok-comment', re: /\/\/.*$|\/\*[\s\S]*?\*\// },
      { cls: 'tok-string', re: /`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/ },
      { cls: 'tok-keyword', re: /\b(?:async|await|break|case|catch|class|const|continue|default|delete|do|else|export|extends|false|finally|for|from|function|if|import|in|instanceof|let|new|null|of|return|static|super|switch|this|throw|true|try|typeof|undefined|var|void|while|yield)\b/ },
      { cls: 'tok-number', re: /\b\d+(?:\.\d+)?\b/ },
    ],
    json: [
      { cls: 'tok-key', re: /"(?:\\.|[^"\\])*"(?=\s*:)/ },
      { cls: 'tok-string', re: /"(?:\\.|[^"\\])*"/ },
      { cls: 'tok-keyword', re: /\b(?:true|false|null)\b/ },
      { cls: 'tok-number', re: /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/ },
    ],
    python: [
      { cls: 'tok-comment', re: /#.*$/ },
      { cls: 'tok-string', re: /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/ },
      { cls: 'tok-keyword', re: /\b(?:and|as|assert|async|await|break|class|continue|def|del|elif|else|except|False|finally|for|from|global|if|import|in|is|lambda|None|nonlocal|not|or|pass|raise|return|True|try|while|with|yield)\b/ },
      { cls: 'tok-number', re: /\b\d+(?:\.\d+)?\b/ },
    ],
    html: [
      { cls: 'tok-comment', re: /<!--[\s\S]*?-->/ },
      { cls: 'tok-string', re: /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/ },
      { cls: 'tok-keyword', re: /<\/?[a-zA-Z][a-zA-Z0-9-]*/ },
    ],
    css: [
      { cls: 'tok-comment', re: /\/\*[\s\S]*?\*\// },
      { cls: 'tok-string', re: /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/ },
      { cls: 'tok-key', re: /[a-z-]+(?=\s*:)/ },
      { cls: 'tok-number', re: /#[0-9a-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|s|ms)?\b/ },
    ],
    markdown: [
      { cls: 'tok-keyword', re: /^#{1,6}\s.*$/ },
      { cls: 'tok-string', re: /`[^`]+`/ },
      { cls: 'tok-key', re: /\*\*[^*]+\*\*|__[^_]+__/ },
    ],
  };

  function highlightLine(line, lang) {
    if (!line) return '';
    if (!lang || lang === 'plain' || !RULES[lang]) {
      return escapeHtml(line);
    }

    const rules = RULES[lang];
    const combined = new RegExp(
      rules.map((r, idx) => `(?<g${idx}>${r.re.source})`).join('|'),
      'g'
    );

    let out = '';
    let lastIndex = 0;
    let match;

    while ((match = combined.exec(line)) !== null) {
      if (match.index > lastIndex) {
        out += escapeHtml(line.slice(lastIndex, match.index));
      }
      const groups = match.groups || {};
      let cls = '';
      for (let i = 0; i < rules.length; i++) {
        if (groups[`g${i}`] !== undefined) {
          cls = rules[i].cls;
          break;
        }
      }
      out += cls
        ? `<span class="${cls}">${escapeHtml(match[0])}</span>`
        : escapeHtml(match[0]);
      lastIndex = combined.lastIndex;
      if (match[0].length === 0) {
        combined.lastIndex++;
      }
    }

    if (lastIndex < line.length) {
      out += escapeHtml(line.slice(lastIndex));
    }
    return out;
  }

  return {
    detectLanguage,
    highlightLine,
    escapeHtml,
  };
}));
