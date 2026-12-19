const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch(
    process.env.FC_CHROMIUM_BINARY
      ? { executablePath: process.env.FC_CHROMIUM_BINARY, args: ['--no-sandbox', '--disable-dev-shm-usage'] }
      : {},
  );
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Firebase login requires connectivity. This test only exercises the static shell.
    await context.route('https://www.gstatic.com/**', (r) => r.abort());
    await page.goto('http://127.0.0.1:8765/', { waitUntil: 'load' });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    const missing = await page.evaluate(async () => {
      const urls = [
        './',
        './firebase-config.js',
        './js/excel-reader.js',
        './vendor/xlsx.full.min.js',
        ...Array.from(document.querySelectorAll('script[src], link[href]'), (el) => el.src || el.href),
      ];
      return (await Promise.all(urls.map(async (url) => ((await caches.match(url)) ? null : url)))).filter(
        Boolean,
      );
    });
    assert.deepEqual(missing, []);
    await page.reload();
    await context.setOffline(true);
    const response = await page.goto('http://127.0.0.1:8765/index.html?offline=1');
    assert.ok(response.fromServiceWorker());
    assert.ok(
      await page.evaluate(
        () =>
          typeof openImport === 'function' &&
          typeof watchlistIO.plan === 'function' &&
          document.styleSheets.length >= 4,
      ),
    );
    assert.deepEqual(errors, []);
    console.log('PASS: PWA install, stylesheet and script caching, offline shell and index fallback');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
