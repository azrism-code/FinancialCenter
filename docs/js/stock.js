function dataRow(label, result, m) {
  return `<div class="row"><span>${label}</span><b class="number ${metricClass(m)}">${result}</b></div>`;
}
function compactNumber(n) {
  return Number.isFinite(n)
    ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(n)
    : '—';
}
function stockStatistics(x) {
  const dates = x.historyDates || [],
    limit = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10),
    low = (x.historyLow || []).filter((v, i) => dates[i] >= limit && Number(v) > 0),
    high = (x.historyHigh || []).filter((v, i) => dates[i] >= limit && Number(v) > 0),
    three = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10),
    vol = (x.historyVolume || []).filter((v, i) => dates[i] >= three && Number(v) > 0);
  return /* HTML */ `<section class="card wide">
    <h2>נתוני שוק</h2>
    ${dataRow('סגירה קודמת', basePrice(x, 'day') ? stockMoney(x, x.prevClose) : '—')}${dataRow('פתיחה', x.marketOpen ? stockMoney(x, x.marketOpen) : '—')}${dataRow('טווח יומי', x.marketLow > 0 && x.marketHigh > 0 ? stockMoney(x, x.marketLow) + ' – ' + stockMoney(x, x.marketHigh) : '—')}${dataRow('טווח 52 שבועות', low.length && high.length ? stockMoney(x, Math.min(...low)) + ' – ' + stockMoney(x, Math.max(...high)) : '—')}${dataRow('נפח מסחר', compactNumber(x.marketVolume))}${dataRow('נפח ממוצע · 3 חודשים', vol.length >= 20 ? compactNumber(vol.reduce((a, b) => a + b, 0) / vol.length) : '—')}
    <p class="note">
      נתוני היום מ־${esc(x.quoteSource || 'שער שמור')}. טווח 52 השבועות והנפח הממוצע מחושבים מהיסטוריית סוף יום
      כאשר היא זמינה.
    </p>
  </section>`;
}
function holdingChange(x) {
  const m = metric(value(x), Number(x.qty) * basePrice(x, 'day'));
  return dataRow(
    x.quoteSource === 'TASE Maya' ? 'שינוי בשער האחרון באחזקה' : 'שינוי יומי באחזקה',
    metricText(m, x),
    m,
  );
}
function displayDay(day) {
  return esc(day.split('-').reverse().join('/'));
}
function purchaseInfo(x, details = false) {
  const multi = x.lots?.length > 1;
  let result = '';
  if (x.purchaseDate) {
    const days = (Date.parse(calendarDay()) - Date.parse(x.purchaseDate)) / 86400000;
    result =
      dataRow(multi ? 'קנייה ראשונה' : 'תאריך קנייה', displayDay(x.purchaseDate)) +
      dataRow(
        'משך אחזקה',
        `<span dir="rtl">${days === 0 ? 'היום' : days === 1 ? 'יום אחד' : fmt(days, 0) + ' ימים'}</span>`,
      );
  }
  if (multi && details)
    result += x.lots
      .map((l) =>
        dataRow(
          l.purchaseDate ? displayDay(l.purchaseDate) : 'ללא תאריך',
          `${l.qty} × ${l.avg ? holdingMoney(x, l.avg, 2) : '—'}`,
        ),
      )
      .join('');
  return result;
}
function stockHoldings(x) {
  if (state.kind === 'watchlist' || !holding(x))
    return '<section class="card wide"><div class="empty">המניה במעקב. הוסף כמות ומחיר קנייה כדי לראות את האחזקה.</div></section>';
  const basis = Number(x.qty) * Number(x.avg),
    gain = metric(value(x), basis);
  return `<section class="card wide"><h2>האחזקה שלי</h2>
    ${dataRow('כמות', fmt(x.qty, 4))}
    ${purchaseInfo(x, true)}
    ${dataRow('עלות ממוצעת למניה', x.avg ? holdingMoney(x, x.avg, 2) : '—')}
    ${dataRow('עלות כוללת', basis ? holdingMoney(x, basis) : '—')}
    ${dataRow('שווי נוכחי', price(x) ? holdingMoney(x, value(x)) : '—')}
    ${holdingChange(x)}
    ${dataRow('רווח / הפסד לא ממומש', gain ? changePair(gain, x) : '—', gain)}
    <p class="note">עלות ממוצעת וכמות נוכחית, ללא עמלות, דיבידנדים ומכירות קודמות.</p></section>`;
}
function extendedMetric(x) {
  const e = x.extended,
    zone = 'America/New_York';
  if (
    !$('#showExtended').checked ||
    !e ||
    valuation.unit(x) !== 'USD' ||
    x.quoteSource !== 'Yahoo' ||
    e.source !== x.quoteSource ||
    x.quoteKind !== 'close' ||
    x.intradayError ||
    quoteIssue(x) ||
    !Number.isFinite(e.price) ||
    !Number.isFinite(e.time) ||
    !(e.time > x.quoteTime) ||
    e.time > Date.now() ||
    Date.now() - e.time > 4 * 86400000 ||
    (x.exchangeTimezone && x.exchangeTimezone !== zone) ||
    (x.intradaySource && x.intradaySource !== e.source) ||
    (x.intradaySessionDate && x.intradaySessionDate !== x.quoteSessionDate)
  )
    return null;
  const date = calendarDay(e.time, zone),
    regular = x.quoteSessionDate || calendarDay(x.quoteTime, zone);
  const today = calendarDay(Date.now(), zone);
  if (e.kind === 'pre' ? date <= regular || date !== today : e.kind !== 'post' || date !== regular) return null;
  // Do not carry an old extended quote into a new regular trading day.
  if (today > regular) {
    const weekday = new Date(today).getUTCDay();
    const time = new Date().toLocaleTimeString('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    if (weekday > 0 && weekday < 6 && time >= '09:30') return null;
  }
  const m = metric(e.price, price(x));
  if (!m) return null;
  return {
    label: e.kind === 'pre' ? 'מסחר מוקדם' : 'מסחר מאוחר',
    pct: (m.pct > 0 ? '+' : '') + fmt(m.pct) + '%',
    style: metricClass(m),
  };
}
function extendedBadge(x) {
  const m = extendedMetric(x);
  if (!m) return '';
  const title = m.label + ' · ' + stockMoney(x, x.extended.price) + ' · ' + m.pct;
  const icon =
    x.extended.kind === 'pre'
      ? '<path d="M2 17h20M6 14a6 6 0 0 1 12 0M12 3v2M4 6l2 2M20 6l-2 2M6 20h12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>'
      : '<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z" fill="currentColor"/>';
  return `<span role="img" class="extended-change ${m.style}" aria-label="${title}" title="${title}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${m.pct}</span>`;
}
function extendedQuote(x) {
  const m = extendedMetric(x);
  if (!m) return '';
  const e = x.extended;
  return `<p class="note">${m.label} · <b dir="ltr">${stockMoney(x, e.price)} <span class="extended-detail ${m.style}">(${m.pct})</span></b> · ${new Date(e.time).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>`;
}
function stockSummary(x) {
  const daily = metric(price(x), basePrice(x, 'day'));
  return /* HTML */ `<section class="card wide stock-hero">
      <div class="stock-price">
        <strong class="number">${price(x) ? stockMoney(x, price(x)) : '—'}</strong
        ><span class="${metricClass(daily)}"
          >${metricText(daily, x)} ${x.quoteSource === 'TASE Maya' ? 'בשער האחרון' : 'היום'}</span
        >
      </div>
      <p class="note">
        ${esc(quoteStamp(x))} · ${esc(x.currency === 'ILA' ? 'אגורות' : x.currency || 'מטבע לא ידוע')}
      </p>
      ${extendedQuote(x)}${periodButtons()}
      <div class="stock-period">
        <strong class="${metricClass(metric(price(x), basePrice(x, period)))}"
          >${metricText(metric(price(x), basePrice(x, period)), x)}</strong
        ><span class="small">${period === 'all' ? 'מול עלות ממוצעת' : periods[period]}</span>
      </div>
      <h3>גרף מחירים</h3>
      ${chart(x)}
      <p class="note">
        ${period === 'day' && x.quoteSource === 'TASE Maya' ? 'קרן נאמנות · שער פדיון יומי, ללא מסחר תוך יומי' : period === 'day' && x.quoteSource === 'TASE' ? 'בורסת ת״א · גרף סגירות יומי; השער הראשי מושהה' : period === 'day' ? `מסחר רגיל · ${esc(x.intradaySessionDate || '')} · שעות ${esc(x.exchangeTimezone || 'הבורסה')} · ${esc(x.intradaySource || '')}` : x.historySource ? `מחירי סגירה יומיים · ${esc(x.historySource)}` : 'גרף יופיע לאחר טעינת היסטוריה.'}
      </p>
    </section>
    ${state.kind !== 'watchlist' && holding(x) ? `<section class="card wide"><h2>האחזקה שלי</h2>${dataRow('שווי אחזקה', holdingMoney(x, value(x)))}${holdingChange(x)}${purchaseInfo(x)}</section>` : x.purchaseDate ? `<section class="card wide">${dataRow('תאריך קנייה', displayDay(x.purchaseDate))}</section>` : ''}`;
}
function stockAnalysis(x) {
  return `<section class="card wide"><h2>ניתוח מחירים</h2>${technical(x)}<p class="note">חישוב טכני פשוט על בסיס סגירות; אין המלצות אנליסטים או מחירי יעד מאומתים.</p></section>`;
}
function stockSources(x) {
  if (listings.localNumber(x) || x.quoteSource === 'TASE' || x.quoteSource === 'TASE Maya')
    return /* HTML */ `<section class="card wide">
      <h2>מקור הנייר</h2>
      <p class="note">שערי מניות וקרנות סל מוצגים באתר הבורסה, ושערי קרנות נאמנות מתפרסמים במאיה.</p>
      <div class="source-links">
        <a
          href="${x.quoteSource === 'TASE Maya' || /^5\d{6}$/.test(x.symbol) ? 'https://maya.tase.co.il/he/funds/mutual-funds/' : 'https://market.tase.co.il/he/market_data/security/'}${encodeURIComponent(x.sourceSecurityNumber || x.symbol)}"
          target="_blank"
          rel="noopener noreferrer"
          >${x.quoteSource === 'TASE Maya' || /^5\d{6}$/.test(x.symbol) ? 'דף הקרן במאיה' : 'דף הנייר בבורסה'}
          ↗</a
        >
      </div>
    </section>`;
  const root = 'https://finance.yahoo.com/quote/' + encodeURIComponent(x.listingAlias || x.symbol) + '/';
  return /* HTML */ `<section class="card wide">
    <h2>חדשות ודוחות</h2>
    <p class="note">מקורות חיצוניים לחדשות, דוחות ותחזיות. המידע אינו נשמר באפליקציה.</p>
    <div class="source-links">
      <a href="${root}news/" target="_blank" rel="noopener noreferrer">חדשות ב־Yahoo Finance ↗</a
      ><a href="${root}financials/" target="_blank" rel="noopener noreferrer">דוחות כספיים ב־Yahoo Finance ↗</a
      ><a href="${root}analysis/" target="_blank" rel="noopener noreferrer"
        >תחזיות אנליסטים ב־Yahoo Finance ↗</a
      >
    </div>
  </section>`;
}
function research() {
  let x = stock() || state.items[0];
  if (x) selected = x.symbol;
  const tabs = [
    ['summary', 'סקירה'],
    ...(state.kind === 'watchlist' ? [] : [['holdings', 'אחזקה']]),
    ['statistics', 'נתונים'],
    ['analysis', 'ניתוח'],
    ['sources', 'חדשות ודוחות'],
  ];
  if (state.kind === 'watchlist' && stockTab === 'holdings') stockTab = 'summary';
  return /* HTML */ `<div class="grid">
    <section class="card wide stock-heading">
      <div class="tools">
        <button
          class="icon-btn back-button"
          id="backToPortfolio"
          type="button"
          aria-label="חזרה לתיק"
          title="חזרה לתיק"
        >
          <svg
            viewBox="0 0 24 24"
            width="23"
            height="23"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="m14 5 7 7-7 7M21 12H3" />
          </svg>
        </button>
        <div class="stock-identity">${x ? identity(x, true) : '<h2>פרטי מניה</h2>'}</div>
        <select id="pick" aria-label="בחר מניה" style="max-width:125px">
          ${state.items.map((y) => `<option value="${esc(y.symbol)}" ${x && y.symbol === x.symbol ? 'selected' : ''}>${marketEmoji(y)}${esc(securityLabel(y).primary)}</option>`).join('')}
        </select>
      </div>
      <nav class="stock-tabs" aria-label="פרטי מניה">
        ${tabs.map(([key, label]) => `<button type="button" data-stocktab="${key}" class="${stockTab === key ? 'active' : ''}">${label}</button>`).join('')}
      </nav>
    </section>
    ${!x ? '<section class="card wide"><div class="empty">הוסף מניה כדי לפתוח פרטים.</div></section>' : { summary: stockSummary, holdings: stockHoldings, statistics: stockStatistics, analysis: stockAnalysis, sources: stockSources }[stockTab](x)}${x ? `<section class="card wide"><div class="tools">${stockTab === 'holdings' ? `<button class="btn primary" data-edit="${esc(x.symbol)}">עריכת נתונים</button>` : ''}<button class="btn" data-remove="${esc(x.symbol)}">מחיקה</button></div></section>` : ''}
  </div>`;
}
function technical(x) {
  let h = x.history || [],
    v = price(x) || h.at(-1) || 0;
  if (h.length < 3)
    return '<p class="note">נדרשים לפחות שלושה מחירי סגירה כדי לחשב רמות ראשוניות. הוסף סדרת מחירים.</p>';
  let prior = h.slice(0, -1),
    res = Math.max(...prior),
    sup = Math.min(...prior),
    last = h.at(-1),
    changes = h.slice(1).map((v, i) => Math.abs(v - h[i])),
    vol = changes.reduce((a, b) => a + b, 0) / changes.length;
  let breakout = last > res;
  return /* HTML */ `<div class="row"><span>התנגדות קודמת</span><b class="number">${money(res)}</b></div>
    <div class="row"><span>תמיכה בטווח שהוזן</span><b class="number">${money(sup)}</b></div>
    <div class="row">
      <span>מחיר סגירה אחרון</span><b class="number ${breakout ? 'positive' : ''}">${money(last)}</b>
    </div>
    <div class="row"><span>פריצה מעל שיא קודם</span><b>${breakout ? 'כן, לפי סגירות' : 'לא'}</b></div>
    <div class="row"><span>מרחק מתמיכה</span><b class="number">${fmt(((last - sup) / last) * 100, 1)}%</b></div>
    <p class="note">
      טווח סגירות בלבד; פריצה אינה מאומתת בנפח מסחר. תנודה יומית ממוצעת פשוטה: ${money(vol)}. רמת תמיכה או סטופ
      אינה מבטיחה מחיר ביצוע, ובפערי פתיחה עשויה להתבצע נמוך יותר.
    </p>`;
}
