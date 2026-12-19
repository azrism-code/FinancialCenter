const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch(
    process.env.FC_CHROMIUM_BINARY
      ? { executablePath: process.env.FC_CHROMIUM_BINARY, args: ['--no-sandbox', '--disable-dev-shm-usage'] }
      : {},
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 800 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: 'block',
    });
    const errors = [],
      l = (s) => page.locator(s),
      click = (s) => l(s).click();
    page.setDefaultTimeout(6000);
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e);
    });
    await page.route('**/firebase.js', (r) =>
      r.fulfill({
        contentType: 'text/javascript',
        body: 'window.portfolioStore={save:async data=>window.saved=structuredClone(data)}',
      }),
    );
    await page.route('**/financial-center-quotes.azrism.workers.dev/**', (r) => {
      const u = new URL(r.request().url()),
        q = u.searchParams;
      if (u.pathname === '/fx') return r.fulfill({ json: { pair: 'USDILS', rate: 4, time: Date.now() } });
      if (u.pathname === '/market') {
        const local = q.get('provider') === 'tase';
        return r.fulfill({
          json: {
            quotes: q
              .get('symbols')
              .split(',')
              .map((symbol) => ({
                symbol,
                name: local ? 'מגה אור' : 'Example ' + symbol,
                price: local ? 11111 : 145.65,
                prevClose: local ? 11000 : 143,
                source: local ? 'TASE' : 'Yahoo',
                currency: local ? 'ILA' : 'USD',
                quoteTime: Date.now(),
                quoteKind: 'close',
                sessionDate: '2026-12-18',
              })),
            errors: [],
          },
        });
      }
      return r.fulfill({ status: 404, json: { error: 'unavailable' } });
    });
    await page.goto('http://127.0.0.1:8765/');
    await page.evaluate(() =>
      window.loadPortfolio(
        { uid: 'demo' },
        {
          activePortfolioId: 'w1',
          portfolios: [
            { id: 'w1', name: 'מעקב ארה״ב', kind: 'watchlist', items: [], familyInitialized: true },
            { id: 'w2', name: 'מעקב שני', kind: 'watchlist', items: [] },
            { id: 'mine', name: 'השקעות', kind: 'investment', items: [{ symbol: 'AAPL', qty: 19, avg: 33 }] },
          ],
        },
      ),
    );
    await click('[data-portfolio-id="w1"]');
    assert.equal(await l('#watchCsv').isDisabled(), true);
    await click('#watchImport');
    const batch = Array.from({ length: 48 }, (_, i) => 'TEST' + i).concat(['AAPL', '1104488']);
    await l('#symbols').fill(['Symbol', ...batch, 'aapl', '1104488', '!'].join('\r\n'));
    assert.match(await l('#preview').textContent(), /50 ניירות חדשים.*2 כפילויות.*1 לא תקינים/s);
    await click('#apply');
    await page.waitForFunction(() => state.items.length === 50 && state.items.every((x) => x.name && x.price));
    assert.equal(await l('#stockList .basic-line').count(), 50);
    assert.equal(await l('.holding-value').count(), 0);
    assert.equal(await l('[data-symbol="1104488"] .symbol').textContent(), 'מגה אור');
    assert.equal(await page.evaluate(() => saved.portfolios[2].items[0].qty), 19);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      for (const b of ['#watchCsv', '#watchJson', '#watchImport']) assert.ok(await l(b).isVisible());
    }
    await page.setViewportSize({ width: 390, height: 800 });
    fs.mkdirSync('/tmp/fc17', { recursive: true });
    await page.screenshot({ path: '/tmp/fc17/watch.png' });
    const files = {};
    for (const ext of ['Csv', 'Json']) {
      const wait = page.waitForEvent('download');
      await click('#watch' + ext);
      const download = await wait;
      files[ext] = {
        name: download.suggestedFilename(),
        mimeType: ext === 'Csv' ? 'text/csv' : 'application/json',
        buffer: fs.readFileSync(await download.path()),
      };
      assert.doesNotMatch(files[ext].buffer.toString(), /Quantity|Profit|purchaseDate|"qty"|"avg"/);
    }
    await click('#backToDashboard');
    await click('[data-portfolio-id="w2"]');
    await click('#watchImport');
    await l('#csvfile').setInputFiles(files.Csv);
    await l('#apply:enabled').waitFor();
    await click('#apply');
    assert.equal(await page.evaluate(() => state.items.length), 50);
    await click('#watchImport');
    await l('#csvfile').setInputFiles(files.Json);
    await page.waitForFunction(() => document.querySelector('#preview').textContent.includes('50 קיימים'));
    assert.ok(await l('#apply').isDisabled());
    await click('#cancel');
    await click('#backToDashboard');
    await click('#settings');
    await click('#import');
    await l('#csvfile').setInputFiles({
      name: 'watch.json',
      mimeType: 'application/json',
      buffer: Buffer.from('["AAPL","VT",{"symbol":"SMH","qty":22,"avg":500}]'),
    });
    await l('#apply:enabled').waitFor();
    await click('#apply');
    await page.waitForFunction(() => state.id === 'w2' && state.items.length === 52);
    assert.ok(await page.evaluate(() => state.items.every((x) => !x.qty && !x.avg)));
    await click('#watchImport');
    await l('#csvfile').setInputFiles(files.Json);
    await l('#targetChoice').waitFor();
    await l('#importTarget').selectOption('create');
    await click('#apply');
    assert.ok(
      await page.evaluate(() => state.kind === 'watchlist' && state.id !== 'w2' && state.items.length === 50),
    );
    assert.deepEqual(errors, []);
    console.log(
      'PASS: 50 symbol mobile import, quote refresh, watchlist CSV and JSON, settings, duplicate preview, isolated portfolios',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
