function editor(symbol, pending = null) {
  let x = state.items.find((y) => y.symbol === symbol) || {},
    verified = null,
    requestId = 0,
    searchTimer;
  $('#modal').innerHTML = /* HTML */ `<div class="dialog">
    <div role="dialog" aria-modal="true" aria-label="${symbol ? 'עריכת מניה' : 'הוספת מניה'}">
      <h2>${symbol ? 'עריכת מניה' : 'הוספת מניה'} · ${esc(state.name)}</h2>
      <form id="editform" class="form">
        ${symbol ? `<div><label>סימול</label><input name="symbol" value="${esc(x.symbol)}" readonly></div>` : `<div class="lookup-field"><label for="stockSearch">חפש לפי שם חברה או סימול *</label><div class="lookup-input"><input id="stockSearch" autocomplete="off" placeholder="למשל Apple או AAPL" required><button type="button" class="btn" id="checkSymbol">חפש</button></div><div id="stockResults" class="lookup-results" role="listbox"></div><div id="stockLookupStatus" class="note" role="status">בחר מניה מהרשימה כדי להמשיך.</div></div>`}
        <div>
          <label>שם ${symbol ? '(רשות)' : 'המניה'}</label
          ><input name="name" value="${esc(x.name || '')}" ${symbol ? '' : 'readonly'} />
        </div>
        <div>
          <label>כמות מוחזקת</label
          ><input name="qty" type="number" min="0" step="any" value="${esc(x.qty || '')}" />
        </div>
        <div>
          <label>מחיר קנייה ממוצע (לפי מטבע הנייר; בנייר ישראלי באגורות)</label
          ><input name="avg" type="number" min="0" step="any" value="${esc(x.avg || '')}" />
        </div>
        <div>
          <label for="purchaseDate">תאריך קנייה (רשות)</label
          ><input
            id="purchaseDate"
            type="date"
            name="purchaseDate"
            value="${esc(x.purchaseDate)}"
            max="${calendarDay()}"
          />
        </div>
        <div>
          <label>מחיר אחרון שהזנת (לפי מטבע הנייר; בנייר ישראלי באגורות)</label
          ><input name="price" type="number" min="0" step="any" value="${esc(x.price || '')}" />
        </div>
        <div id="lotEditor">
          <div id="extraLots"></div>
          <div id="lotTotals" class="note"></div>
          <button type="button" id="addLot" class="btn">+ קנייה נוספת</button>
        </div>
        <div style="grid-column:1/-1">
          <label>מחירי סגירה היסטוריים, מהישן לחדש (מופרדים בפסיק)</label
          ><textarea name="history" rows="3" placeholder="100, 102, 99, 105">
${esc((x.history || []).join(', '))}</textarea>
        </div>
        <div class="actions" style="grid-column:1/-1">
          <button type="button" class="btn" id="cancel">ביטול</button
          ><button class="btn primary" id="saveStock" ${symbol ? '' : 'disabled'}>שמירה</button>
        </div>
      </form>
    </div>
  </div>`;
  const form = $('#editform');
  $('#cancel').onclick = close;
  const fields = ['qty', 'avg', 'purchaseDate'];
  const lots = () =>
    [form, ...form.querySelectorAll('.lot')].map((el) =>
      Object.fromEntries(fields.map((k) => [k, el.querySelector('[name="' + k + '"]').value])),
    );
  function updateLots() {
    const rows = lots();
    const multi = rows.length > 1;
    form.querySelector('[name="qty"]').previousElementSibling.textContent = multi
      ? 'כמות בקנייה הראשונה'
      : 'כמות מוחזקת';
    form.querySelector('[name="avg"]').previousElementSibling.textContent = multi
      ? 'מחיר ליחידה בקנייה הראשונה (בישראל באגורות)'
      : 'מחיר קנייה ממוצע (בישראל באגורות)';
    $('#lotTotals').textContent = '';
    if (!multi) return;
    try {
      const total = purchaseSummary(rows);
      $('#lotTotals').textContent =
        `סה״כ ${total.qty} יחידות · מחיר ממוצע ${total.avg ? fmt(total.avg, 4) : '—'}`;
    } catch {
      $('#lotTotals').textContent = 'יש להזין כמות חיובית לכל קנייה';
    }
  }
  function addLot(l = {}) {
    const row = document.createElement('div');
    row.className = 'lot';
    row.innerHTML = `<label>תאריך קנייה (רשות)<input name="purchaseDate" type="date" max="${calendarDay()}" value="${esc(l.purchaseDate)}"></label>
      <label>כמות<input name="qty" type="number" step="any" min="0" required value="${esc(l.qty)}"></label>
      <label>מחיר ליחידה<input name="avg" type="number" step="any" min="0" value="${esc(l.avg)}"></label>
      <button class="btn danger" type="button">הסר קנייה</button>`;
    row.querySelector('button').onclick = () => {
      row.remove();
      updateLots();
    };
    $('#extraLots').append(row);
    updateLots();
  }
  if (x.lots?.length) {
    for (const k of fields) form.elements[k].value = x.lots[0][k];
    x.lots.slice(1).forEach(addLot);
  }
  form.addEventListener('input', (e) => {
    if (fields.includes(e.target.name)) updateLots();
  });
  $('#addLot').onclick = () => {
    addLot();
    $('#extraLots').lastElementChild.scrollIntoView({ block: 'nearest' });
  };
  if (!symbol) {
    const input = $('#stockSearch'),
      results = $('#stockResults'),
      status = $('#stockLookupStatus'),
      saveButton = $('#saveStock');
    function invalidate() {
      requestId++;
      verified = null;
      saveButton.disabled = true;
      form.elements.name.value = '';
      results.replaceChildren();
    }
    async function verify(ticker) {
      const id = ++requestId;
      verified = null;
      saveButton.disabled = true;
      results.replaceChildren();
      status.textContent = `בודק את ${ticker}…`;
      try {
        const item = await window.marketQuotes.lookup({ symbol: ticker });
        if (id !== requestId || !form.isConnected) return;
        if (state.items.some((y) => y.symbol === item.symbol || localNumber(y) === item.symbol)) {
          status.textContent = 'המניה כבר קיימת בתיק הזה.';
          return;
        }
        verified = item;
        input.value = item.symbol;
        form.elements.name.value = item.name;
        saveButton.disabled = false;
        status.textContent = `אומת: ${item.symbol} · ${item.name}${item.exchange ? ' · ' + item.exchange : ''}`;
      } catch (e) {
        if (id === requestId && form.isConnected)
          status.textContent =
            e.code === 'unsupported_symbol'
              ? 'לא נמצא סימול פעיל. נסה חיפוש בשם או סימול אחר.'
              : 'האימות נכשל. נסה שוב בעוד רגע.';
      }
    }
    async function search(q, id) {
      try {
        const data = await window.marketQuotes.lookup({ q });
        if (id !== requestId || !form.isConnected) return;
        const hits = data.results || [];
        if (!hits.length) {
          if (/^[A-Z0-9^][A-Z0-9.^_-]{0,19}$/i.test(q)) {
            verify(q.toUpperCase());
            return;
          }
          status.textContent = 'לא נמצאו מניות מתאימות. נסה שם או סימול אחר.';
          return;
        }
        results.innerHTML = hits
          .map(
            (item, i) =>
              /* HTML */ `<button type="button" class="lookup-result" role="option" data-result="${i}">
                <strong dir="ltr">${marketFlag(item)}${esc(item.symbol)}</strong><span>${esc(item.name)}</span
                ><small>${esc(item.exchange || '')}</small>
              </button>`,
          )
          .join('');
        status.textContent = 'בחר תוצאה כדי לאמת את הסימול.';
        results.onclick = (e) => {
          const button = e.target.closest('[data-result]');
          if (button) verify(hits[Number(button.dataset.result)].symbol);
        };
        const exact = hits.find((item) => item.symbol.toUpperCase() === q.toUpperCase());
        if (exact) verify(exact.symbol);
      } catch (e) {
        if (id === requestId && form.isConnected)
          status.textContent = 'החיפוש אינו זמין כרגע. נסה שוב בעוד רגע.';
      }
    }
    input.oninput = () => {
      clearTimeout(searchTimer);
      invalidate();
      const q = input.value.trim(),
        id = requestId;
      if (q.length < 2) {
        status.textContent = 'הקלד לפחות שתי אותיות או ספרות.';
        return;
      }
      status.textContent = 'מחפש מניות…';
      searchTimer = setTimeout(() => search(q, id), 300);
    };
    if (pending) {
      form.elements.qty.value = pending.qty;
      form.elements.avg.value = pending.avg;
      input.value = pending.ticker;
      verify(pending.ticker);
    }
    $('#checkSymbol').onclick = () => {
      clearTimeout(searchTimer);
      invalidate();
      const q = input.value.trim(),
        id = requestId;
      if (q.length < 2) {
        status.textContent = 'הקלד לפחות שתי אותיות או ספרות.';
        return;
      }
      status.textContent = 'מחפש מניות…';
      search(q, id);
    };
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!symbol && !verified) return;
    let f = new FormData(form),
      s = symbol ? String(f.get('symbol')).toUpperCase().trim() : verified.symbol,
      h = String(f.get('history')).trim();
    let hist = h ? h.split(/[,\n;]+/).map((v) => Number(v.trim())) : [];
    if (hist.some((v) => !Number.isFinite(v) || v <= 0)) {
      alert('מחירי הסגירה חייבים להיות מספרים חיוביים');
      return;
    }
    if (!symbol && state.items.some((y) => y.symbol === s || localNumber(y) === s)) {
      alert('הסימול כבר קיים');
      return;
    }
    let item = {
      symbol: s,
      name: String(f.get('name')).trim(),
      qty: Number(f.get('qty')) || 0,
      avg: Number(f.get('avg')) || 0,
      price: Number(f.get('price')) || 0,
      currency: symbol ? x.currency : verified.currency || 'USD',
      history: hist,
    };
    const rows = lots();
    try {
      if (rows.length > 1) Object.assign(item, purchaseSummary(rows));
      else {
        item.purchaseDate = readDay(f.get('purchaseDate'));
        item.lots = [];
      }
    } catch (err) {
      alert(err.message);
      return;
    }
    if (symbol) {
      const changed = { ...x, ...item };
      if (item.price !== x.price) window.marketQuotes?.clearQuote(changed);
      if (JSON.stringify(hist) !== JSON.stringify(x.history || [])) {
        changed.historySource = 'manual';
        changed.historyFetched = 0;
        changed.historyDates = [];
      }
      state.items[state.items.findIndex((y) => y.symbol === symbol)] = changed;
    } else state.items.push(item);
    selected = s;
    save();
    close();
    render();
    if (!symbol) window.marketQuotes?.onPortfolioLoaded(KEY.slice('financial-center-firebase-'.length));
  };
}
