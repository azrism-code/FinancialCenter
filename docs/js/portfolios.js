function portfolioDialog(edit = false) {
  const current = currentPortfolio();
  $('#modal').innerHTML = /* HTML */ `<div class="dialog">
    <div role="dialog" aria-modal="true" aria-label="${edit ? 'עריכת תיק' : 'תיק חדש'}">
      <h2>${edit ? 'עריכת תיק' : 'תיק חדש'}</h2>
      <form id="portfolioForm">
        <label>שם התיק / הברוקר</label
        ><input
          name="name"
          maxlength="40"
          required
          value="${edit ? esc(current.name) : ''}"
          placeholder="למשל: התיק של אמא"
        /><label for="openedOn">תאריך פתיחת התיק (רשות)</label
        ><input
          type="date"
          id="openedOn"
          name="openedOn"
          max="${calendarDay()}"
          value="${edit ? esc(current.openedOn) : ''}"
        /><label>סוג</label
        ><select name="kind">
          <option value="investment" ${!edit || current.kind !== 'watchlist' ? 'selected' : ''}>
            תיק השקעות
          </option>
          <option value="watchlist" ${edit && current.kind === 'watchlist' ? 'selected' : ''}>
            רשימת מעקב
          </option>
        </select>
        <div class="actions">
          <button type="button" class="btn" id="cancelPortfolio">ביטול</button
          >${edit && book.portfolios.length > 1 ? '<button type="button" class="btn danger" id="deletePortfolio">מחק תיק</button>' : ''}<button
            class="btn primary"
          >
            שמירה
          </button>
        </div>
      </form>
    </div>
  </div>`;
  $('#cancelPortfolio').onclick = close;
  $('#deletePortfolio')?.addEventListener('click', () => {
    if (!confirm(`למחוק את התיק ${current.name} וכל המניות וההתראות שלו?`)) return;
    book.portfolios = book.portfolios.filter((x) => x.id !== current.id);
    book.activePortfolioId = book.portfolios[0].id;
    state = currentPortfolio();
    selected = null;
    stopReorder();
    tab = 'dashboard';
    save();
    close();
    render();
  });
  $('#portfolioForm').onsubmit = (e) => {
    e.preventDefault();
    const form = new FormData(e.target),
      name = String(form.get('name')).trim(),
      kind = form.get('kind') === 'watchlist' ? 'watchlist' : 'investment';
    if (!name) return;
    const openedOn = form.get('openedOn');
    if (edit) {
      current.name = name;
      current.kind = kind;
      current.openedOn = openedOn;
    } else {
      const next = makePortfolio(name, [], [], kind);
      next.openedOn = openedOn;
      book.portfolios.push(next);
      book.activePortfolioId = next.id;
      state = next;
      selected = null;
    }
    stopReorder();
    tab = 'dashboard';
    save();
    close();
    render();
  };
}
function instrumentCount(n) {
  return n === 1 ? 'נייר אחד' : n + ' ניירות';
}
function portfolioTile(portfolio) {
  const watch = portfolio.kind === 'watchlist',
    items = portfolio.items;
  const issues = items.filter(quoteIssue).length;
  let detail;
  if (watch) {
    const moves = items.map((x) => metric(price(x), basePrice(x, 'day'))).filter(Boolean);
    const rising = moves.filter((x) => x.money > 0).length,
      falling = moves.filter((x) => x.money < 0).length;
    detail = `<div class="tile-value"><b>${instrumentCount(items.length)}</b></div><div class="tile-foot">${moves.length ? `<span class="${directionClass(rising)}">עלו ${rising}</span> · <span class="${directionClass(-falling)}">ירדו ${falling}</span> · ללא שינוי ${moves.length - rising - falling}` : 'אין נתוני שינוי יומי'}</div>`;
  } else {
    const s = summaryOf(portfolio),
      daily = portfolioMetric('day', portfolio);
    detail = `<div class="tile-value"><b class="number">${totalDisplay(s)}</b><span class="${metricClass(daily)}">${daily ? `<bdi dir="ltr">${daily.pct > 0 ? '+' : ''}${fmt(daily.pct)}%</bdi> יומי` : 'שינוי יומי —'}</span></div>
      ${gainLine(s)}<div class="tile-foot">${s.count === 1 ? 'אחזקה אחת' : s.count + ' אחזקות'} · ${items.length - s.count} במעקב</div>`;
  }
  return `<button class="portfolio-tile" type="button" data-portfolio-id="${esc(portfolio.id)}" aria-label="פתח ${esc(portfolio.name)}">
    <div class="tile-top"><strong>${esc(portfolio.name)}${portfolio.openedOn ? `<small class="opened">נפתח ב־<bdi>${displayDay(portfolio.openedOn)}</bdi></small>` : ''}</strong><span aria-hidden="true">←</span></div>
    ${detail}${issues ? `<span class="quote-warning">⚠ ${issues === 1 ? 'בעיה בשער של נייר אחד' : 'בעיית שער ב־' + issues + ' ניירות'}</span>` : ''}</button>`;
}
// Open a draft locally. Neither the destination nor a write is controlled by the URL.
function readHoldingDraft() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has('holding')) return null;
  history.replaceState(history.state, '', location.pathname + location.search);
  const ticker = params.get('holding').trim().toUpperCase();
  const qty = Number(params.get('qty')),
    avg = Number(params.get('avg'));
  if (
    !/^[A-Z0-9^][A-Z0-9.^_-]{0,19}$/.test(ticker) ||
    ![qty, avg].every((n) => Number.isFinite(n) && n > 0 && n <= 1e12)
  )
    return null;
  return { ticker, qty, avg };
}
let draft = readHoldingDraft();
function draftBanner() {
  if (!draft) return '';
  return /* HTML */ `<aside class="card draft-banner" role="status">
    <div>
      בחר תיק השקעות להוספת <bdi dir="ltr">${esc(draft.ticker)}</bdi>. הנתונים יישמרו רק אחרי לחיצה על שמירה.
    </div>
    <button type="button" id="cancelDraft" class="btn">ביטול</button>
  </aside>`;
}
window.addEventListener('hashchange', () => {
  const next = readHoldingDraft();
  if (!next || $('#modal').children.length) return;
  draft = next;
  stopReorder();
  tab = 'dashboard';
  render();
  window.scrollTo(0, 0);
});
function dashboard() {
  if (!remoteReady)
    return '<section class="card"><h2>כל התיקים</h2><p class="note">יש להתחבר כדי לראות את התיקים.</p></section>';
  const investments = book.portfolios.filter((x) => x.kind !== 'watchlist'),
    watchlists = book.portfolios.filter((x) => x.kind === 'watchlist');
  return `<div class="portfolio-groups">${draftBanner()}<section class="portfolio-group">
    <div class="group-heading"><div class="order-title"><h2>תיקי השקעות</h2><button type="button" class="btn order-toggle" id="orderPortfolios" aria-pressed="${reorderMode}">${reorderMode ? 'סיום סידור' : 'סידור תיקים'}</button></div>${reorderMode ? '' : currencyPicker()}</div>
    ${portfolioGroup(investments, 'investment')}${reorderMode ? '' : conversionNote(investments)}</section>
    <section class="portfolio-group"><h2>רשימות מעקב</h2>${portfolioGroup(watchlists, 'watchlist')}</section>
    ${quoteNotice()}</div>`;
}
function overview() {
  const watch = state.kind === 'watchlist';
  const nav = /* HTML */ `<div class="dashboard-nav">
    <button type="button" class="btn" id="backToDashboard">→ כל התיקים</button
    ><strong
      >${esc(state.name)}${state.openedOn ? `<small class="opened">נפתח ב־<bdi>${displayDay(state.openedOn)}</bdi></small>` : ''}</strong
    >${watch ? '' : currencyPicker()}
  </div>`;
  if (watch) return nav + watchlistActions() + quoteNotice() + basicList();
  const s = summaryOf(state),
    m = portfolioMetric(period),
    series = portfolioSeries();
  const noIntraday = period === 'day' && state.items.some((x) => holding(x) && valuation.unit(x) === 'ILA');
  const chartBody = noIntraday
    ? '<p class="note">לניירות בת״א זמינות סגירות יומיות. בחר שבוע או תקופה ארוכה יותר לגרף התיק.</p>'
    : lineChart(series, 'שווי תיק ב־' + portfolioCurrency(), 0);
  return `${nav}<div class="grid"><section class="card wide dashboard">
    <div class="dashboard-top"><div><label>שווי אחזקות</label><strong class="number">${totalDisplay(s)}</strong></div>${gainLine(s)}</div>
    ${conversionNote([state])}
    ${periodButtons()}
    ${period !== 'all' ? `<div class="period-return"><span>שינוי ${period === 'day' ? 'יומי' : 'לתקופה'}</span><b class="${metricClass(m)}">${changePair(m)}</b></div>` : ''}
    ${s.count && s.amount !== null ? chartBody : ''}
    <p class="note">הרווח המצטבר מחושב לפי עלות האחזקות הנוכחיות, ללא מכירות, עמלות ודיבידנדים. הגרף מבוסס על הכמויות הנוכחיות.</p>
    ${quoteNotice()}</section>${basicList()}</div>`;
}
