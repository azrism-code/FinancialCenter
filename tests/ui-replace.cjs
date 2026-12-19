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
    // Numeric broker references and mixed-direction names from a legacy import.
    await page.evaluate(() =>
      window.loadPortfolio(
        { uid: 'mixed' },
        {
          activePortfolioId: 'mixed',
          theme: 'dark',
          portfolios: [
            {
              id: 'mixed',
              name: 'בדיקה',
              familyInitialized: true,
              kind: 'investment',
              items: [
                {
                  symbol: '6000001',
                  name: '(Xpeng Inc - Adr) XPEV',
                  market: 'IL',
                  currency: 'ILA',
                  qty: 2,
                  avg: 11,
                },
                {
                  symbol: '6000002',
                  name: 'אנבידיה (NVDA)',
                  market: 'IL',
                  currency: 'ILA',
                  qty: 3,
                  avg: 14,
                  purchaseDate: '2020-01-10',
                },
                {
                  symbol: '6000003',
                  name: '(Rigetti Computing Inc) RGTI',
                  market: 'IL',
                  currency: 'ILA',
                  qty: 1,
                  avg: 7,
                  purchaseDate: '2021-04-01',
                },
                { symbol: '1104488', name: 'מגה אור', currency: 'ILA', qty: 1, avg: 11000 },
              ],
              alerts: [{ symbol: '6000001', direction: 'above', target: 123 }],
            },
            { id: 'other', kind: 'investment', name: 'נוסף', items: [{ symbol: 'XPEV', qty: 5, avg: 10 }] },
          ],
        },
      ),
    );
    await click('[data-portfolio-id="mixed"]');
    await page.waitForFunction(() => state.items.every((x) => x.quoteSource));
    assert.deepEqual(await symbols(), ['XPEV', 'NVDA', 'RGTI', '1104488']);
    for (const symbol of ['XPEV', 'NVDA', 'RGTI']) {
      assert.ok(requests.some(([p, s]) => p === 'yahoo' && s === symbol));
      assert.equal(await l('[data-symbol="' + symbol + '"] .market-flag').getAttribute('data-market'), 'US');
    }
    assert.ok(!requests.some(([, s]) => /^600000[123]$/.test(s)));
    assert.equal(await l('[data-symbol="1104488"] .market-flag').getAttribute('data-market'), 'IL');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: '/tmp/fc17/flags.png', fullPage: true });
    const dates = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      ['שם נייר', 'מספר נייר', 'תאריך קנייה', 'כמות', 'מחיר קנייה'],
      ['XPEV (Xpeng Inc - Adr)', 6000001, 45292, 99, 999],
      ['NVDA (אנבידיה)', 6000002, '03/01/2024', 98, 899],
      ['RGTI (Rigetti Computing Inc)', 6000003, '', 97, 700],
      ['מגה אור', 1104488, '2024-05-03', 96, 800],
      ['Apple Inc (AAPL)', 6000004, '2024-05-02', 95, 600],
    ]);
    sheet.C2.z = 'dd/mm/yyyy';
    XLSX.utils.book_append_sheet(dates, sheet, 'data');
    const importDates = async () => {
      await click('#settings');
      await click('#import');
      await l('#csvfile').setInputFiles({
        ...file,
        buffer: Buffer.from(XLSX.write(dates, { type: 'array', bookType: 'xlsx' })),
      });
      await l('#targetChoice').waitFor();
      assert.equal(await l('#importTarget').inputValue(), 'merge');
    };
    await importDates();
    assert.match(await l('#preview').innerText(), /3 לעדכון.*1 לא נמצאו/s);
    await page.screenshot({ path: '/tmp/fc17/dates.png' });
    await click('#apply');
    assert.deepEqual(
      await page.evaluate(() => state.items.map((x) => [x.symbol, x.qty, x.avg, x.purchaseDate])),
      [
        ['XPEV', 2, 11, '2024-01-01'],
        ['NVDA', 3, 14, '2024-01-03'],
        ['RGTI', 1, 7, '2021-04-01'],
        ['1104488', 1, 11000, '2024-05-03'],
      ],
    );
    assert.equal(await page.evaluate(() => saved.portfolios[0].alerts[0].symbol), 'XPEV');
    assert.equal(await page.evaluate(() => saved.portfolios[1].items[0].purchaseDate), undefined);
    await importDates();
    assert.equal(await l('#apply').isDisabled(), true);
    await l('#importTarget').selectOption('append');
    assert.match(await l('#preview').innerText(), /1 ניירות חדשים.*4 קיימים/s);
    await click('#apply');
    assert.deepEqual(await symbols(), ['XPEV', 'NVDA', 'RGTI', '1104488', 'AAPL']);
    assert.equal(await page.evaluate(() => state.items[0].qty), 2);
    await click('[data-open="NVDA"]');
    assert.equal(await l('.stock-identity .market-flag').getAttribute('data-market'), 'US');
    assert.ok((await l('#content').innerText()).includes('03/01/2024'));
    assert.deepEqual(errors, []);
    console.log(
      'PASS: legacy repair, mixed Excel quotes, append, cancel, replacement, duplicate and alert handling, flags, broker IDs and repeated Excel date merge',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
