function stockMoney(x, v) {
  const c = valuation.unit(x);
  return c === 'ILA' ? fmt(v) + ' אג׳' : money(v, c);
}
function holdingMoney(x, v, digits = 0) {
  const c = valuation.unit(x);
  return c === 'ILA' ? money(v / 100, 'ILS', digits) : money(v, c, digits);
}
function changeAmount(v, x) {
  const scale = x && valuation.unit(x) === 'ILA' ? 100 : 1;
  const format = (n) => (x ? holdingMoney(x, n) : money(n, portfolioCurrency(), 0));
  if (v && Math.abs(v) < scale / 2) return (v > 0 ? '+' : '−') + '&lt;' + format(scale);
  return (v > 0 ? '+' : '') + format(v);
}
let exchange = null,
  exchangeLoading = false;
function fxRate() {
  return valuation.validFx(exchange) ? exchange.rate : null;
}
function portfolioCurrency() {
  return book.displayCurrency === 'USD' ? 'USD' : 'ILS';
}
function summaryOf(portfolio) {
  return valuation.summary(portfolio, portfolioCurrency(), fxRate());
}
function convertedPositions() {
  return valuation.positions(state, portfolioCurrency(), fxRate());
}
function currencyPicker() {
  return /* HTML */ `<div class="currency-picker" role="group" aria-label="מטבע להצגת התיקים">
    ${['ILS', 'USD'].map((c) => `<button type="button" dir="ltr" data-currency="${c}" aria-pressed="${c === portfolioCurrency()}">${c === 'USD' ? '$ USD' : '₪ ILS'}</button>`).join('')}
  </div>`;
}
function conversionNote(portfolios) {
  const needed = portfolios.some(
    (p) =>
      p.kind !== 'watchlist' &&
      p.items.some(
        (x) =>
          holding(x) &&
          valuation.factor(x, portfolioCurrency(), null) === null &&
          valuation.factor(x, portfolioCurrency(), 1) !== null,
      ),
  );
  if (!needed) return '';
  if (!fxRate())
    return `<p class="note fx-note" role="status">${exchangeLoading ? 'טוען שער דולר…' : 'שער הדולר אינו זמין. אפשר לנסות לרענן את השערים.'}</p>`;
  const stamp = new Date(exchange.time).toLocaleString('he-IL', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jerusalem',
  });
  return `<p class="note fx-note">${exchange.cached ? '⚠ עדכון המט״ח נכשל, מוצג שער שמור · ' : ''}דולר אחד = <bdi dir="ltr">₪${fmt(exchange.rate, 4)}</bdi> · ${stamp} · השווי והעלות מחושבים לפי אותו שער, בלי השפעת שינויי מט״ח.</p>`;
}
function totalDisplay(s) {
  return s.amount === null ? '—' : money(s.amount, portfolioCurrency(), 0);
}
function changePair(m, x) {
  if (!m) return '—';
  const sign = m.money > 0 ? '+' : '';
  return `<bdi class="change-pair" dir="ltr"><span>${changeAmount(m.money, x)}</span> <span>(${sign}${fmt(m.pct)}%)</span></bdi>`;
}
function gainLine(s) {
  const m = metric(s.amount, s.cost);
  const reasons = {
    empty: 'אין אחזקות',
    price: 'חסר שער לאחזקה',
    currency: 'מטבע לא נתמך',
    cost: 'חסרה עלות קנייה',
    fx: exchangeLoading ? 'טוען שער דולר…' : 'חסר שער דולר',
  };
  return `<div class="gain-line"><span>רווח / הפסד מצטבר</span><strong class="${metricClass(m)}">${m ? changePair(m) : reasons[s.reason] || '—'}</strong></div>`;
}
function quoteIssue(x) {
  if (x.quoteError) return x.quoteError;
  if (!price(x)) return quoteStatus.startsWith('מעדכן') ? '' : 'אין שער';
  if (x.quoteTime && Date.now() - x.quoteTime > 4 * 86400000) return 'שער ישן';
  return '';
}
function quoteNotice() {
  return quoteStatus
    ? `<div class="quote-notice" role="status">${esc(quoteStatus)} <button class="btn" id="setupQuotes">הגדרת שערים</button></div>`
    : '';
}
const periods = { day: 'יום', week: 'שבוע', month: 'חודש', year: 'שנה', all: 'כללי' },
  days = { week: 7, month: 30, year: 365 };
