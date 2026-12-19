function csvRows(raw, separator = ',') {
  let rows = [],
    row = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < raw.length; i++) {
    let c = raw[i];
    if (c === '"') {
      if (quoted && raw[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (quoted || !cell.length) quoted = !quoted;
      else cell += c; // Unquoted Hebrew abbreviations may contain a quote.
    } else if (c === separator && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && raw[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (quoted) throw Error('קובץ CSV אינו תקין');
  row.push(cell);
  if (row.some((v) => v.trim())) rows.push(row);
  return rows;
}
function numeric(v) {
  let s = String(v ?? '').replace(/[$₪,\s]/g, '');
  if (!s || s === '—' || s === '-') return 0;
  let n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

// Calendar dates have no time of day. Never infer a purchase from the quote or file date.
function calendarDay(stamp = Date.now(), timeZone = 'Asia/Jerusalem') {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(stamp);
}
function readDay(input) {
  let day = String(input ?? '').trim();
  if (!day || ['0', '—', '-', 'N/A'].includes(day)) return '';
  const local = day.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/);
  if (local) day = local[3] + '-' + local[2].padStart(2, '0') + '-' + local[1].padStart(2, '0');
  day = day.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  const stamp = Date.parse(day);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(stamp) ||
    new Date(stamp).toISOString().slice(0, 10) !== day ||
    day > calendarDay()
  )
    throw Error('תאריך לא תקין או עתידי: ' + input);
  return day;
}
function purchaseSummary(rows) {
  if (!Array.isArray(rows) || !rows.length) throw Error('חסרים פרטי קנייה');
  const lots = rows.map((r) => {
    const qty = Number(r.qty),
      avg = Number(r.avg);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(avg) || avg < 0)
      throw Error('יש לבדוק את הכמות והמחיר בכל קנייה');
    return { qty, avg, purchaseDate: readDay(r.purchaseDate) };
  });
  const qty = lots.reduce((sum, r) => sum + r.qty, 0);
  const avg =
    lots.length === 1
      ? lots[0].avg
      : lots.every((r) => r.avg > 0)
        ? lots.reduce((sum, r) => sum + r.qty * r.avg, 0) / qty
        : 0;
  if (!Number.isFinite(qty) || !Number.isFinite(avg)) throw Error('הכמות או המחיר מחוץ לטווח');
  const purchaseDate = lots.every((r) => r.purchaseDate) ? lots.map((r) => r.purchaseDate).sort()[0] : '';
  return { qty, avg, purchaseDate, lots: lots.length > 1 ? lots : [] };
}
function restoreLots(item, rows) {
  const summary = purchaseSummary(rows);
  if (['qty', 'avg'].some((k) => Math.abs(item[k] - summary[k]) > 1e-9 * Math.max(1, item[k])))
    throw Error('פירוט הקניות אינו תואם לסיכום של ' + item.symbol);
  Object.assign(item, summary);
}
function parsePortfolioJson(raw) {
  const data = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (
    data?.format !== 'financial-center-portfolio' ||
    data.version !== 1 ||
    !Array.isArray(data.items) ||
    !data.items.length ||
    (data.kind !== 'watchlist' && data.items.length > 200)
  )
    throw Error('קובץ תיק אינו תקין');
  const name = String(data.name || 'תיק מיובא')
      .trim()
      .slice(0, 40),
    asOf = String(data.asOf || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw Error('תאריך הקובץ אינו תקין');
  if (data.kind === 'watchlist') {
    const { items, skipped } = watchlistIO.plan(data.items);
    if (skipped) throw Error('קובץ הרשימה מכיל סימולים לא תקינים');
    return {
      kind: 'portfolio',
      portfolioKind: 'watchlist',
      name,
      asOf,
      openedOn: readDay(data.openedOn),
      items,
      alerts: [],
      snapshotTotalILS: 0,
    };
  }
  const migrated = new Map();
  const seen = new Set(),
    items = data.items.map((raw) => {
      const listing = listings.resolve(raw);
      if (!listing) throw Error('חסר סימול מסחר תקין: ' + (raw.name || raw.symbol || ''));
      // Preserve distinct holdings with an explicit quote alias in a saved backup.
      if (
        raw.listingAlias &&
        raw.listingAlias === listing.symbol &&
        listing.market === 'US' &&
        /^\d{6,8}$/.test(raw.symbol)
      ) {
        listing.listingAlias = listing.symbol;
        listing.symbol = String(raw.symbol);
      }
      const { symbol } = listing;
      if (raw.symbol && raw.symbol !== symbol) migrated.set(raw.symbol, symbol);
      if (!/^[A-Z0-9^][A-Z0-9.^_-]{0,19}$/.test(symbol) || seen.has(symbol))
        throw Error('סימול כפול או לא תקין: ' + symbol);
      seen.add(symbol);
      const qty = Number(raw.qty),
        avg = Number(raw.avg),
        price = Number(raw.price),
        currency = listing.currency || String(raw.currency || valuation.unit({ symbol }));
      if (
        ![qty, avg, price].every((n) => Number.isFinite(n) && n >= 0) ||
        !['USD', 'ILS', 'ILA'].includes(currency)
      )
        throw Error('נתוני אחזקה לא תקינים: ' + symbol);
      const item = {
        symbol,
        name: String(raw.name ?? symbol).slice(0, 120),
        qty,
        avg,
        price,
        currency,
        priceDate: String(raw.priceDate ?? asOf),
        ...listing,
        snapshotValueILS: Number(raw.snapshotValueILS) || 0,
        purchaseDate: readDay(raw.purchaseDate),
        history: [],
      };
      if (raw.lots?.length) restoreLots(item, raw.lots);
      if (Array.isArray(raw.history) && raw.history.every((v) => Number.isFinite(v) && v > 0))
        item.history = raw.history;
      return item;
    });
  const alerts = (Array.isArray(data.alerts) ? data.alerts : [])
    .map((a) => (migrated.has(a?.symbol) ? { ...a, symbol: migrated.get(a.symbol) } : a))
    .filter(
      (a) =>
        seen.has(a?.symbol) &&
        ['above', 'below'].includes(a.direction) &&
        Number.isFinite(a.target) &&
        a.target > 0,
    )
    .map(({ symbol, direction, target }) => ({ symbol, direction, target }));
  return {
    kind: 'portfolio',
    portfolioKind: data.kind === 'watchlist' ? 'watchlist' : 'investment',
    name,
    asOf,
    openedOn: readDay(data.openedOn),
    snapshotTotalILS: Number(data.snapshotTotalILS) || 0,
    items,
    alerts,
  };
}
function parsePortfolioCsv(raw) {
  const rows = csvRows(raw.replace(/^\uFEFF/, ''));
  if (rows.length < 2) throw Error('לא נמצאו שורות נתונים');
  const headers = rows[0].map((v) => v.trim().toLowerCase());
  const exact = (...names) => headers.findIndex((h) => names.includes(h));
  const find = (...names) => {
    const i = exact(...names);
    return i >= 0 ? i : headers.findIndex((h) => names.some((n) => h.includes(n)));
  };
  const { symbol: si, ticker, number, exchange, currency: ci, purchaseDate: buy } = listings.columns(headers);
  const ni = find('company name', 'security name', 'name', 'שם'),
    qi = find('quantity', 'shares', 'units', 'כמות'),
    ai = find(
      'purchase price',
      'average cost basis',
      'average cost',
      'cost basis per share',
      'מחיר קנייה',
      'מחיר קניה',
    ),
    pi = find('current price', 'market price', 'last price', 'last trade price', 'מחיר אחרון'),
    ti = find('transaction type', 'סוג עסקה'),
    di = exact('price date', 'date', 'תאריך', 'תאריך שער'),
    opened = exact('portfolio open date', 'openedon', 'portfolio date', 'תאריך פתיחת תיק', 'תאריך פתיחת התיק'),
    lots = exact('purchase lots');
  if (si < 0 && ticker < 0 && number < 0)
    throw Error('לא נמצאה עמודת Symbol/Ticker. אפשר לייבא רשימת סימולים בהדבקה.');
  const map = new Map();
  let skipped = 0,
    openedOn = '';
  for (const r of rows.slice(1)) {
    const listing = listings.resolve({
      ticker: r[ticker],
      symbol: r[si],
      name: r[ni],
      sourceSecurityNumber: r[number],
      currency: r[ci],
      exchange: r[exchange],
    });
    if (!listing) {
      skipped++;
      continue;
    }
    const { symbol } = listing;
    const opening = readDay(r[opened]);
    if (opening && openedOn && openedOn !== opening) throw Error('נמצאו תאריכי פתיחת תיק שונים');
    openedOn = opening || openedOn;
    if (!map.has(symbol))
      map.set(symbol, {
        symbol,
        name: '',
        qty: 0,
        avg: 0,
        price: 0,
        history: [],
        priceDate: '',
        buys: [],
        sold: 0,
      });
    const x = map.get(symbol);
    Object.assign(x, listing);
    if (r[ni]) x.name = r[ni].trim().replace(/^'(?=[=+@\-\t\r\n])/, '');
    if (r[pi]) {
      x.price = numeric(r[pi]);
      x.priceDate = String(r[di] || '').trim();
    }
    const qty = numeric(r[qi]),
      avg = numeric(r[ai]),
      type = String(r[ti] || '')
        .trim()
        .toUpperCase();
    if (type === 'SELL') {
      x.sold += qty;
      continue;
    }
    const purchaseDate = readDay(r[buy]);
    if (qty) x.buys.push({ qty, avg, purchaseDate });
    else {
      x.purchaseDate = purchaseDate;
      x.avg = avg;
    }
    if (r[lots]) x.details = JSON.parse(r[lots]);
  }
  const items = [...map.values()].map(({ buys, sold, details, ...x }) => {
    if (buys.length) Object.assign(x, purchaseSummary(buys));
    // A net sale does not identify which lots are still held.
    if (sold) {
      x.qty = Math.max(0, x.qty - sold);
      x.lots = [];
      if (!x.qty || buys.length > 1) x.purchaseDate = '';
      if (!x.qty) x.avg = 0;
    }
    if (details) restoreLots(x, details);
    return x;
  });
  if (!items.length) throw Error('לא נמצאו סימולים תקינים');
  return {
    items,
    openedOn,
    columns: { qty: qi >= 0, avg: ai >= 0, price: pi >= 0 },
    skipped,
    sourceDate: items.find((x) => x.priceDate)?.priceDate || '',
  };
}
function mergePortfolioCsv(portfolio, parsed, clearQuote) {
  if (parsed.openedOn) portfolio.openedOn = parsed.openedOn;
  for (const x of parsed.items) {
    const old = portfolio.items.find((y) => y.symbol === x.symbol);
    if (!old) {
      portfolio.items.push(x);
      continue;
    }
    if (x.name) old.name = x.name;
    if (x.sourceSecurityNumber) old.sourceSecurityNumber = x.sourceSecurityNumber;
    if (x.market && (!old.currency || old.currency === x.currency)) old.market = x.market;
    if (!old.currency && x.currency) old.currency = x.currency;
    const scale =
      x.currency === 'ILS' && old.currency === 'ILA'
        ? 100
        : x.currency === 'ILA' && old.currency === 'ILS'
          ? 0.01
          : 1;
    if (x.lots?.length) old.lots = x.lots.map((l) => ({ ...l, avg: l.avg * scale }));
    else if (
      (parsed.columns.qty && old.qty !== x.qty) ||
      (parsed.columns.avg && old.avg !== x.avg * scale) ||
      x.purchaseDate
    )
      old.lots = [];
    if (x.purchaseDate || x.lots?.length) old.purchaseDate = x.purchaseDate;
    if (parsed.columns.qty && !x.qty && old.qty && !x.purchaseDate) old.purchaseDate = '';
    if (parsed.columns.qty) old.qty = x.qty;
    if (parsed.columns.avg) old.avg = x.avg * scale;
    if (parsed.columns.price && !old.quoteTime) {
      old.price = x.price * scale;
      old.priceDate = x.priceDate;
      clearQuote(old);
    }
  }
}
function portfolioSnapshot(p) {
  if (p.kind === 'watchlist') return watchlistIO.snapshot(p);
  return {
    format: 'financial-center-portfolio',
    version: 1,
    name: p.name,
    kind: p.kind,
    openedOn: p.openedOn || '',
    asOf: calendarDay(),
    alerts: (p.alerts || []).map(({ symbol, direction, target }) => ({ symbol, direction, target })),
    items: p.items.map((x) => ({
      symbol: x.symbol,
      name: x.name || '',
      currency: valuation.unit(x),
      market: x.market || '',
      ...(x.listingAlias ? { listingAlias: x.listingAlias } : {}),
      qty: Number(x.qty) || 0,
      avg: Number(x.avg) || 0,
      price: Number(x.price) || 0,
      priceDate: x.quoteSessionDate || x.priceDate || '',
      purchaseDate: x.purchaseDate || '',
      lots: x.lots || [],
      sourceSecurityNumber: listings.localNumber(x),
      history: !x.historySource || x.historySource === 'manual' ? x.history || [] : [],
    })),
  };
}
function portfolioCsv(portfolio) {
  if (portfolio.kind === 'watchlist') return watchlistIO.csv(portfolio);
  const snapshot = portfolioSnapshot(portfolio);
  const rows = [
    [
      'Symbol',
      'Security Name',
      'Security Number',
      'Quantity',
      'Average Cost',
      'Current Price',
      'Currency',
      'Price Date',
      'Purchase Date',
      'Portfolio Open Date',
      'Market Value',
      'Value Currency',
      'Profit/Loss',
      'Profit/Loss %',
      'Purchase Lots',
      'Exchange',
    ],
  ];
  for (const x of snapshot.items) {
    const held = snapshot.kind !== 'watchlist' && x.qty > 0 && x.price > 0,
      unit = x.currency === 'ILA' ? 'ILS' : x.currency;
    const scale = x.currency === 'ILA' ? 100 : 1;
    const market = held ? (x.qty * x.price) / scale : '',
      gain = held && x.avg > 0;
    rows.push([
      x.listingAlias || x.symbol,
      x.name,
      x.sourceSecurityNumber,
      x.qty,
      x.avg,
      x.price,
      x.currency,
      x.priceDate,
      x.purchaseDate,
      snapshot.openedOn,
      market,
      unit,
      gain ? (x.qty * (x.price - x.avg)) / scale : '',
      gain ? ((x.price - x.avg) / x.avg) * 100 : '',
      x.lots.length ? JSON.stringify(x.lots) : '',
      x.market || '',
    ]);
  }
  return csvDocument(rows);
}
function csvDocument(rows) {
  function field(value) {
    let s = String(value);
    if (typeof value === 'string' && /^\s*[=+@\-\t\r\n]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
  }
  return '\uFEFF' + rows.map((r) => r.map(field).join(',')).join('\r\n') + '\r\n';
}
