const { chromium } = require('playwright');
const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict');
const XLSX = vm.runInNewContext(fs.readFileSync('docs/vendor/xlsx.full.min.js', 'utf8') + '\n;XLSX;');
function workbook(bookType) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Ticker'], ['FIRST']]), 'ראשון');
  const table = XLSX.utils.aoa_to_sheet([
    ['רשימת בדיקה'],
    ['סימול', 'מספר נייר', 'שם', 'כמות', 'מחיר קנייה', 'תאריך קנייה', 'מחיר אחרון', 'מטבע'],
    ['VT', '', 'Fund', 3.5, 124.655, 45658, 129.93, 'USD'],
    ['', 1104488, 'מגה אור', 10, 47738.2, 45658, 52670, 'ILA'],
  ]);
  table.F3.z = table.F4.z = 'dd/mm/yyyy';
  XLSX.utils.book_append_sheet(book, table, 'נתונים');
  return Buffer.from(XLSX.write(book, { type: 'array', bookType }));
}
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
    const errors = [],
      l = (s) => page.locator(s),
      click = (s) => l(s).click();
    page.setDefaultTimeout(6500);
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
    await page.route('**/financial-center-quotes.azrism.workers.dev/**', (r) =>
      r.fulfill({ status: 503, json: { error: 'unavailable' } }),
    );
    await page.goto('http://127.0.0.1:8765/');
    await page.evaluate(() =>
      window.loadPortfolio(
        { uid: 'sample' },
        {
          activePortfolioId: 'a',
          portfolios: [
            {
              id: 'a',
              kind: 'investment',
              name: 'תיק ראשון',
              familyInitialized: true,
              items: [{ symbol: 'ONE', qty: 2, avg: 5, price: 6 }],
              alerts: [
                { symbol: 'VT', direction: 'above', target: 140 },
                { symbol: 'ONE', direction: 'below', target: 4 },
              ],
            },
            {
              id: 'b',
              kind: 'watchlist',
              name: 'מעקב',
              items: [{ symbol: 'ONE' }],
              alerts: [{ symbol: 'VT', direction: 'above', target: 110 }],
            },
          ],
        },
      ),
    );
    const selectFile = async (name, buffer, mimeType = 'application/octet-stream') => {
      await l('#csvfile').setInputFiles({ name, mimeType, buffer: Buffer.from(buffer) });
      await page.waitForFunction(() => {
        const t = document.querySelector('#preview').textContent;
        return t && !t.includes('קורא את הקובץ');
      });
    };
    const apply = async () => {
      assert.ok(await l('#apply').isEnabled(), await l('#preview').textContent());
      await click('#apply');
      await l('#apply').waitFor({ state: 'detached' });
    };
    fs.mkdirSync('/tmp/fc17', { recursive: true });
    await click('#settings');
    await click('#import');
    assert.equal(await l('#csvfile').getAttribute('accept'), null);
    await selectFile('test.pdf', '%PDF-1.3');
    assert.equal(await l('#apply').isDisabled(), true);
    await selectFile('bad.xlsx', 'junk');
    assert.equal(await l('#apply').isDisabled(), true);
    await selectFile('demo.XLSX', workbook('xlsx'));
    assert.equal(await l('#excelSheet option').count(), 2, await l('#preview').textContent());
    await l('#excelSheet').selectOption('1');
    assert.match(await l('#preview').textContent(), /2 סימולים/);
    await page.screenshot({ path: '/tmp/fc17/import.png' });
    await apply();
    const get = () => page.evaluate(() => state.items);
    assert.equal((await get()).length, 3);
    const [, vt, local] = await get();
    assert.equal(vt.avg, 124.655);
    assert.equal(vt.qty, 3.5);
    assert.equal(vt.purchaseDate, '2025-01-01');
    assert.equal(local.symbol, '1104488');
    assert.equal(local.name, 'מגה אור');
    assert.equal(local.avg, 47738.2);
    await click('#settings');
    await click('#import');
    await selectFile('test.csv', 'Symbol;Quantity;Average Cost\nQQQ;5;114.25', 'application/vnd.ms-excel');
    await apply();
    assert.equal((await get())[3].qty, 5);
    await click('#toggleReorder');
    const check = (symbol) => '[data-symbol="' + symbol + '"] .stock-check';
    await click(check('VT'));
    await click('[data-symbol="1104488"] .basic-identity');
    await click('[data-symbol="VT"] [data-step="1"]');
    assert.equal(await l('.stock-check:checked').count(), 2);
    assert.ok(await l(check('VT')).isChecked());
    assert.match(await l('#deleteStocks').textContent(), /2/);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.setViewportSize({ width: 360, height: 810 });
    await l('.stock-card').screenshot({ path: '/tmp/fc17/select.png' });
    const confirm = async (accept) => {
      let message;
      page.once('dialog', async (d) => {
        message = d.message();
        await (accept ? d.accept() : d.dismiss());
      });
      await click('#deleteStocks');
      assert.ok(message);
      return message;
    };
    const msg = await confirm(false);
    assert.match(msg, /תיק ראשון/);
    assert.match(msg, /התראות/);
    assert.equal((await get()).length, 4);
    assert.equal(await l('.stock-check:checked').count(), 2);
    await click('#toggleReorder');
    await click('#toggleReorder');
    assert.equal(await l('.stock-check:checked').count(), 0);
    assert.ok(await l('#deleteStocks').isDisabled());
    await click('#selectAllStocks');
    assert.equal(await l('.stock-check:checked').count(), 4);
    await click('#clearStocks');
    assert.equal(await l('.stock-check:checked').count(), 0);
    await click(check('1104488'));
    await click(check('VT'));
    await confirm(true);
    assert.deepEqual(
      (await get()).map((x) => x.symbol),
      ['ONE', 'QQQ'],
    );
    assert.deepEqual(await page.evaluate(() => saved.portfolios.map((p) => p.alerts.map((a) => a.symbol))), [
      ['ONE'],
      ['VT'],
    ]);
    await click(check('ONE'));
    await click('#backToDashboard');
    await click('[data-portfolio-id="b"]');
    await click('#watchImport');
    await selectFile('demo.xls', workbook('biff8'));
    assert.equal(await l('#excelSheet option').count(), 2, await l('#preview').textContent());
    await l('#excelSheet').selectOption('1');
    await apply();
    assert.equal((await get())[2].name, 'מגה אור');
    assert.equal((await get())[1].qty, 0);
    await click('#watchImport');
    await selectFile('symbols.txt', 'NVDA\nMSFT\nmsft', 'text/plain');
    await apply();
    assert.equal((await get()).length, 5);
    await click('#toggleReorder');
    assert.equal(await l('.stock-check:checked').count(), 0);
    await click('#selectAllStocks');
    await confirm(true);
    assert.equal((await get()).length, 0);
    assert.equal(await l('.selection-bar').count(), 0);
    assert.deepEqual(await page.evaluate(() => saved.portfolios[0].items.map((x) => x.symbol)), ['ONE', 'QQQ']);
    assert.deepEqual(errors, []);
    console.log(
      'PASS: unrestricted file selector, XLS/XLSX multi-sheet Hebrew data, dates, CSV MIME mismatch, TXT, invalid files, selection and confirmed deletion across portfolios',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
