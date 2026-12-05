'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const SyntaxHighlight = require('../src/js/syntax.js');

describe('SyntaxHighlight', () => {
  it('escapes HTML special characters safely', () => {
    const raw = `<script>alert("xss" & 'test')</script>`;
    const escaped = SyntaxHighlight.escapeHtml(raw);
    assert.equal(
      escaped,
      '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;test&#39;)&lt;/script&gt;'
    );
  });

  it('detects languages from filename and content', () => {
    assert.equal(SyntaxHighlight.detectLanguage('app.ts', ''), 'js');
    assert.equal(SyntaxHighlight.detectLanguage('package.json', ''), 'json');
    assert.equal(SyntaxHighlight.detectLanguage('script.py', ''), 'python');
    assert.equal(SyntaxHighlight.detectLanguage('index.html', ''), 'html');
    assert.equal(SyntaxHighlight.detectLanguage('styles.css', ''), 'css');
    assert.equal(SyntaxHighlight.detectLanguage('README.md', ''), 'markdown');
    assert.equal(SyntaxHighlight.detectLanguage('notes.txt', '{"a": 1}'), 'json');
    assert.equal(SyntaxHighlight.detectLanguage('notes.txt', 'def main():\n  pass'), 'python');
    assert.equal(SyntaxHighlight.detectLanguage('notes.txt', 'const x = () => 1;'), 'js');
    assert.equal(SyntaxHighlight.detectLanguage('notes.txt', 'plain words only'), 'plain');
  });

  it('highlights tokens while escaping embedded HTML payloads', () => {
    const line = `const x = "<img src=x onerror=alert(1)>"; // comment <script>`;
    const html = SyntaxHighlight.highlightLine(line, 'js');
    assert.ok(!html.includes('<img'));
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(html.includes('tok-keyword'));
    assert.ok(html.includes('tok-string'));
    assert.ok(html.includes('tok-comment'));
  });
});