function periodButtons() {
  return (
    '<div class="periods" role="group" aria-label="תקופה">' +
    Object.entries(periods)
      .map(
        ([key, label]) =>
          `<button type="button" data-period="${key}" class="${period === key ? 'active' : ''}">${label}</button>`,
      )
      .join('') +
    '</div>'
  );
}
function basePrice(x, p) {
  if (p === 'day')
    return Number(x.prevClose) > 0 && Number(x.quoteTime) > 0 && Date.now() - Number(x.quoteTime) < 4 * 86400000
      ? Number(x.prevClose)
      : null;
  if (p === 'all') return Number(x.avg) > 0 ? Number(x.avg) : null;
  const dates = x.historyDates || [],
    prices = x.history || [];
  if (!dates.length || dates.length !== prices.length || x.historySource !== x.quoteSource) return null;
  const target = new Date(Date.now() - days[p] * 86400000).toISOString().slice(0, 10);
  let i = -1;
  for (let j = 0; j < dates.length; j++) if (String(dates[j]).slice(0, 10) <= target) i = j;
  return i >= 0 && Date.parse(target) - Date.parse(String(dates[i]).slice(0, 10)) <= 7 * 86400000
    ? Number(prices[i])
    : null;
}
function metric(current, baseline) {
  if (!(baseline > 0) || !(current > 0)) return null;
  const diff = current - baseline;
  return Math.abs(diff) < Number.EPSILON * baseline * 8
    ? { money: 0, pct: 0 }
    : { money: diff, pct: (diff / baseline) * 100 };
}
function metricText(m, x) {
  if (!m) return '—';
  return changeMode === 'money' ? changeAmount(m.money, x) : (m.pct > 0 ? '+' : '') + fmt(m.pct) + '%';
}
function directionClass(n) {
  return n > 0 ? 'positive' : n < 0 ? 'negative' : 'neutral';
}
function metricClass(m) {
  return directionClass(m?.money);
}
function quoteStamp(x) {
  if (x.quoteSource === 'TASE' && x.quoteSessionDate)
    return `בורסת ת״א · ${new Date(x.quoteTime).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })} · ${x.quoteKind === 'delayed' ? 'מושהה' : 'סגירה'}${x.quoteError ? ' · עדכון נכשל' : ''}`;
  if (x.quoteSource === 'TASE Maya' && x.quoteSessionDate)
    return `מאיה · שער פדיון ל־${new Date(x.quoteSessionDate + 'T12:00:00Z').toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' })}${x.quoteError ? ' · עדכון נכשל' : ''}`;
  if (!x.quoteTime || !Number.isFinite(Number(x.quoteTime)))
    return 'שער שמור · ' + (x.priceDate || 'ללא תאריך') + (x.quoteError ? ' · ' + x.quoteError : '');
  const d = new Date(Number(x.quoteTime)).toLocaleString('he-IL', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${x.quoteSource || ''} · ${d} · ${x.quoteKind === 'close' ? 'סגירה' : x.quoteKind === 'reference' ? 'שער מחושב' : 'מסחר'}${x.quoteError ? ' · עדכון נכשל' : x.quoteFallback ? ' · גיבוי' : ''}`;
}
function portfolioMetric(p, portfolio = state) {
  const summary = summaryOf(portfolio);
  if (summary.amount === null) return null;
  if (p === 'all') return metric(summary.amount, summary.cost);
  const rows = valuation.positions(portfolio, portfolioCurrency(), fxRate());
  if (p === 'day' && new Set(rows.map((r) => r.item.quoteSessionDate)).size > 1) return null;
  let baseline = 0;
  for (const { item, weight } of rows) {
    const v = basePrice(item, p);
    if (!(v > 0)) return null;
    baseline += v * weight;
  }
  return metric(summary.amount, baseline);
}
