function sortableValue(x) {
  return value(x) * (valuation.factor(x, portfolioCurrency(), fxRate()) ?? 0);
}
const localNumber = listings.localNumber;
function securityLabel(x) {
  if (x.listingAlias) return { primary: x.listingAlias, secondary: x.name || x.symbol };
  const number = localNumber(x);
  const local = number || /\.TA$/i.test(x.symbol);
  const name = (x.name || '').trim();
  if (local && name && name !== number && name !== x.symbol)
    return { primary: name, secondary: number || x.symbol };
  return { primary: x.symbol, secondary: name === x.symbol ? '' : name };
}
function marketFlag(x) {
  const code = listings.country(x);
  if (!code) return '';
  const label = code === 'IL' ? 'בורסה בישראל' : 'בורסה בארה״ב';
  const flag =
    code === 'IL'
      ? '<path stroke="#1255ad" stroke-width="3" d="M0 3h30M0 17h30"/><path stroke="#1255ad" stroke-width="1.1" fill="none" d="M15 5.4l4 7H11zM15 14.6l4-7H11z"/>'
      : '<path stroke="#bc2440" stroke-width="1.55" d="M0 .77h30M0 3.85h30M0 6.92h30M0 10h30M0 13.08h30M0 16.15h30M0 19.23h30"/><path fill="#294481" d="M0 0h14v10.8H0z"/><path stroke="white" stroke-dasharray="1.2 1.5" d="M1 2h12M2 4.3h11M1 6.6h12M2 8.9h11"/>';
  return `<svg role="img" aria-label="${label}" class="market-flag" data-market="${code}" viewBox="0 0 30 20" width="18" height="12"><rect width="30" height="20" fill="white"/>${flag}</svg>`;
}
function marketEmoji(x) {
  return { US: '🇺🇸 ', IL: '🇮🇱 ' }[listings.country(x)] || '';
}
function identity(x, detail = false) {
  const { primary, secondary } = securityLabel(x),
    tag = detail ? 'h2' : 'span';
  return `<${tag} class="symbol" dir="auto">${marketFlag(x)}${esc(primary)}</${tag}>${secondary ? `<span class="small security-secondary" dir="auto">${esc(secondary)}</span>` : ''}`;
}
function orderButtons(index, length, label) {
  return /* HTML */ `<span class="order-buttons"
    >${[-1, 1].map((step) => `<button type="button" data-step="${step}" aria-label="${esc(label)} ${step < 0 ? 'למעלה' : 'למטה'}" ${index + step < 0 || index + step >= length ? 'disabled' : ''}>${step < 0 ? '↑' : '↓'}</button>`).join('')}</span
  >`;
}
function grip(label) {
  return `<button class="sort-handle" type="button" aria-label="שינוי סדר ${esc(label)}" title="גרירה או חצים למעלה ולמטה">☰</button>`;
}
function portfolioGroup(group, kind) {
  if (!reorderMode) return `<div class="portfolio-grid">${group.map(portfolioTile).join('')}</div>`;
  return /* HTML */ `<div class="basic-list card order-list" data-order-group="${kind}">
    ${group.map((p, i) => `<div class="basic-line reordering" data-order-id="${esc(p.id)}">${grip(p.name)}<strong>${esc(p.name)}</strong>${orderButtons(i, group.length, p.name)}</div>`).join('')}
  </div>`;
}
function basicList() {
  const isHolding = (x) => state.kind !== 'watchlist' && holding(x);
  let items = state.items.filter((x) =>
    listFilter === 'holdings' ? isHolding(x) : listFilter === 'watchlist' ? !isHolding(x) : true,
  );
  if (!reorderMode)
    items = [...items].sort((a, b) =>
      listSort === 'price'
        ? price(b) - price(a)
        : listSort === 'change'
          ? (Number(b.dayChange) || 0) - (Number(a.dayChange) || 0)
          : listSort === 'value'
            ? sortableValue(b) - sortableValue(a)
            : listSort === 'symbol'
              ? a.symbol.localeCompare(b.symbol)
              : 0,
    );
  return /* HTML */ `<section class="card wide stock-card ${reorderMode ? 'selecting' : ''}">
    <div class="list-heading">
      <h2>${esc(state.name || 'תיק השקעות')} <small>${items.length}</small></h2>
      <div class="list-actions">
        <button
          class="btn edit-sort order-toggle ${reorderMode ? 'active' : ''}"
          id="toggleReorder"
          aria-pressed="${reorderMode}"
        >
          ${reorderMode ? 'סיום סידור' : 'סידור מניות'}</button
        ><button class="btn mode-btn" id="changeMode" aria-label="שינוי תצוגת שער לאחוזים או כסף">
          ${changeMode === 'percent' ? '%' : '$'} ⇄</button
        ><button
          class="icon-btn filter-toggle"
          id="filterToggle"
          aria-expanded="${filtersOpen}"
          aria-label="סינון ומיון מניות"
          title="סינון ומיון"
        >
          ☷
        </button>
      </div>
    </div>
    <div class="basic-controls ${filtersOpen ? '' : 'collapsed'}">
      <select id="listFilter" aria-label="סינון" ${reorderMode ? 'disabled' : ''}>
        <option value="all" ${listFilter === 'all' ? 'selected' : ''}>הכול (${state.items.length})</option>
        <option value="holdings" ${listFilter === 'holdings' ? 'selected' : ''}>
          אחזקות (${state.items.filter(isHolding).length})
        </option>
        <option value="watchlist" ${listFilter === 'watchlist' ? 'selected' : ''}>
          מעקב (${state.items.filter((x) => !isHolding(x)).length})
        </option></select
      ><select id="listSort" aria-label="מיון" ${reorderMode ? 'disabled' : ''}>
        <option value="manual" ${listSort === 'manual' ? 'selected' : ''}>הסדר שלי</option>
        <option value="symbol" ${listSort === 'symbol' ? 'selected' : ''}>מיון: סימול</option>
        <option value="change" ${listSort === 'change' ? 'selected' : ''}>שינוי יומי</option>
        <option value="price" ${listSort === 'price' ? 'selected' : ''}>שער</option>
        <option value="value" ${listSort === 'value' ? 'selected' : ''}>שווי אחזקה</option>
      </select>
    </div>
    ${reorderMode && items.length ? selectionBar() : ''}
    ${
      items.length
        ? `<div class="basic-list" id="stockList">${items
            .map((x, i) => {
              const m = metric(price(x), basePrice(x, 'day'));
              return /* HTML */ `<div
                class="basic-line ${reorderMode ? 'reordering' : ''}"
                data-symbol="${esc(x.symbol)}"
                ${reorderMode ? '' : 'role="button" tabindex="0" data-open="' + esc(x.symbol) + '"'}
              >
                ${reorderMode ? stockSelector(x) + grip(securityLabel(x).primary) : ''}<span
                  class="basic-identity"
                  ><span
                    class="status-icon"
                    aria-label="${isHolding(x) ? 'אחזקה' : 'מעקב'}"
                    title="${isHolding(x) ? 'אחזקה' : 'מעקב'}"
                    >${isHolding(x) ? '◆' : '☆'}</span
                  >
                  ${identity(x)}
                  ${isHolding(x) && price(x) > 0 ? `<span class="holding-value">שווי <bdi class="number">${holdingMoney(x, value(x))}</bdi></span>` : ''}
                  ${x.listingAlias ? '<span class="quote-warning">⚠ סימול כפול בתיק</span>' : ''}
                  ${quoteIssue(x) ? `<span class="quote-warning">⚠ ${esc(quoteIssue(x))}</span>` : ''}</span
                >${reorderMode ? orderButtons(i, items.length, securityLabel(x).primary) : `<span class="row-chart">${miniChart(x)}</span>`}<span
                  class="basic-quote"
                  ><span class="last number">${x.price ? fmt(x.price) : '—'}</span
                  ><span class="change ${metricClass(m)}">${metricText(m, x)}</span>${extendedBadge(x)}</span
                >
              </div>`;
            })
            .join('')}</div>`
        : '<div class="empty">אין מניות בסינון זה.</div>'
    }
  </section>`;
}
