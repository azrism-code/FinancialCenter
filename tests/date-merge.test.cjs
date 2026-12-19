const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm');
const io = vm.createContext({});
for (const file of ['valuation', 'js/listings', 'portfolio-io', 'js/watchlists', 'js/date-merge'])
  vm.runInContext(fs.readFileSync('docs/' + file + '.js', 'utf8'), io);
const {
  listings,
  watchlistIO: watch,
  dateMerge: merge,
} = vm.runInContext('({listings,watchlistIO,dateMerge})', io);

test('broker names in either direction resolve before the local-number fallback', () => {
  for (const [name, symbol] of [
    ['(Xpeng Inc - Adr) XPEV', 'XPEV'],
    ['XPEV (Xpeng Inc - Adr)', 'XPEV'],
    ['אנבידיה (NVDA)', 'NVDA'],
    ['NVDA (אנבידיה)', 'NVDA'],
    ['(אנבידיה) NVDA', 'NVDA'],
    ['(NVDA) אנבידיה', 'NVDA'],
    ['(Rigetti Computing Inc) RGTI', 'RGTI'],
    ['RGTI (Rigetti Computing Inc)', 'RGTI'],
    ['Apple Inc (AAPL)', 'AAPL'],
    ['MSFT (Microsoft Corporation)', 'MSFT'],
  ]) {
    const record = {
      name,
      symbol: '6000001',
      market: 'IL',
      currency: 'ILA',
      qty: 4,
      avg: 10,
      purchaseDate: '2024-04-01',
    };
    const p = { items: [record], alerts: [{ symbol: record.symbol }] };
    assert.ok(listings.repair(p), name);
    assert.equal(record.symbol, symbol, name);
    assert.equal(record.currency, 'USD');
    assert.equal(record.market, 'US');
    assert.equal(listings.localNumber(record), '');
    assert.equal(record.avg, 10);
    assert.equal(p.alerts[0].symbol, symbol);
    assert.equal(record.purchaseDate, '2024-04-01');
    assert.equal(listings.repair(p), false);
    const raw = 'שם נייר,מספר נייר,כמות\n' + name + ',6000001,8';
    assert.equal(io.parsePortfolioCsv(raw).items[0].symbol, symbol);
    assert.equal(watch.plan(watch.readText(raw), p.items).items.length, 0);
  }
  for (const name of [
    'קרן מחקה (D4) NVDA',
    'Global Shares',
    'מניות תעשיות ביטחוניות ישראל',
    'קרן עוקבת (SPY)',
    'קרן מחקה (NVDA)',
  ]) {
    assert.equal(listings.resolve({ symbol: '5100001', name }).market, 'IL', name);
  }
  assert.equal(listings.resolve({ name: 'קרן (NVDA)', symbol: '5100001', exchange: 'TASE' }).market, 'IL');
  assert.equal(listings.country({ symbol: 'XYZ.L', currency: 'USD' }), '');
});
test('duplicate holdings stay distinct and dates are skipped if ambiguous', () => {
  const p = {
    items: [
      { symbol: '6000001', name: 'NVDA (אנבידיה)', market: 'IL', currency: 'ILA', qty: 3 },
      { symbol: 'NVDA', qty: 10 },
    ],
  };
  assert.ok(listings.repair(p));
  assert.equal(p.items[0].listingAlias, 'NVDA');
  assert.equal(listings.repair(p), false);
  assert.equal(p.items.length, 2);
  const restored = io.parsePortfolioJson(JSON.stringify(io.portfolioSnapshot(p)));
  assert.equal(restored.items[0].listingAlias, 'NVDA');
  assert.equal(restored.items[0].qty, 3);
  assert.equal(restored.items[1].qty, 10);
  const result = merge.plan([{ symbol: 'NVDA', purchaseDate: '2024-01-02' }], p.items);
  assert.equal(result.changes.length, 0);
  assert.equal(result.ambiguous[0], 'NVDA');
  assert.equal(watch.plan(['nvda'], p.items).items.length, 0);
});
test('only purchase dates change, including repeated Excel rows, local aliases and ticker variants', () => {
  const items = [
    { symbol: 'nvda', qty: 10, avg: 12, price: 13, purchaseDate: '2020-04-04' },
    { symbol: 'MGOR.TA', sourceSecurityNumber: '1104488', currency: 'ILA', qty: 7 },
    { symbol: 'SMH', purchaseDate: '2023-01-01' },
  ];
  const original = structuredClone(items);
  const rows = watch.readText(
    'Ticker,מספר נייר,תאריך הרכישה,כמות,סוג פעולה\nNASDAQ:NVDA,1104488,02/03/2022,999,\nNVDA.US,,20220302,,\n,1104488,2021-04-02,,\nSMH,,31/02/2023,,\nSMH,,2020-01-10,,מכירה\nSMH,,,,\nZZZ,,2022-05-01,,',
  );
  const plan = merge.plan(rows, items);
  assert.deepEqual(items, original);
  assert.equal(plan.changes.length, 2);
  assert.equal(plan.skipped, 3);
  assert.equal(plan.unmatched, 1);
  merge.apply(plan);
  original[0].purchaseDate = '2022-03-02';
  original[1].purchaseDate = '2021-04-02';
  assert.deepEqual(items, original);
  assert.equal(merge.plan(rows, items).changes.length, 0);
  assert.equal(
    merge.plan(watch.readText('Symbol,Date,Price Date\nNVDA,2024-01-01,2024-01-02'), items).changes.length,
    0,
  );
  assert.equal(
    merge.plan(watch.readText('Symbol,Purchase Date\nNVDA,2024-01-01\nNVDA,2024-01-02'), items).changes.length,
    0,
  );
});
test('multiple purchase lots require a unique matching quantity and cost when given', () => {
  const item = {
    symbol: 'AAPL',
    lots: [
      { qty: 4, avg: 12, purchaseDate: '2024-06-07' },
      { qty: 4, avg: 10, purchaseDate: '' },
    ],
  };
  const row = { symbol: 'AAPL', qty: 4, purchaseDate: '2024-05-02' };
  assert.equal(merge.plan([row], [item]).changes.length, 0);
  merge.apply(merge.plan([{ ...row, avg: 10 }], [item]));
  assert.equal(item.lots[1].purchaseDate, row.purchaseDate);
  assert.equal(item.lots[0].purchaseDate, '2024-06-07');
  assert.equal(item.purchaseDate, row.purchaseDate);
});
