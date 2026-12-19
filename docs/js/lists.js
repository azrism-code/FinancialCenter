function sortableValue(x) {
  return value(x) * (valuation.factor(x, portfolioCurrency(), fxRate()) ?? 0);
}
function localNumber(x) {
  if (/^\d{6,8}$/.test(x.symbol)) return String(x.symbol);
  if (['ILA', 'ILS'].includes(x.currency) && /^\d{6,8}$/.test(x.sourceSecurityNumber))
    return String(x.sourceSecurityNumber);
  return '';
}
function securityLabel(x) {
  const number = localNumber(x);
  const local = number || /\.TA$/i.test(x.symbol);
  const name = (x.name || '').trim();
  if (local && name && name !== number && name !== x.symbol)
    return { primary: name, secondary: number || x.symbol };
  return { primary: x.symbol, secondary: name === x.symbol ? '' : name };
}
function identity(x, detail = false) {
  const { primary, secondary } = securityLabel(x),
    tag = detail ? 'h2' : 'span';
  return `<${tag} class="symbol" dir="auto">${esc(primary)}</${tag}>${secondary ? `<span class="small security-secondary" dir="auto">${esc(secondary)}</span>` : ''}`;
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
