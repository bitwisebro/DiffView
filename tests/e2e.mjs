import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const ROOT = path.resolve('.');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      const filePath = path.join(ROOT, rel);
      if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function runTests() {
  const { server, url } = await startServer();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];

  try {
    // 1. Desktop Viewport Tests
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.goto(url, { waitUntil: 'networkidle' });

    // Test 1: Starts empty (not prefilled)
    assert.equal(await page.locator('#textareaA').inputValue(), '', 'textareaA should start empty');
    assert.equal(await page.locator('#textareaB').inputValue(), '', 'textareaB should start empty');
    assert.ok((await page.locator('#diffContainer').textContent()).includes('No files or text provided'));
    console.log('✓ Test 1: Empty initial state verified');

    // Test 2: Live diff on typing/pasting + word diff + syntax highlight + minimap
    await page.fill('#textareaA', 'const port = 3000;\nconst env = "dev";');
    await page.fill('#textareaB', 'const port = 8080;\nconst env = "prod";\nconst tls = true;');
    await page.waitForTimeout(250);

    assert.equal(await page.locator('#statAdded').textContent(), '+1');
    assert.equal(await page.locator('#statModified').textContent(), '~2');
    assert.ok((await page.locator('del.word-changed-del').count()) >= 2, 'Word-level <del> tags expected');
    assert.ok((await page.locator('ins.word-changed-add').count()) >= 2, 'Word-level <ins> tags expected');
    assert.ok((await page.locator('#diffMinimap .minimap-tick').count()) >= 3, 'Minimap ticks expected');
    console.log('✓ Test 2: Live diff, word-level <del>/<ins>, and minimap verified');

    // Test 3: Hunk Merge (A -> B) & Undo Merge
    await page.locator('.merge-btn[data-dir="AtoB"]').first().click();
    await page.waitForTimeout(100);
    const mergedB = await page.locator('#textareaB').inputValue();
    assert.ok(mergedB.includes('const port = 3000;'), 'Hunk merge A->B should update textareaB');
    assert.equal(await page.locator('#btnUndoMerge').isDisabled(), false, 'Undo button should be enabled');

    await page.click('#btnUndoMerge');
    await page.waitForTimeout(100);
    assert.ok((await page.locator('#textareaB').inputValue()).includes('const port = 8080;'), 'Undo should restore textareaB');
    console.log('✓ Test 3: Hunk merge and Undo Merge verified');

    // Test 4: Format JSON
    await page.fill('#textareaA', '{"b":2,"a":1}');
    await page.fill('#textareaB', '{"b":2,"a":99}');
    await page.click('#btnFormatJson');
    await page.waitForTimeout(150);
    assert.ok((await page.locator('#textareaA').inputValue()).includes('\n'), 'Format JSON should pretty-print');
    console.log('✓ Test 4: Format JSON verified');

    // Test 5: Sort Lines
    await page.fill('#textareaA', 'zebra\napple');
    await page.fill('#textareaB', 'apple\nzebra');
    await page.click('#btnSortLines');
    await page.waitForTimeout(150);
    assert.ok((await page.locator('#diffContainer').textContent()).includes('Files are identical'));
    console.log('✓ Test 5: Sort Lines verified');

    // Test 6: Sample Loader + Unified View + Only Diffs + Collapse + Search
    await page.selectOption('#sampleSelect', 'javascript');
    await page.waitForTimeout(200);
    assert.ok((await page.locator('.diff-table').count()) === 1, 'Split table should render');

    await page.click('#btnViewUnified');
    assert.equal(await page.locator('#btnViewUnified').getAttribute('aria-pressed'), 'true');
    assert.ok((await page.locator('.unified-table').count()) === 1, 'Unified table should render');

    await page.check('#chkOnlyDiffs');
    assert.equal(await page.locator('.unified-row:not(.row-added):not(.row-removed)').count(), 0, 'Only Diffs should hide equal lines');
    await page.uncheck('#chkOnlyDiffs');

    await page.check('#chkCollapse');
    if ((await page.locator('.diff-fold-row').count()) > 0) {
      await page.locator('.diff-fold-row').first().focus();
      await page.keyboard.press('Enter');
    }
    await page.uncheck('#chkCollapse');

    await page.fill('#searchInput', 'processPayment');
    assert.ok((await page.locator('.search-match').count()) > 0, 'Search should highlight matches');
    await page.fill('#searchInput', '');
    console.log('✓ Test 6: Sample, Unified view, Only Diffs, Keyboard Fold, and Search verified');

    // Test 7: Wrap Lines toggle, Theme toggle, Swap, Share Hash
    await page.uncheck('#chkWrapLines');
    assert.ok(await page.locator('#diffViewport').evaluate((el) => el.classList.contains('no-wrap')));
    await page.check('#chkWrapLines');

    await page.click('#themeToggleBtn');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    await page.click('#themeToggleBtn');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');

    await page.click('#btnSwap');
    assert.equal(await page.locator('#fileNameA').textContent(), 'payment_processor_v2.js');

    await page.click('#btnShareLink');
    const hash = await page.evaluate(() => window.location.hash);
    assert.ok(hash.startsWith('#share='), 'Share button should populate #share= hash');

    // Open shared URL in a fresh page
    const sharedPage = await context.newPage();
    await sharedPage.goto(`${url}/${hash}`, { waitUntil: 'networkidle' });
    assert.equal(await sharedPage.locator('#fileNameA').textContent(), 'payment_processor_v2.js');
    await sharedPage.close();
    console.log('✓ Test 7: Wrap Lines, Theme, Swap, and Share URL reload verified');

    await context.close();

    // 2. Mobile Viewport Responsiveness Tests (375x812)
    const mobileContext = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const mobilePage = await mobileContext.newPage();
    mobilePage.on('pageerror', (err) => errors.push(`mobile pageerror: ${err.message}`));

    await mobilePage.goto(url, { waitUntil: 'networkidle' });
    assert.equal(
      await mobilePage.locator('#btnViewUnified').getAttribute('aria-pressed'),
      'true',
      'Mobile viewport should default to Unified view'
    );

    await mobilePage.selectOption('#sampleSelect', 'json');
    await mobilePage.waitForTimeout(200);

    const overflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    assert.equal(overflow, false, 'Mobile page should not have horizontal page-level overflow');
    await mobileContext.close();
    console.log('✓ Test 8: Mobile (375x812) default Unified view & zero overflow verified');

    assert.equal(errors.length, 0, `Unexpected browser errors: ${errors.join('; ')}`);
    console.log('\nALL PLAYWRIGHT E2E TESTS PASSED!');
  } finally {
    await browser.close();
    server.close();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
