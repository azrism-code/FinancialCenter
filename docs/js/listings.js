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
      purchaseDate: find(
        'purchase date',
        'trade date',
        'buy date',
        'date purchased',
        'acquisition date',
        'תאריך קנייה',
        'תאריך קניה',
        'תאריך רכישה',
        'תאריך הקנייה',
        'תאריך הקניה',
        'תאריך הרכישה',
        'ת. קניה',
        'ת. קנייה',
        'ת. רכישה',
      ),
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
      name: find(
        'security name',
        'company name',
        'name',
        'שם נייר',
        'שם הנייר',
        'שם נייר ערך',
        'שם נייר הערך',
        'שם ני"ע לועזי',
        'שם המניה',
        'שם ני"ע',
        'שם',
      ),
    };
  }
  function ticker(value) {
    return clean(value)
      .replace(/^(NASDAQ|NYSE|AMEX|NYSEARCA)\s*:\s*/, '')
      .replace(/(?:\.US|\s+US(?:\s+EQUITY)?)$/, '')
      .replace(/^(BRK|BF)\.([AB])$/, '$1-$2');
  }
  function country(x) {
    const explicit = venue(x.exchange) || venue(x.market);
    if (explicit) return explicit;
    const sym = ticker(x.listingAlias || x.symbol);
    if (/\.TA$/.test(sym) || localNumber(x)) return 'IL';
    if (/\.[A-Z]+$/.test(sym)) return '';
    if (['ILS', 'ILA'].includes(currency(x.currency))) return 'IL';
    return /^[A-Z][A-Z0-9-]*$/.test(sym) ? 'US' : '';
  }
  function keys(x) {
    const region = country(x);
    const id = region === 'IL' && localNumber(x);
    const sym = ticker(x.listingAlias || x.symbol);
    return [...new Set([region + ':' + sym, ...(id ? ['IL:' + id] : [])])];
  }
  // Some broker exports place a US ticker in the security name and put
  // a numeric reference in the symbol field. Accept only a complete token.
  const usSymbols = new Set(['XPEV', 'NVDA', 'RGTI']);
  function brokerTicker(record) {
    if (
      venue(record.exchange) === 'IL' ||
      /\.TA$/i.test(record.symbol) ||
      (/^TASE/.test(record.quoteSource || '') && !usSymbols.has(clean(record.symbol)))
    )
      return '';
    const id = clean(record.sourceSecurityNumber || record.securityNumber || record.symbol);
    const us = venue(record.exchange) === 'US' || currency(record.currency) === 'USD';
    const brokerNumber = /^6\d{6,7}$/.test(id);
    const names = [record.ticker, record.symbol, record.name].map(clean);
    for (const name of names) {
      if (usSymbols.has(name)) return name;
      if (/^(XPENG|אקספנג)(?:[\s.-]+(?:INC|ADR|ADS|CLASS A))*\.?$/.test(name)) return 'XPEV';
      // A domestic fund may mention a US company or index in its name.
      if (!us && !brokerNumber && number.test(id)) continue;
      const candidates = [
        name.match(/^([A-Z][A-Z0-9.-]{0,8})\s*\(.+\)$/)?.[1],
        name.match(/^\(.+\)\s*([A-Z][A-Z0-9.-]{0,8})$/)?.[1],
        name.match(/^.+?\s*\(([A-Z][A-Z0-9.-]{0,8})\)$/)?.[1],
        name.match(/^\(([A-Z][A-Z0-9.-]{0,8})\)\s*.+$/)?.[1],
      ]
        .filter(Boolean)
        .map(ticker);
      const known = candidates.find((s) => usSymbols.has(s));
      if (known) return known;
      const eligible = candidates.filter(
        (s) =>
          /^[A-Z][A-Z0-9-]{0,5}$/.test(s) &&
          !['ADR', 'ADS', 'USD', 'ETF', 'INC', 'LTD', 'TASE', 'ILS'].includes(s),
      );
      if ((us || brokerNumber) && eligible.length === 1) return eligible[0];
    }
    return '';
  }
  function resolve(record) {
    const exchange = venue(record.exchange) || venue(record.market);
    const unit = currency(record.currency);
    const source = clean(record.sourceSecurityNumber || record.securityNumber);
    const raw = [record.listingAlias, record.ticker, record.symbol].map(ticker).filter(Boolean);
    let symbol = raw.find((s) => valid.test(s) && /[A-Z]/.test(s)) || raw.find((s) => number.test(s)) || source;
    const embedded = brokerTicker(record);
    if (embedded && (!symbol || number.test(symbol))) symbol = embedded;
    const brokerUS = embedded && symbol === embedded;
    if (!valid.test(symbol) || (/^\d+$/.test(symbol) && !number.test(symbol))) return null;
    const numeric = number.test(symbol);
    const telAviv = /\.TA$/.test(symbol);
    const us =
      brokerUS || exchange === 'US' || (!exchange && !telAviv && (unit === 'USD' || symbol === 'XPEV'));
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
      if ((x.market === 'IL' && !brokerTicker(x)) || /\.TA$/i.test(x.symbol)) continue;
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
        brokerTicker(x) ||
        !x.currency;
      const result = resolve({ ...x, currency: oldDefault ? 'USD' : x.currency });
      if (!result || result.market !== 'US' || (!explicitUS && !oldDefault && result.symbol === oldSymbol))
        continue;
      if (result.symbol !== oldSymbol && portfolio.items.some((y) => clean(y.symbol) === result.symbol)) {
        // Preserve both records when they could represent distinct purchases.
        // Use a quote alias so the broker reference never goes to TASE.
        if (x.listingAlias === result.symbol && x.market === 'US' && x.currency === 'USD') continue;
        x.listingAlias = result.symbol;
        result.symbol = oldSymbol;
      } else delete x.listingAlias;
      if (x.currency !== 'USD' || /^TASE/.test(x.quoteSource || '') || /^TASE/.test(x.historySource || '')) {
        if (/^TASE/.test(x.quoteSource || '') || ['ILA', 'ILS'].includes(x.currency)) {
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
  return { columns, resolve, localNumber, repair, currency, country, keys };
})();
