function downloadPortfolio(format) {
  if (!remoteReady || !state.items.length) return;
  const csv = format === 'csv';
  const content = csv ? portfolioCsv(state) : JSON.stringify(portfolioSnapshot(state), null, 2);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([content], { type: csv ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8' }),
  );
  link.download = state.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_') + '-' + calendarDay() + '.' + format;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
$('#exportCsv').onclick = () => downloadPortfolio('csv');
$('#exportJson').onclick = () => downloadPortfolio('json');

function watchlistActions() {
  if (!remoteReady || reorderMode) return '';
  const disabled = state.items.length ? '' : 'disabled';
  return `<div class="watch-actions" role="group" aria-label="ייבוא וייצוא רשימת מעקב">
    <button type="button" class="btn primary" id="watchImport">ייבוא</button>
    <button type="button" class="btn" id="watchCsv" ${disabled}>ייצוא CSV</button>
    <button type="button" class="btn" id="watchJson" ${disabled}>ייצוא JSON</button>
  </div>`;
}

$('#content').addEventListener('click', (e) => {
  const button = e.target.closest('.watch-actions button');
  if (!button || !remoteReady || state.kind !== 'watchlist' || tab !== 'overview') return;
  if (button.id === 'watchImport') openImport(true);
  else downloadPortfolio(button.id === 'watchCsv' ? 'csv' : 'json');
});
$('#import').onclick = () => openImport(false);

function restorePortfolio(snapshot) {
  if (book.portfolios.some((p) => p.name === snapshot.name && p.snapshotAsOf === snapshot.asOf)) {
    alert('תיק זה כבר יובא.');
    return;
  }
  const next = makePortfolio(snapshot.name, snapshot.items, snapshot.alerts, snapshot.portfolioKind);
  next.openedOn = snapshot.openedOn;
  next.snapshotAsOf = snapshot.asOf;
  next.snapshotTotalILS = snapshot.snapshotTotalILS;
  book.portfolios.push(next);
  close();
  selectPortfolio(next.id);
}

function openImport(direct) {
  if (!remoteReady) return;
  const target = state,
    watch = target.kind === 'watchlist';
  hideSettings();
  const help = watch
    ? 'בחר קובץ או הדבק סימולים. כמויות ועלויות לא ייובאו לרשימת מעקב.'
    : 'בחר קובץ או הדבק סימולים. אחרי הבחירה תוכל לבדוק את השינויים לפני השמירה.';
  $('#modal').innerHTML =
    `<div class="dialog"><div class="transfer" role="dialog" aria-modal="true" aria-labelledby="importTitle">
    <h2 id="importTitle">${watch ? 'ייבוא לרשימת מעקב' : 'ייבוא מניות'}</h2>
    <strong>${esc(target.name)}</strong>
    <p class="note">${help}</p>
    <label for="csvfile">בחירת קובץ <bdi>Excel (XLSX, XLS), CSV, TXT, JSON</bdi></label>
    <input type="file" id="csvfile" aria-label="בחירת קובץ">
    <div id="sheetChoice" hidden>
      <label for="excelSheet">גיליון לייבוא</label>
      <select id="excelSheet"></select>
    </div>
    <div id="pasteArea">
      <label for="symbols">או הדבק סימולים ומספרי נייר</label>
      <textarea id="symbols" dir="ltr" rows="4" placeholder="AAPL&#10;MSFT&#10;1104488"></textarea>
    </div>
    <div id="targetChoice" hidden>
      <label for="importTarget">איך לייבא את הרשימה?</label>
      <select id="importTarget">
        <option value="append">הוספת ניירות חדשים בלבד</option>
        <option value="merge">מיזוג תאריכי קנייה בלבד</option>
        <option value="update" hidden>הוספה ועדכון אחזקות</option>
        <option value="replace">החלפת הרשימה הקיימת</option>
        <option value="create" hidden>יצירת תיק נפרד מהקובץ</option>
      </select>
    </div>
    <div id="preview" class="note" role="status" aria-live="polite"></div>
    <div class="actions"><button class="btn" id="cancel">ביטול</button>
      <button class="btn primary" id="apply" disabled>הוסף</button>
    </div></div></div>`;
  const file = $('#csvfile'),
    paste = $('#symbols'),
    apply = $('#apply'),
    preview = $('#preview'),
    choice = $('#targetChoice'),
    dest = $('#importTarget');
  let pending = null,
    request = 0;
  $('#cancel').onclick = close;
  function reset() {
    pending = null;
    apply.disabled = true;
    apply.textContent = 'הוסף';
    preview.textContent = '';
    choice.hidden = true;
    dest.value = 'append';
    dest.onchange = null;
    for (const option of dest.options) option.hidden = ['create', 'update'].includes(option.value);
    apply.classList.remove('replace-action');
  }

  function present(raw, type) {
    reset();
    try {
      if (!raw.trim()) return;
      const data = type === 'json' ? JSON.parse(raw.replace(/^\uFEFF/, '')) : null;
      const snapshot = data?.format === 'financial-center-portfolio' && data.version === 1;
      const investmentBackup = snapshot && data.kind !== 'watchlist';
      if (snapshot) {
        dest.querySelector('[value="create"]').hidden = false;
        if (investmentBackup && !direct) dest.value = 'create';
      }
      // A complete investment backup restores a separate portfolio with its own alerts.
      const fullRestore = investmentBackup && !watch;
      const table = !watch && type === 'csv';
      const records = type === 'json' ? watchlistIO.readJson(data) : watchlistIO.readText(raw);
      const merge = dateMerge.plan(records, target.items);
      if (!snapshot && (merge.matched || merge.ambiguous.length)) dest.value = 'merge';
      dest.querySelector('[value="update"]').hidden = !table;
      for (const mode of ['append', 'replace']) dest.querySelector(`[value="${mode}"]`).hidden = fullRestore;
      choice.hidden = false;
      dest.onchange = () => {
        pending = null;
        apply.disabled = true;
        apply.classList.toggle('replace-action', dest.value === 'replace');
        try {
          if (dest.value === 'merge') {
            pending = merge;
            apply.textContent = 'עדכן תאריכים';
            apply.disabled = !merge.changes.length;
            preview.textContent = [
              'רק תאריכי קנייה יעודכנו. הרשימה, הכמויות והעלויות יישמרו.',
              `${merge.changes.length} לעדכון · ${merge.same} ללא שינוי · ${merge.unmatched} לא נמצאו בתיק`,
              merge.skipped ? `${merge.skipped} שורות ללא תאריך קנייה תקין או ללא זיהוי מתאים` : '',
              merge.ambiguous.length ? 'התאמה לא חד־משמעית, דילגנו על ' + merge.ambiguous.join(', ') : '',
              ...merge.changes.map(
                ({ item, target, day }) =>
                  `\u2066${item.symbol}\u2069 · ${target.purchaseDate ? 'מ־' + displayDay(target.purchaseDate) + ' ' : ''}ל־${displayDay(day)}`,
              ),
            ]
              .filter(Boolean)
              .join('\n');
            return;
          }
          if (dest.value === 'create') {
            pending = parsePortfolioJson(raw);
            preview.textContent = `נמצאו ${pending.items.length} ניירות בתיק ${pending.name}. ייווצר תיק חדש ללא שינוי בתיקים הקיימים.`;
            apply.textContent = 'צור תיק';
            apply.disabled = false;
            return;
          }
          const replace = dest.value === 'replace';
          const update = dest.value === 'update';
          const result = table ? parsePortfolioCsv(raw) : watchlistIO.plan(records, target.items);
          if (table) {
            const existingKeys = new Map();
            for (const x of target.items) for (const k of listings.keys(x)) existingKeys.set(k, x.symbol);
            const unique = new Map();
            for (const x of result.items) {
              const match = listings
                .keys(x)
                .map((k) => existingKeys.get(k))
                .find(Boolean);
              if (match) x.symbol = match;
              if (!unique.has(x.symbol)) unique.set(x.symbol, x);
            }
            result.items = [...unique.values()];
          }
          const order = result.order || result.items.map((x) => x.symbol);
          const desired = new Set(order);
          const desiredExisting = new Set(
            target.items.filter((x) => desired.has(x.symbol)).map((x) => x.symbol),
          );
          const existing = desiredExisting.size;
          const added = order.length - existing;
          const removed = replace ? target.items.filter((x) => !desired.has(x.symbol)) : [];
          const alerts = replace ? target.alerts.filter((a) => !desired.has(a.symbol)).length : 0;
          const notes = [];
          if (table) {
            if (update || replace)
              notes.push('כמויות, עלויות ונתונים נוספים מהטבלה יעודכנו גם בניירות קיימים.');
            else {
              result.items = result.items.filter((x) => !desiredExisting.has(x.symbol));
              if (target.items.length) result.openedOn = '';
            }
            notes.push(
              `${order.length} סימולים נקלטו, ${result.items.filter((x) => x.qty > 0).length} אחזקות. תאריכי קנייה ידועים ל־${result.items.filter((x) => x.purchaseDate).length} ניירות.`,
            );
            if (result.openedOn) notes.push('תאריך פתיחת התיק יעודכן ל־' + displayDay(result.openedOn) + '.');
          }
          notes.push(`${added} ניירות חדשים · ${existing} קיימים · ${removed.length} יוסרו`);
          const repeated = Math.max(0, (result.duplicates || 0) - existing);
          if (repeated || result.skipped)
            notes.push(
              [
                repeated ? `${repeated} כפילויות בקובץ` : '',
                result.skipped ? `${result.skipped} לא תקינים` : '',
              ]
                .filter(Boolean)
                .join(' · '),
            );
          notes.push(order.slice(0, 8).join(', ') + (order.length > 8 ? '…' : ''));
          if (removed.length) notes.push('להסרה: ' + removed.map((x) => securityLabel(x).primary).join(', '));
          if (alerts) notes.push(`גם ${alerts} התראות משויכות יימחקו.`);
          if (replace && result.skipped) notes.push('כדי להחליף את הרשימה יש לתקן תחילה את השורות הלא תקינות.');
          if (!replace && !update && !added) notes.push('אין ניירות חדשים להוספה.');
          preview.textContent = notes.join('\n');
          apply.textContent = replace
            ? 'החלף רשימה'
            : update
              ? 'הוסף ועדכן'
              : watch
                ? 'הוסף לרשימה'
                : 'הוסף לתיק';
          apply.disabled = !order.length || (replace ? !!result.skipped : !update && !added);
          pending = { ...result, order, replace, removed, alerts };
        } catch (err) {
          pending = null;
          preview.textContent = err instanceof SyntaxError ? 'קובץ JSON אינו תקין' : err.message;
        }
      };
      dest.onchange();
    } catch (err) {
      pending = null;
      preview.textContent = err instanceof SyntaxError ? 'קובץ JSON אינו תקין' : err.message;
    }
  }
  const sheetChoice = $('#sheetChoice'),
    sheet = $('#excelSheet');
  function clearChoice() {
    reset();
    choice.hidden = sheetChoice.hidden = true;
    sheet.onchange = dest.onchange = null;
    sheet.replaceChildren();
  }
  function presentTable(rows) {
    reset();
    try {
      const result = importFiles.normalize(rows);
      present(result.raw, result.type);
    } catch (err) {
      preview.textContent = err.message;
    }
  }
  paste.oninput = () => {
    request++;
    file.value = '';
    clearChoice();
    present(paste.value, 'paste');
  };
  file.onchange = async () => {
    const ticket = ++request,
      selectedFile = file.files[0];
    clearChoice();
    paste.value = '';
    if (!selectedFile) return;
    preview.textContent = 'קורא את הקובץ…';
    try {
      const { raw, type, sheets } = await importFiles.read(selectedFile);
      if (ticket !== request || !file.isConnected) return;
      if (sheets) {
        sheets.forEach(({ name }, i) => sheet.add(new Option(name, String(i))));
        sheetChoice.hidden = sheets.length < 2;
        sheet.onchange = () => presentTable(sheets[Number(sheet.value)].rows);
        sheet.onchange();
        return;
      }
      if (type === 'table') {
        presentTable(importFiles.table(raw));
        return;
      }
      present(raw, type);
    } catch (err) {
      if (ticket !== request || !file.isConnected) return;
      reset();
      preview.textContent =
        err instanceof SyntaxError
          ? 'קובץ JSON אינו תקין'
          : err instanceof DOMException
            ? 'אין גישה לקובץ. נסה לבחור אותו שוב.'
            : err.message;
    }
  };
  apply.onclick = () => {
    if (!remoteReady || state !== target || !pending || apply.disabled) return;
    if (pending.kind === 'merge') {
      dateMerge.apply(pending);
      save();
      close();
      render();
      return;
    }
    if (pending.kind === 'portfolio') {
      restorePortfolio(pending);
      return;
    }
    if (pending.replace) {
      const text = [
        `להחליף את הרשימה ״${target.name}״?`,
        `ברשימה החדשה יהיו ${pending.order.length} ניירות. יוסרו ${pending.removed.length} ניירות.`,
        pending.alerts ? `יימחקו גם ${pending.alerts} התראות משויכות.` : '',
        'לא ניתן לבטל פעולה זו.',
      ]
        .filter(Boolean)
        .join('\n');
      if (!confirm(text)) return;
    }
    stopReorder();
    const next = { ...target, items: [...target.items] };
    if (pending.columns) mergePortfolioCsv(next, pending, (x) => window.marketQuotes?.clearQuote(x));
    else next.items.push(...pending.items);
    if (pending.replace) {
      const bySymbol = new Map(next.items.map((x) => [x.symbol, x]));
      const keep = new Set(pending.order);
      next.items = pending.order.map((symbol) => bySymbol.get(symbol));
      next.alerts = target.alerts.filter((a) => keep.has(a.symbol));
      if (!keep.has(selected)) selected = null;
    }
    Object.assign(target, next);
    listFilter = 'all';
    listSort = 'manual';
    tab = 'overview';
    save();
    close();
    render();
    // Restart even if an earlier batch was still updating the shorter list.
    window.marketQuotes?.onPortfolioLoaded(KEY.slice('financial-center-firebase-'.length));
  };
}
