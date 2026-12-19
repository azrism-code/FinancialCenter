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
    watch = target.kind === 'watchlist',
    canAdd = watch || tab === 'overview';
  hideSettings();
  const help = watch
    ? `בחר קובץ CSV או JSON, או הדבק סימולים ומספרי נייר מאקסל. יתווספו רק ניירות חדשים, ללא נתוני אחזקה.`
    : canAdd
      ? 'קובץ CSV או סימולים יתווספו לתיק. קובץ JSON יוצר תיק חדש.'
      : 'בחר קובץ JSON ליצירת תיק חדש. לייבוא CSV או סימולים יש להיכנס לתיק.';
  $('#modal').innerHTML =
    `<div class="dialog"><div class="transfer" role="dialog" aria-modal="true" aria-labelledby="importTitle">
    <h2 id="importTitle">${watch ? 'ייבוא לרשימת מעקב' : canAdd ? 'ייבוא מניות' : 'ייבוא תיק חדש'}</h2>
    ${canAdd ? `<strong>${esc(target.name)}</strong>` : ''}
    <p class="note">${help}</p>
    <input type="file" id="csvfile" aria-label="בחירת קובץ" accept="${canAdd ? '.csv,.json,text/csv,application/json' : '.json,application/json'}">
    <div id="pasteArea" ${canAdd ? '' : 'hidden'}>
      <label for="symbols">או הדבק סימולים ומספרי נייר</label>
      <textarea id="symbols" dir="ltr" rows="4" placeholder="AAPL&#10;MSFT&#10;1104488"></textarea>
    </div>
    <div id="targetChoice" hidden>
      <label for="importTarget">יעד הייבוא</label>
      <select id="importTarget"><option value="append">הוספה לרשימת המעקב</option><option value="create">יצירת תיק נפרד מהקובץ</option></select>
    </div>
    <div id="preview" class="note" role="status" aria-live="polite"></div>
    <div class="actions"><button class="btn" id="cancel">ביטול</button>
      <button class="btn primary" id="apply" disabled>${canAdd ? 'הוסף' : 'צור תיק'}</button>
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
      if (type === 'json' && (!watch || (!choice.hidden && dest.value === 'create'))) {
        pending = parsePortfolioJson(raw);
        preview.textContent = `נמצאו ${pending.items.length} ניירות בתיק ${pending.name}. ייווצר תיק חדש ללא שינוי בתיקים הקיימים.`;
        apply.textContent = 'צור תיק';
      } else if (watch) {
        const records = type === 'json' ? watchlistIO.readJson(data) : watchlistIO.readText(raw);
        pending = watchlistIO.plan(records, target.items);
        const { items, duplicates, skipped } = pending;
        preview.textContent = `${items.length} ניירות חדשים · ${duplicates} כפילויות${skipped ? ' · ' + skipped + ' לא תקינים' : ''}\n${items
          .slice(0, 8)
          .map((x) => x.symbol)
          .join(', ')}${items.length > 8 ? '…' : ''}`;
        apply.textContent = items.length ? 'הוסף לרשימה' : 'אין ניירות חדשים';
      } else if (type === 'csv' && canAdd) {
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
      } else if (type === 'paste' && canAdd) {
        const symbols = raw
          .toUpperCase()
          .split(/[\s,;]+/)
          .filter(Boolean);
        if (symbols.length > 100 || symbols.some((s) => !/^[A-Z0-9^][A-Z0-9.^_-]{0,19}$/.test(s)))
          throw Error('יש להזין עד 100 סימולים תקינים');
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
  paste.oninput = () => {
    request++;
    file.value = '';
    choice.hidden = true;
    present(paste.value, 'paste');
  };
  file.onchange = async () => {
    const ticket = ++request,
      selectedFile = file.files[0];
    reset();
    choice.hidden = true;
    paste.value = '';
    if (!selectedFile) return;
    try {
      const raw = await selectedFile.text();
      if (ticket !== request || !file.isConnected) return;
      const type = selectedFile.name.split('.').pop().toLowerCase();
      if (type !== 'json' && type !== 'csv') throw Error('יש לבחור קובץ CSV או JSON');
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
      if (ticket === request)
        preview.textContent =
          err instanceof SyntaxError ? 'קובץ JSON אינו תקין' : 'לא ניתן לקרוא את הקובץ. יש לבחור CSV או JSON.';
    }
  };
  apply.onclick = () => {
    if (!remoteReady || state !== target || !pending || apply.disabled) return;
    if (pending.kind === 'portfolio') {
      restorePortfolio(pending);
      return;
    }
    if (!canAdd) return;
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
