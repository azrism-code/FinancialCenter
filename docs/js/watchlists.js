// Only public instrument fields enter or leave a watchlist. No position data is copied.
const watchlistIO = (() => {
  const symbolPattern = /^[A-Z0-9^][A-Z0-9.^_-]{0,19}$/;
  const localPattern = /^\d{6,8}$/;

  function security(record) {
    if (typeof record === 'string' || typeof record === 'number') record = { symbol: record };
    if (!record || typeof record !== 'object') return null;
    const source = String(record.sourceSecurityNumber || record.securityNumber || '').trim();
    const symbol = String(record.symbol || record.ticker || source)
      .toUpperCase()
      .trim();
    if (!symbolPattern.test(symbol) || (/^\d+$/.test(symbol) && !localPattern.test(symbol))) return null;
    const sourceSecurityNumber = localPattern.test(symbol) ? symbol : localPattern.test(source) ? source : '';
    const unit = String(record.currency || '')
      .trim()
      .toUpperCase();
    const currency = ['USD', 'ILS', 'ILA'].includes(unit) ? unit : sourceSecurityNumber ? 'ILA' : '';
    const name = String(record.name || '')
      .trim()
      .slice(0, 120);
    return {
      symbol,
      name,
      sourceSecurityNumber,
      ...(currency ? { currency } : {}),
      price: numeric(record.price),
      priceDate: String(record.quoteSessionDate || record.priceDate || '').slice(0, 32),
    };
  }

  function plan(records, current = []) {
    if (!Array.isArray(records)) throw Error('יש לבחור קובץ עם רשימת סימולים או מספרי נייר.');
    const seen = new Set();
    function remember(item) {
      const keys = [item.symbol, item.sourceSecurityNumber].filter(Boolean);
      const duplicate = keys.some((k) => seen.has(k));
      for (const key of keys) seen.add(key);
      return duplicate;
    }
    current.forEach((x) => remember(security(x) || x));
    let duplicates = 0,
      skipped = 0;
    const items = [];
    for (const record of records) {
      const item = security(record);
      if (!item) {
        skipped++;
        continue;
      }
      if (remember(item)) {
        duplicates++;
        continue;
      }
      items.push({ ...item, qty: 0, avg: 0, history: [] });
    }
    if (!items.length && !duplicates) throw Error('לא נמצאו סימולים או מספרי נייר תקינים.');
    return { items, duplicates, skipped };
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
    const sym = col('symbol', 'ticker', 'סימול', 'סימול מניה');
    const number = col(
      'security number',
      'securitynumber',
      'security_number',
      'מספר הנייר',
      'מספר נייר',
      'מספר נייר ערך',
      'מספר ני"ע',
      'מספר ני״ע',
      'מספר נייר ערך בבורסה',
    );
    if (sym < 0 && number < 0) {
      // Unlabelled lists may be pasted vertically or horizontally.
      return rows.flatMap((row) => row.flatMap((cell) => cell.split(/[\s,;\t]+/))).filter(Boolean);
    }
    const name = col('security name', 'name', 'company name', 'שם', 'שם נייר', 'שם המניה');
    const price = col('current price', 'price', 'last price', 'market price', 'שער', 'שער אחרון', 'מחיר אחרון');
    const date = col('price date', 'date', 'תאריך שער', 'תאריך');
    const currency = col('currency', 'מטבע');
    return rows.slice(1).map((row) => ({
      symbol: row[sym]?.trim(),
      sourceSecurityNumber: row[number]?.trim(),
      name: row[name]?.replace(/^'(?=[=+@\-\t\r\n])/, ''),
      price: row[price],
      currency: row[currency],
      priceDate: row[date],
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
    const rows = [['Symbol', 'Security Name', 'Security Number', 'Current Price', 'Currency', 'Price Date']];
    for (const item of snapshot(p).items) {
      rows.push([
        item.symbol,
        item.name,
        item.sourceSecurityNumber,
        item.price || '',
        item.currency || '',
        item.priceDate,
      ]);
    }
    return csvDocument(rows);
  }
  return { readText, readJson, plan, snapshot, csv };
})();
