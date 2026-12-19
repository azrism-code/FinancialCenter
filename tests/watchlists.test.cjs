const test = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs');
const io = vm.createContext({});
for (const file of ['valuation', 'js/listings', 'portfolio-io', 'js/watchlists'])
  vm.runInContext(fs.readFileSync('docs/' + file + '.js', 'utf8'), io);
const watch = vm.runInContext('watchlistIO', io);

test('watchlists accept Excel columns, simple CSV and local security numbers', () => {
  for (const raw of [
    '\uFEFFSymbol,Quantity,Purchase Price\nmsft,3,22\n1104488,32,100',
    'msft\n1104488',
    'msft,1104488',
    'msft\t1104488',
    'msft;1104488',
    'סימול,מספר ני"ע\nmsft,\n,1104488',
    'סימול\tמספר נייר\tשם נייר\nmsft\t\tMicrosoft\n\t1104488\tמגה אור',
    'Ticker;Security Name\nmsft;Microsoft\n1104488;מגה אור',
  ]) {
    const { items } = watch.plan(watch.readText(raw));
    assert.equal(items.map((x) => x.symbol).join(','), 'MSFT,1104488');
    assert.equal(items[1].currency, 'ILA');
    assert.ok(items.every((x) => !x.qty && !x.avg));
  }
  assert.equal(watch.plan(watch.readText('מספר נייר\n1104488')).items[0].symbol, '1104488');
});
test('symbols-only JSON variants deduplicate tickers, numbers and local aliases', () => {
  for (const data of [
    ['msft', 1104488],
    { symbols: ['MSFT', 1104488] },
    { items: [{ ticker: 'msft' }, { securityNumber: 1104488 }] },
  ]) {
    const result = watch.plan(watch.readJson(data), [
      { symbol: 'MGOR.TA', sourceSecurityNumber: '1104488', currency: 'ILA' },
    ]);
    assert.equal(result.items[0].symbol, 'MSFT');
    assert.equal(result.duplicates, 1);
  }
  const values = watch.plan(['ABC', 'abc', 'ABC', '123', '@?!']);
  assert.equal(values.items.length, 1);
  assert.equal(values.duplicates, 2);
  assert.equal(values.skipped, 2);
  assert.throws(() => watch.readJson({ foo: 'AAPL' }));
  assert.throws(() => watch.plan(['!']));
});
test('watchlist CSV and JSON round-trip public fields only, with Hebrew and quoted names', () => {
  const list = {
    kind: 'watchlist',
    name: 'בדיקה',
    items: [
      {
        symbol: 'MSFT',
        price: 458.75,
        qty: 10,
        avg: 25,
        purchaseDate: '2024-02-02',
        lots: [{}],
        currency: 'USD',
        name: 'Example, "Corp"',
      },
      { symbol: '1104488', currency: 'ILA', name: 'מגה אור', price: 42501, quoteSessionDate: '2025-03-04' },
    ],
  };
  const raw = io.portfolioCsv(list),
    json = JSON.stringify(io.portfolioSnapshot(list));
  assert.doesNotMatch(raw, /Quantity|Cost|Profit|Purchase|Market Value/);
  assert.doesNotMatch(json, /qty|avg|lots|purchaseDate|history|quoteTime/);
  for (const items of [watch.plan(watch.readText(raw)).items, io.parsePortfolioJson(json).items]) {
    assert.equal(items[0].name, list.items[0].name);
    assert.equal(items[0].price, 458.75);
    assert.equal(items[1].priceDate, '2025-03-04');
    assert.equal(items[1].name, 'מגה אור');
    assert.equal(watch.plan(items, list.items).items.length, 0);
  }
});

test('US symbols ignore broker numbers in mixed files, including duplicate detection', () => {
  const raw =
    'סימול,מספר נייר,שם,בורסה,מטבע מסחר\nXPEV,1104488,XPeng Inc.,,\nMSFT,1104488,Microsoft,NASDAQ,₪\n,1104488,מגה אור,תל אביב,אגורות\nSMH,9876543,VanEck,,דולר\n,6543210,Unknown,NYSE,USD';
  const p = watch.plan(watch.readText(raw));
  assert.equal(p.items.map((x) => x.symbol).join(','), 'XPEV,MSFT,1104488,SMH');
  assert.equal(p.skipped, 1);
  for (const x of p.items.filter((x) => x.symbol !== '1104488')) {
    assert.equal(x.currency, 'USD');
    assert.equal(x.sourceSecurityNumber, '');
  }
  assert.equal(p.items[2].currency, 'ILA');
  assert.equal(
    io
      .parsePortfolioCsv(raw)
      .items.map((x) => x.market)
      .join(','),
    'US,US,IL,US',
  );
  assert.equal(
    watch.plan([{ symbol: '5432109', name: 'XPeng Inc.', currency: 'USD' }]).items[0].symbol,
    'XPEV',
  );
  const dual = watch.plan(
    watch.readText('Symbol,Exchange,Security Number\nCAMT,NASDAQ,1095264\nCAMT,TASE,1095264'),
  );
  assert.equal(dual.items.map((x) => x.symbol).join(','), 'CAMT,1095264');
});
test('legacy repair drops stale local data, keeps lots and leaves Israeli aliases alone', () => {
  const repair = vm.runInContext('listings.repair', io);
  const p = {
    kind: 'watchlist',
    items: [
      {
        symbol: 'XPEV',
        sourceSecurityNumber: '1234567',
        currency: 'ILA',
        quoteSource: 'TASE',
        price: 6000,
        history: [5, 6],
        historySource: 'TASE',
        qty: 2,
        avg: 17,
      },
      { symbol: 'NVDA', sourceSecurityNumber: '7654321', currency: 'ILA', quoteError: 'bad' },
      { symbol: 'MGOR.TA', sourceSecurityNumber: '1104488', currency: 'ILA', quoteSource: 'TASE' },
    ],
  };
  assert.ok(repair(p));
  assert.ok(!repair(p));
  assert.equal(p.items[0].quoteSource, undefined);
  assert.equal(p.items[0].history.length, 0);
  assert.equal(p.items[0].avg, 17);
  assert.equal(p.items[1].currency, 'USD');
  assert.equal(p.items[2].currency, 'ILA');
});
