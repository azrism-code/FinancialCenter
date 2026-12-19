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
    ? 'ניתן להדביק סימולים ומספרי נייר מאקסל. יתווספו רק ניירות חדשים, ללא נתוני אחזקה.'
    : 'ייבוא טבלה יעדכן את התיק הנבחר. קובץ גיבוי JSON ייצור תיק נפרד.';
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
      <label for="importTarget">יעד הייבוא</label>
      <select id="importTarget"><option value="append">הוספה לרשימת המעקב</option><option value="create">יצירת תיק נפרד מהקובץ</option></select>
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
    preview.textContent = '';
  }
  function present(raw, type) {
    reset();
    try {
      if (!raw.trim()) return;
      const data = type === 'json' ? JSON.parse(raw.replace(/^\uFEFF/, '')) : null;
      if (
        type === 'json' &&
        ((!watch && data?.format === 'financial-center-portfolio') ||
          (!choice.hidden && dest.value === 'create'))
      ) {
        pending = parsePortfolioJson(raw);
        preview.textContent = `נמצאו ${pending.items.length} ניירות בתיק ${pending.name}. ייווצר תיק חדש ללא שינוי בתיקים הקיימים.`;
        apply.textContent = 'צור תיק';
      } else if (watch || type === 'json') {
        const records = type === 'json' ? watchlistIO.readJson(data) : watchlistIO.readText(raw);
        pending = watchlistIO.plan(records, target.items);
        const { items, duplicates, skipped } = pending;
        preview.textContent = `${items.length} ניירות חדשים · ${duplicates} כפילויות${skipped ? ' · ' + skipped + ' לא תקינים' : ''}\n${items
          .slice(0, 8)
          .map((x) => x.symbol)
          .join(', ')}${items.length > 8 ? '…' : ''}`;
        apply.textContent = items.length ? (watch ? 'הוסף לרשימה' : 'הוסף לתיק') : 'אין ניירות חדשים';
      } else if (type === 'csv') {
        pending = parsePortfolioCsv(raw);
        const { items, columns, skipped, openedOn, sourceDate } = pending;
        apply.textContent = 'הוסף';
        preview.textContent = [
          `${items.length} סימולים נקלטו, ${items.filter((x) => x.qty > 0).length} אחזקות. תאריכי קנייה ידועים ל־${items.filter((x) => x.purchaseDate).length} ניירות.`,
          openedOn ? 'תאריך פתיחת התיק יעודכן ל־' + displayDay(openedOn) + '.' : '',
          `כמות: ${columns.qty ? 'כן' : 'לא'} · מחיר קנייה: ${columns.avg ? 'כן' : 'לא'} · מחיר אחרון: ${columns.price ? 'כן' : 'לא'}${skipped ? ' · ' + skipped + ' שורות דולגו' : ''}`,
          items
            .slice(0, 8)
            .map((x) => x.symbol)
            .join(', '),
          'המחירים משקפים את ' +
            (sourceDate || 'מועד הייצוא') +
            '. מכירות מופחתות מהכמות. העלות הממוצעת מחושבת מהקניות בלבד. ייבוא חוזר יעדכן אחזקות וישמור על שערים שהתקבלו מספק.',
        ]
          .filter(Boolean)
          .join('\n');
      } else if (type === 'paste' || type === 'symbols') {
        const symbols = raw
          .toUpperCase()
          .split(/[\s,;]+/)
          .filter(Boolean);
        if (symbols.some((s) => !/^[A-Z0-9^][A-Z0-9.^_-]{0,19}$/.test(s)))
          throw Error('יש להזין סימולים תקינים');
        pending = watchlistIO.plan(symbols, target.items);
        preview.textContent = `${pending.items.length} סימולים חדשים`;
        apply.textContent = 'הוסף';
      } else throw Error('יש לבחור קובץ מתאים.');
      apply.disabled = !pending.items.length;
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
      if (watch && type === 'json') {
        const data = JSON.parse(raw.replace(/^\uFEFF/, ''));
        if (data?.format === 'financial-center-portfolio' && data.version === 1) {
          choice.hidden = false;
          dest.value = !direct && data.kind !== 'watchlist' ? 'create' : 'append';
          dest.onchange = () => present(raw, type);
        }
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
    if (pending.kind === 'portfolio') {
      restorePortfolio(pending);
      return;
    }
    stopReorder();
    if (pending.columns) mergePortfolioCsv(target, pending, (x) => window.marketQuotes?.clearQuote(x));
    else target.items.push(...pending.items);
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
