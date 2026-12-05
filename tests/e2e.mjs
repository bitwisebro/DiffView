import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const ROOT = path.resolve('.');
const SCRATCH_DIR = process.env.DIFFVIEW_SCREENSHOT_DIR || '';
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

function attachErrorListeners(page, errors) {
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(`HTTP ${res.status()}: ${res.url()}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
}

async function readDownloadText(download) {
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function runTests() {
  const { server, url } = await startServer();
  const launchOpts = { headless: true };
  if (process.env.DIFFVIEW_CHROME_CHANNEL) {
    launchOpts.channel = process.env.DIFFVIEW_CHROME_CHANNEL;
  }
  const browser = await chromium.launch(launchOpts);
  const errors = [];

  try {
    // 1. Desktop Viewport Tests (1440x900)
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    attachErrorListeners(page, errors);

    await page.goto(url, { waitUntil: 'networkidle' });

    // Test 1: Default warm neutral light theme + empty initial state
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light', 'Default theme should be light');
    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.notEqual(bodyBg, 'rgb(255, 255, 255)', 'Page background should not be pure white');
    assert.equal(await page.locator('#textareaA').inputValue(), '', 'textareaA should start empty');
    assert.equal(await page.locator('#textareaB').inputValue(), '', 'textareaB should start empty');
    assert.ok((await page.locator('#diffContainer').textContent()).includes('No files or text provided'));
    console.log('PASS Test 1: Default warm neutral theme and empty initial state verified');

    // Test 2: Live diff on typing/pasting + word diff + syntax highlight + minimap + XSS safety
    await page.fill('#textareaA', 'const port = 3000;\nconst env = "dev";\nconst tag = "<img src=x onerror=window.__xss=1>";');
    await page.fill('#textareaB', 'const port = 8080;\nconst env = "prod";\nconst tag = "<script>window.__xss=2</script>";\nconst tls = true;');
    await page.waitForTimeout(250);

    assert.equal(await page.locator('#statAdded').textContent(), '+1');
    assert.equal(await page.locator('#statModified').textContent(), '~3');
    assert.ok((await page.locator('del.word-changed-del').count()) >= 2, 'Word-level <del> tags expected');
    assert.ok((await page.locator('ins.word-changed-add').count()) >= 2, 'Word-level <ins> tags expected');
    assert.ok((await page.locator('#diffMinimap .minimap-tick').count()) >= 4, 'Minimap ticks expected');
    assert.equal(await page.evaluate(() => window.__xss || null), null, 'HTML payloads in diff must not execute');
    console.log('PASS Test 2: Live diff, word-level <del>/<ins>, minimap, and XSS escaping verified');

    // Test 3: Hunk Merge (A -> B and B -> A) & Undo Merge
    await page.locator('.merge-btn[data-dir="AtoB"]').first().click();
    await page.waitForTimeout(100);
    assert.ok((await page.locator('#textareaB').inputValue()).includes('const port = 3000;'), 'Hunk merge A->B should update textareaB');
    assert.equal(await page.locator('#btnUndoMerge').isDisabled(), false, 'Undo button should be enabled');

    await page.click('#btnUndoMerge');
    await page.waitForTimeout(100);
    assert.ok((await page.locator('#textareaB').inputValue()).includes('const port = 8080;'), 'Undo should restore textareaB');

    await page.locator('.merge-btn[data-dir="BtoA"]').first().click();
    await page.waitForTimeout(100);
    assert.ok((await page.locator('#textareaA').inputValue()).includes('const port = 8080;'), 'Hunk merge B->A should update textareaA');
    await page.click('#btnUndoMerge');
    console.log('PASS Test 3: Bidirectional hunk merge and Undo Merge verified');

    // Test 4: Format JSON (valid + invalid JSON error handling) & Sort Lines
    await page.fill('#textareaA', '{"b":2,"a":1}');
    await page.fill('#textareaB', '{"b":2,"a":99}');
    await page.click('#btnFormatJson');
    await page.waitForTimeout(150);
    assert.ok((await page.locator('#textareaA').inputValue()).includes('\n'), 'Format JSON should pretty-print');

    await page.fill('#textareaA', '{invalid json');
    await page.click('#btnFormatJson');
    await page.waitForTimeout(100);
    assert.ok((await page.locator('#toastContainer').textContent()).includes('Invalid JSON'));

    await page.fill('#textareaA', 'zebra\napple');
    await page.fill('#textareaB', 'apple\nzebra');
    await page.click('#btnSortLines');
    await page.waitForTimeout(150);
    assert.ok((await page.locator('#diffContainer').textContent()).includes('Files are identical'));
    console.log('PASS Test 4: Format JSON, invalid JSON handling, and Sort Lines verified');

    // Test 5: Sample Loader + Unified/Split View + Change Navigation + Keyboard Shortcuts + Minimap Keyboard
    await page.selectOption('#sampleSelect', 'javascript');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.diff-table').count(), 1, 'Split table should render');

    if (SCRATCH_DIR) {
      await page.screenshot({ path: path.join(SCRATCH_DIR, 'desktop-1440-split.png'), fullPage: true });
    }

    // Next / Prev buttons
    await page.click('#btnNextChange');
    assert.ok((await page.locator('#changeCounter').textContent()).startsWith('1 of '));
    await page.click('#btnPrevChange');
    const totalBlocks = await page.locator('#changeCounter').textContent();
    assert.ok(!totalBlocks.startsWith('0 '), 'Prev from 1 should wrap to last change block');

    // Keyboard shortcuts (j, k, Alt+V, Alt+S, Esc)
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('j');
    assert.ok((await page.locator('#changeCounter').textContent()).startsWith('1 of '));
    await page.keyboard.press('k');
    assert.ok((await page.locator('#changeCounter').textContent()).length > 0);

    await page.keyboard.press('Alt+v');
    assert.equal(await page.locator('#btnViewUnified').getAttribute('aria-pressed'), 'true', 'Alt+V should switch to Unified');
    assert.equal(await page.locator('.unified-table').count(), 1);

    await page.keyboard.press('Alt+v');
    assert.equal(await page.locator('#btnViewSplit').getAttribute('aria-pressed'), 'true', 'Alt+V should switch back to Split');

    await page.keyboard.press('Alt+s');
    assert.equal(await page.locator('#fileNameA').textContent(), 'payment_processor_v2.js', 'Alt+S should swap inputs');
    await page.keyboard.press('Alt+s');

    // Keyboard-accessible minimap
    await page.locator('#diffMinimap').focus();
    const initialMinimapVal = await page.locator('#diffMinimap').getAttribute('aria-valuenow');
    await page.keyboard.press('ArrowDown');
    const nextMinimapVal = await page.locator('#diffMinimap').getAttribute('aria-valuenow');
    assert.notEqual(nextMinimapVal, initialMinimapVal, 'Minimap ArrowDown should advance aria-valuenow');
    await page.keyboard.press('Home');
    assert.equal(await page.locator('#diffMinimap').getAttribute('aria-valuenow'), '1');

    // Search (incremental refine + Esc blur) & Only Diffs + Collapse + Fold keyboard
    await page.fill('#searchInput', 'process');
    await page.fill('#searchInput', 'processPayment');
    assert.ok((await page.locator('.search-match').count()) > 0, 'Refined search should highlight matches');
    assert.ok((await page.locator('#searchCount').textContent()).includes('match'));
    await page.keyboard.press('Escape');
    const searchBlurred = await page.evaluate(() => document.activeElement?.id !== 'searchInput');
    assert.equal(searchBlurred, true, 'Escape should blur search input');
    await page.fill('#searchInput', '');

    await page.click('#btnViewUnified');
    await page.check('#chkOnlyDiffs');
    assert.equal(await page.locator('.unified-row:not(.row-added):not(.row-removed)').count(), 0);
    await page.uncheck('#chkOnlyDiffs');

    await page.check('#chkCollapse');
    if ((await page.locator('.diff-fold-row').count()) > 0) {
      await page.locator('.diff-fold-row').first().focus();
      await page.keyboard.press('Enter');
    }
    await page.uncheck('#chkCollapse');
    console.log('PASS Test 5: Navigation, keyboard shortcuts, minimap keyboard scrubbing, and filters verified');

    // Test 6: Export .patch and HTML report
    const patchDownloadPromise = page.waitForEvent('download');
    await page.click('#btnDownloadPatch');
    const patchDownload = await patchDownloadPromise;
    assert.ok(patchDownload.suggestedFilename().endsWith('_diff.patch'));
    const patchText = await readDownloadText(patchDownload);
    assert.ok(patchText.includes('--- a/') && patchText.includes('+++ b/') && patchText.includes('@@ '));

    const htmlDownloadPromise = page.waitForEvent('download');
    await page.click('#btnDownloadReport');
    const htmlDownload = await htmlDownloadPromise;
    assert.equal(htmlDownload.suggestedFilename(), 'diff_report.html');
    const reportHtml = await readDownloadText(htmlDownload);
    assert.ok(reportHtml.includes("script-src 'none'"), 'Exported HTML report should include restrictive CSP');
    console.log('PASS Test 6: .patch and standalone HTML exports verified');

    // Test 7: Share-link warning dialog, copy confirmation, fresh browser context, reload, and invalid hashes
    await page.click('#btnShareLink');
    assert.equal(await page.locator('#shareDialogBackdrop').isVisible(), true, 'Share warning dialog must appear before copying');
    const warningText = await page.locator('#shareDialogWarning').textContent();
    assert.ok(warningText.includes("Don't share sensitive or confidential content"), 'Explicit privacy warning must be shown');

    // URL hash should NOT be updated yet before user confirms
    assert.equal(await page.evaluate(() => window.location.hash), '', 'Hash must not update before confirming');

    await page.click('#btnConfirmShareCopy');
    assert.equal(await page.locator('#shareDialogBackdrop').isHidden(), true);
    const hash = await page.evaluate(() => window.location.hash);
    assert.ok(hash.startsWith('#share='), 'Confirming share should populate #share= hash');

    // Open in a completely fresh browser context
    const freshContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const sharedPage = await freshContext.newPage();
    attachErrorListeners(sharedPage, errors);
    await sharedPage.goto(`${url}/${hash}`, { waitUntil: 'networkidle' });
    assert.equal(await sharedPage.locator('#fileNameA').textContent(), 'payment_processor_v1.js');
    assert.equal(await sharedPage.locator('#fileNameB').textContent(), 'payment_processor_v2.js');

    // Refresh shared link
    await sharedPage.reload({ waitUntil: 'networkidle' });
    assert.equal(await sharedPage.locator('#fileNameA').textContent(), 'payment_processor_v1.js');

    // Malformed / invalid-schema share hashes fail safely without throwing
    await sharedPage.goto(`${url}/#share=not-valid-base64!!!`, { waitUntil: 'networkidle' });
    assert.ok((await sharedPage.locator('#toastContainer').textContent()).includes('invalid characters'));
    const badSchemaHash = `#share=${Buffer.from(JSON.stringify({ a: { evil: true }, b: 123 })).toString('base64url')}`;
    await sharedPage.goto(`${url}/${badSchemaHash}`, { waitUntil: 'networkidle' });
    assert.ok((await sharedPage.locator('#toastContainer').textContent()).includes('invalid'));
    await freshContext.close();
    console.log('PASS Test 7: Share warning dialog, fresh context reload, and malformed hash validation verified');

    // Test 8: Theme toggle, Wrap lines, Clear/Empty state, Desktop 1440px & Tablet 768px resizing
    await page.uncheck('#chkWrapLines');
    assert.ok(await page.locator('#diffViewport').evaluate((el) => el.classList.contains('no-wrap')));
    await page.check('#chkWrapLines');

    await page.click('#themeToggleBtn');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    if (SCRATCH_DIR) {
      await page.screenshot({ path: path.join(SCRATCH_DIR, 'desktop-1440-dark.png'), fullPage: true });
    }
    await page.click('#themeToggleBtn');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');

    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    assert.equal(desktopOverflow, false, 'Desktop 1440px should not overflow horizontally');

    // Resize to Tablet 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(100);
    if (SCRATCH_DIR) {
      await page.screenshot({ path: path.join(SCRATCH_DIR, 'tablet-768.png'), fullPage: true });
    }
    const tabletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    assert.equal(tabletOverflow, false, 'Tablet 768px should not overflow horizontally');

    // Clear back to empty state
    await page.click('#btnClear');
    assert.ok((await page.locator('#diffContainer').textContent()).includes('No files or text provided'));
    console.log('PASS Test 8: Theme toggle, Desktop 1440px & Tablet 768px overflow, and Clear verified');

    // Test 9: Large input (Web Worker path) + rapid successive comparisons + mode switch
    await page.setViewportSize({ width: 1440, height: 900 });
    const bigA = Array.from({ length: 1800 }, (_, i) => `const item_${i} = ${i};`).join('\n');
    const bigB1 = bigA.replace('const item_900 = 900;', 'const item_900 = 111;');
    const bigB2 = bigA.replace('const item_900 = 900;', 'const item_900 = 222;').replace('const item_1200 = 1200;', 'const item_1200 = 333;');

    await page.fill('#textareaA', bigA);
    await page.fill('#textareaB', bigB1);
    await page.waitForTimeout(40);
    await page.fill('#textareaB', bigB2);
    await page.click('#btnViewSplit');
    await page.waitForTimeout(450);

    assert.equal(await page.locator('#statModified').textContent(), '~2', 'Latest rapid edit should win');
    console.log('PASS Test 9: Large input worker path and rapid successive comparison cancellation verified');

    // Test 10: Privacy Policy, Terms of Service, and Browser Unit Test Runner
    await page.click('a[href="./privacy.html"]');
    await page.waitForLoadState('networkidle');
    assert.ok((await page.locator('h1').textContent()).includes('Privacy Policy'));
    assert.ok((await page.locator('body').textContent()).includes('Draft for review'));

    await page.click('a[href="./terms.html"]');
    await page.waitForLoadState('networkidle');
    assert.ok((await page.locator('h1').textContent()).includes('Terms of Service'));
    assert.ok((await page.locator('body').textContent()).includes('Draft for review'));

    await page.goto(`${url}/tests/test-runner.html`, { waitUntil: 'networkidle' });
    assert.ok((await page.locator('#status').textContent()).includes('ALL TESTS PASSED'), 'Browser unit test runner should pass');
    await context.close();
    console.log('PASS Test 10: Privacy Policy, Terms of Service, and browser unit runner verified');

    // 2. Worker Error Fallback Verification
    const workerFailCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const workerFailPage = await workerFailCtx.newPage();
    workerFailPage.on('pageerror', (err) => errors.push(`workerFail pageerror: ${err.message}`));
    await workerFailPage.route('**/src/js/diff-worker.js', (route) => route.abort('failed'));
    await workerFailPage.goto(url, { waitUntil: 'networkidle' });
    await workerFailPage.fill('#textareaA', bigA);
    await workerFailPage.fill('#textareaB', bigB2);
    await workerFailPage.waitForTimeout(400);
    assert.equal(await workerFailPage.locator('#statModified').textContent(), '~2', 'Worker failure must fall back cleanly to sync diff');
    await workerFailCtx.close();
    console.log('PASS Test 11: Worker failure graceful fallback verified');

    // 3. Mobile Viewport Responsiveness Tests (390x844)
    const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileContext.newPage();
    attachErrorListeners(mobilePage, errors);

    await mobilePage.goto(url, { waitUntil: 'networkidle' });
    assert.equal(
      await mobilePage.locator('#btnViewUnified').getAttribute('aria-pressed'),
      'true',
      'Mobile viewport should default to Unified view'
    );

    await mobilePage.selectOption('#sampleSelect', 'json');
    await mobilePage.waitForTimeout(200);

    if (SCRATCH_DIR) {
      await mobilePage.screenshot({ path: path.join(SCRATCH_DIR, 'mobile-390-unified.png'), fullPage: true });
    }

    const mobileOverflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    assert.equal(mobileOverflow, false, 'Mobile 390px page should not have horizontal page-level overflow');
    await mobileContext.close();
    console.log('PASS Test 12: Mobile (390x844) default Unified view & zero overflow verified');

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
