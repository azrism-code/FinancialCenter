const { chromium } = require('playwright');
const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict');
const XLSX = vm.runInNewContext(fs.readFileSync('docs/vendor/xlsx.full.min.js', 'utf8') + '\n;XLSX;');
(async () => {
  const browser = await chromium.launch(
    process.env.FC_CHROMIUM_BINARY
      ? { executablePath: process.env.FC_CHROMIUM_BINARY, args: ['--no-sandbox', '--disable-dev-shm-usage'] }
      : {},
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 810 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: 'block',
    });
    page.setDefaultTimeout(5500);
    const l = (s) => page.locator(s),
      click = (s) => l(s).click(),
      requests = [],
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/firebase.js', (r) =>
      r.fulfill({
        contentType: 'text/javascript',
        body: 'window.portfolioStore={save:async data=>window.saved=structuredClone(data)}',
      }),
    );
    await page.route('**/financial-center-quotes.azrism.workers.dev/**', (r) => {
      const u = new URL(r.request().url()),
        q = u.searchParams,
        provider = q.get('provider');
      if (u.pathname === '/market') {
        const symbols = q.get('symbols').split(',');
        requests.push(...symbols.map((s) => [provider, s]));
        return r.fulfill({
          json: {
            quotes: symbols.map((symbol) => ({
              symbol,
              source: provider === 'tase' ? 'TASE' : 'Yahoo',
              price: 20,
              prevClose: 19,
              currency: provider === 'tase' ? 'ILA' : 'USD',
              quoteTime: Date.now(),
              quoteKind: 'close',
              sessionDate: '2026-12-18',
            })),
            errors: [],
          },
        });
      }
      if (u.pathname === '/series') requests.push([provider, q.get('symbol')]);
      return r.fulfill({ status: 404, json: { error: 'unavailable' } });
    });
    await page.goto('http://127.0.0.1:8765/');
    await page.evaluate(() =>
      window.loadPortfolio(
        { uid: 'demo' },
        {
          activePortfolioId: 'w',
          portfolios: [
            {
              id: 'w',
              name: 'רשימה',
              kind: 'watchlist',
              familyInitialized: true,
              items: [
                { symbol: 'OLD' },
                {
                  symbol: 'XPEV',
                  currency: 'ILA',
                  sourceSecurityNumber: '9999999',
                  quoteSource: 'TASE',
                  price: 500,
                },
              ],
              alerts: [{ symbol: 'OLD' }, { symbol: 'XPEV' }],
            },
            { id: 'a', name: 'השקעות', kind: 'investment', items: [{ symbol: 'SMH', qty: 2, avg: 32 }] },
          ],
        },
      ),
    );
    await click('[data-portfolio-id="w"]');
    await page.waitForFunction(() => state.items[1].quoteSource === 'Yahoo');
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['סימול', 'מספר נייר', 'בורסה'],
        ['MSFT', 1104488, 'NASDAQ'],
        ['XPEV', 9999999, ''],
        ['MSFT', 1234567, ''],
        ['', 1104488, 'תל אביב'],
      ]),
      'test',
    );
    const file = {
      name: 'list.xlsx',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(XLSX.write(book, { type: 'array', bookType: 'xlsx' })),
    };
    const upload = async () => {
      await click('#watchImport');
      await l('#csvfile').setInputFiles(file);
      await l('#targetChoice').waitFor();
      assert.equal(await l('#importTarget').inputValue(), 'append');
    };
    const symbols = () => page.evaluate(() => state.items.map((x) => x.symbol));
    await upload();
    await click('#apply');
    assert.deepEqual(await symbols(), ['OLD', 'XPEV', 'MSFT', '1104488']);
    await page.waitForFunction(() => state.items.every((x) => x.quoteSource));
    assert.ok(requests.some(([p, s]) => p === 'yahoo' && s === 'MSFT'));
    assert.ok(requests.some(([p, s]) => p === 'tase' && s === '1104488'));
    assert.ok(requests.every(([p, s]) => s !== '9999999' && (s !== 'XPEV' || p === 'yahoo')));
    await upload();
    await l('#importTarget').selectOption('replace');
    assert.match(await l('#preview').textContent(), /1 יוסרו.*OLD.*1 התראות/s);
    await page.screenshot({ path: '/tmp/fc17/replace.png' });
    page.once('dialog', (d) => d.dismiss());
    await click('#apply');
    assert.equal((await symbols()).length, 4);
    page.once('dialog', (d) => d.accept());
    await click('#apply');
    assert.deepEqual(await symbols(), ['MSFT', 'XPEV', '1104488']);
    assert.deepEqual(await page.evaluate(() => saved.portfolios[0].alerts), [{ symbol: 'XPEV' }]);
    assert.equal(await page.evaluate(() => saved.portfolios[1].items[0].qty), 2);
    await click('#watchImport');
    await l('#symbols').fill('BAD!\nSMH');
    await l('#importTarget').selectOption('replace');
    assert.ok(await l('#apply').isDisabled());
    await click('#cancel');
    await click('#backToDashboard');
    await click('[data-portfolio-id="a"]');
    await click('#settings');
    await click('#import');
    await l('#symbols').fill('SMH,VT');
    await l('#importTarget').selectOption('replace');
    page.once('dialog', (d) => d.accept());
    await click('#apply');
    assert.deepEqual(await symbols(), ['SMH', 'VT']);
    assert.equal(await page.evaluate(() => state.items[0].qty), 2);
    assert.deepEqual(errors, []);
    console.log(
      'PASS: legacy repair, mixed Excel quotes, append, cancel, replacement, duplicate and alert handling',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
