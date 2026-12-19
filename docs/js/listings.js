// A broker's row number is not an exchange identifier. Only Israeli listings
// may use a local security number as their quote key or as a duplicate key.
const listings = (() => {
  const number = /^\d{6,8}$/;
  const valid = /^[A-Z0-9^][A-Z0-9.^_-]{0,19}$/;
  const clean = (v) =>
    String(v ?? '')
      .replace(/[\u200e\u200f\u202a-\u202e]/g, '')
      .trim()
      .toUpperCase();
  const compact = (v) => clean(v).replace(/[\s."״׳'_/-]+/g, '');
  function currency(value) {
    const unit = compact(value);
    if (['USD', 'US$', '$', 'דולר', 'דולראמריקאי', 'דולראמריקני'].includes(unit)) return 'USD';
    if (['ILS', 'NIS', 'שח', 'שקל', '₪'].includes(unit)) return 'ILS';
    if (['ILA', 'ILAG', 'אג', 'אגורות'].includes(unit)) return 'ILA';
    return '';
  }
  function venue(value) {
    const code = compact(value);
    if (/^(NYSE|NASDAQ|AMEX|BATS|ARCA|US$|USA$|XNYS|XNAS|NYQ$|NMS$|NGM$|NCM$|ארהב|ניויורק|נאסדק)/.test(code))
      return 'US';
    if (/^(TASE|TELAVIV|XTAE|תלאביב|תא$|ישראל|IL$)/.test(code)) return 'IL';
    return '';
  }
  function columns(headers) {
    const names = headers.map(compact);
    function find(...keys) {
      for (const key of keys) {
        const i = names.indexOf(compact(key));
        if (i >= 0) return i;
      }
      return -1;
    }
    return {
      ticker: find('ticker', 'סימול בורסה', 'סימול נייר', 'סימול מניה', 'טיקר'),
      symbol: find('symbol', 'סימול', 'סימבול', 'סמל נייר'),
      number: find(
        'Security Number',
        'מספר הנייר',
        'מספר נייר',
        'מספר נייר ערך',
        'מספר ני"ע',
        'מספר נייר ערך בבורסה',
        'מס נייר',
        'מס ני"ע',
      ),
      exchange: find(
        'exchange',
        'stock exchange',
        'market',
        'listing',
        'בורסה',
        'בורסת מסחר',
        'זירת מסחר',
        'שוק',
        'מקום מסחר',
        'ארץ מסחר',
        'מדינה',
      ),
      currency: find(
        'trading currency',
        'trade currency',
        'מטבע מסחר',
        'מטבע הנייר',
        'מטבע נייר',
        'מטבע שער',
        'currency',
        'מטבע',
      ),
      name: find('security name', 'company name', 'name', 'שם נייר', 'שם הנייר', 'שם המניה', 'שם ני"ע', 'שם'),
    };
  }
  function resolve(record) {
    const exchange = venue(record.exchange) || venue(record.market);
    const unit = currency(record.currency);
    const source = clean(record.sourceSecurityNumber || record.securityNumber);
    const name = clean(record.name);
    const raw = [record.ticker, record.symbol].map(clean).filter(Boolean);
    let symbol = raw.find((s) => valid.test(s) && /[A-Z]/.test(s)) || raw.find((s) => number.test(s)) || source;
    // Some broker files supply only the ADR name and an internal number.
    const xpeng = /^(XPENG|אקספנג)(?:\s+(?:INC\.?|ADR|ADS|CLASS A|\(XPEV\)|XPEV))*$/.test(name);
    if (
      xpeng &&
      (!symbol || number.test(symbol)) &&
      exchange !== 'IL' &&
      (!record.exchange || exchange === 'US')
    )
      symbol = 'XPEV';
    if (!valid.test(symbol) || (/^\d+$/.test(symbol) && !number.test(symbol))) return null;
    const numeric = number.test(symbol);
    const telAviv = /\.TA$/.test(symbol);
    const us = exchange === 'US' || (!exchange && !telAviv && (unit === 'USD' || symbol === 'XPEV'));
    // A numeric US broker reference cannot be looked up as a Tel Aviv instrument.
    if (us && numeric) return null;
    const local = !us && (numeric || telAviv || exchange === 'IL' || unit === 'ILS' || unit === 'ILA');
    const id = local ? (numeric ? symbol : number.test(source) ? source : '') : '';
    if (local && !numeric && !telAviv && venue(record.exchange) === 'IL' && id) symbol = id;
    const listing = local ? 'IL' : us || /^[A-Z][A-Z0-9-]*$/.test(symbol) ? 'US' : '';
    const result = { symbol, sourceSecurityNumber: id };
    if (listing) result.market = listing;
    if (local) result.currency = unit === 'ILS' ? 'ILS' : 'ILA';
    else if (us || source) result.currency = 'USD';
    return result;
  }
  function localNumber(x) {
    if (x.market === 'US' || x.currency === 'USD') return '';
    if (number.test(x.symbol)) return String(x.symbol);
    return (x.market === 'IL' || ['ILA', 'ILS'].includes(x.currency) || /\.TA$/i.test(x.symbol)) &&
      number.test(x.sourceSecurityNumber)
      ? String(x.sourceSecurityNumber)
      : '';
  }
  function repair(portfolio) {
    let changed = false;
    for (const x of portfolio.items) {
      if (x.market === 'IL' || /\.TA$/i.test(x.symbol)) continue;
      const oldSymbol = x.symbol;
      const hasNumber = number.test(x.sourceSecurityNumber) || number.test(oldSymbol);
      if (!hasNumber) continue;
      const ticker = clean(x.symbol);
      const oldDefault =
        portfolio.kind === 'watchlist' &&
        x.currency === 'ILA' &&
        /^[A-Z][A-Z0-9-]*$/.test(ticker) &&
        !/[\u0590-\u05ff]/.test(x.name || '') &&
        !/^TASE/.test(x.quoteSource || '');
      const explicitUS =
        x.market === 'US' ||
        venue(x.exchange) === 'US' ||
        x.currency === 'USD' ||
        ticker === 'XPEV' ||
        !x.currency;
      const result = resolve({ ...x, currency: oldDefault ? 'USD' : x.currency });
      if (!result || result.market !== 'US' || (!explicitUS && !oldDefault && result.symbol === oldSymbol))
        continue;
      if (result.symbol !== oldSymbol && portfolio.items.some((y) => y.symbol === result.symbol)) continue;
      if (x.currency !== 'USD' || /^TASE/.test(x.quoteSource || '') || /^TASE/.test(x.historySource || '')) {
        if (/^TASE/.test(x.quoteSource || '') || x.currency === 'ILA') {
          x.price = 0;
          x.priceDate = '';
        }
        for (const key of Object.keys(x)) {
          if (
            key.startsWith('quote') ||
            key.startsWith('intraday') ||
            (key.startsWith('history') && x.historySource !== 'manual') ||
            [
              'extended',
              'prevClose',
              'dayChange',
              'marketOpen',
              'marketHigh',
              'marketLow',
              'marketVolume',
              'exchangeTimezone',
            ].includes(key)
          )
            delete x[key];
        }
        x.history ??= [];
      }
      Object.assign(x, result, { currency: 'USD' });
      for (const a of portfolio.alerts || []) if (a.symbol === oldSymbol) a.symbol = x.symbol;
      changed = true;
    }
    return changed;
  }
  return { columns, resolve, localNumber, repair, currency };
})();
