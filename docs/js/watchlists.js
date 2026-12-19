// Only public instrument fields enter or leave a watchlist. No position data is copied.
const watchlistIO = (() => {
  function security(record) {
    if (typeof record === 'string' || typeof record === 'number') record = { symbol: record };
    if (!record || typeof record !== 'object') return null;
    const listing = listings.resolve(record);
    if (!listing) return null;
    const name = String(record.name || '')
      .trim()
      .slice(0, 120);
    return {
      ...listing,
      name,
      price: numeric(record.price),
      priceDate: String(record.quoteSessionDate || record.priceDate || '').slice(0, 32),
    };
  }

  function plan(records, current = []) {
    if (!Array.isArray(records)) throw Error('יש לבחור קובץ עם רשימת סימולים או מספרי נייר.');
    const keys = listings.keys;
    const old = new Map();
    for (const x of current) for (const k of keys(x)) old.set(k, x);
    const seen = new Set(),
      items = [],
      order = [];
    let duplicates = 0,
      skipped = 0;
    for (const record of records) {
      const item = security(record);
      if (!item) {
        skipped++;
        continue;
      }
      const ids = keys(item),
        match = ids.map((k) => old.get(k)).find(Boolean);
      const symbol = match?.symbol || item.symbol;
      if (seen.has(symbol) || ids.some((k) => seen.has(k))) {
        duplicates++;
        continue;
      }
      for (const key of ids) seen.add(key);
      seen.add(symbol);
      order.push(symbol);
      if (match) duplicates++;
      else items.push({ ...item, qty: 0, avg: 0, history: [] });
    }
    if (!order.length) throw Error('לא נמצאו סימולים תקינים. לנייר אמריקאי נדרש סימול מסחר.');
    return { items, order, duplicates, skipped };
  }

  function readText(raw) {
    const text = raw.replace(/^\uFEFF/, '').trim();
    if (!text) return [];
    const firstLine = text.split(/\r?\n/, 1)[0];
    const separator = firstLine.includes('\t')
      ? '\t'
      : firstLine.includes(';') && !firstLine.includes(',')
        ? ';'
        : ',';
    const rows = csvRows(text, separator);
    if (!rows.length) return [];
    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const col = (...keys) => headers.findIndex((h) => keys.includes(h));
    const { symbol: sym, ticker, number, exchange, currency, name, purchaseDate } = listings.columns(headers);
    if (sym < 0 && ticker < 0 && number < 0) {
      // Unlabelled lists may be pasted vertically or horizontally.
      return rows.flatMap((row) => row.flatMap((cell) => cell.split(/[\s,;\t]+/))).filter(Boolean);
    }
    const price = col('current price', 'price', 'last price', 'market price', 'שער', 'שער אחרון', 'מחיר אחרון');
    const action = col('transaction type', 'סוג עסקה', 'סוג פעולה', 'פעולה');
    const qty = col('quantity', 'shares', 'units', 'כמות');
    const avg = col('purchase price', 'average cost', 'מחיר קנייה', 'מחיר קניה');
    const lots = col('purchase lots');
    const date = col('price date', 'date', 'תאריך שער', 'תאריך');
    return rows.slice(1).map((row) => ({
      symbol: row[sym]?.trim(),
      ticker: row[ticker],
      exchange: row[exchange],
      sourceSecurityNumber: row[number]?.trim(),
      name: row[name]?.replace(/^'(?=[=+@\-\t\r\n])/, ''),
      price: row[price],
      currency: row[currency],
      priceDate: row[date],
      purchaseDate: row[purchaseDate],
      transactionType: row[action],
      qty: row[qty],
      avg: row[avg],
      lots: row[lots],
    }));
  }

  function readJson(data) {
    const records = Array.isArray(data) ? data : (data?.items ?? data?.symbols);
    if (!Array.isArray(records)) throw Error('קובץ JSON צריך להכיל רשימת סימולים או ניירות.');
    return records;
  }

  function snapshot(p) {
    return {
      format: 'financial-center-portfolio',
      version: 1,
      kind: 'watchlist',
      name: p.name,
      asOf: calendarDay(),
      openedOn: p.openedOn || '',
      items: p.items.map(security).filter(Boolean),
    };
  }

  function csv(p) {
    const rows = [
      ['Symbol', 'Security Name', 'Security Number', 'Current Price', 'Currency', 'Price Date', 'Exchange'],
    ];
    for (const item of snapshot(p).items) {
      rows.push([
        item.symbol,
        item.name,
        item.sourceSecurityNumber,
        item.price || '',
        item.currency || '',
        item.priceDate,
        item.market || '',
      ]);
    }
    return csvDocument(rows);
  }
  return { readText, readJson, plan, snapshot, csv };
})();
