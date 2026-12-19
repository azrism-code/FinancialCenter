// Android document providers often use application/octet-stream for valid tables.
const importFiles = (() => {
  const supported = 'יש לבחור קובץ Excel ‏(XLSX או XLS), CSV, TXT או JSON.';
  function excel(buffer) {
    return new Promise((resolve, reject) => {
      const worker = new Worker('./js/excel-reader.js');
      function finish(error, sheets) {
        clearTimeout(timeout);
        worker.terminate();
        if (error) reject(Error(error));
        else if (!sheets?.length) reject(Error('לא נמצאו גיליונות עם נתונים בקובץ Excel.'));
        else resolve(sheets);
      }
      const timeout = setTimeout(() => finish('קריאת הקובץ ארכה זמן רב מדי. נסה גיליון קטן יותר.'), 30000);
      worker.onmessage = (e) => finish(e.data.error, e.data.sheets);
      worker.onerror = () => finish('קורא Excel לא נטען. נסה לרענן את האפליקציה.');
      worker.postMessage(buffer, [buffer]);
    });
  }
  function decode(bytes) {
    if (bytes[0] === 255 && bytes[1] === 254) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 254 && bytes[1] === 255) return new TextDecoder('utf-16be').decode(bytes);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('windows-1255').decode(bytes);
    }
  }
  async function read(file) {
    if (!file.size) throw Error('הקובץ ריק.');
    const ext = file.name.toLowerCase().split('.').pop();
    const buffer = await file.arrayBuffer(),
      bytes = new Uint8Array(buffer);
    const starts = (...prefix) => prefix.every((v, i) => bytes[i] === v);
    const workbook = starts(80, 75, 3, 4) || starts(208, 207, 17, 224, 161, 177, 26, 225);
    if (['xls', 'xlsx'].includes(ext)) {
      if (!workbook) throw Error('תוכן הקובץ אינו תואם לקובץ Excel.');
      return { sheets: await excel(buffer) };
    }
    if (!['csv', 'txt', 'json', 'tsv'].includes(ext)) throw Error(supported);
    const raw = decode(bytes).trim();
    if (!raw) throw Error('הקובץ ריק.');
    if (workbook || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(raw) || /^(%PDF-|<)/i.test(raw))
      throw Error('תוכן הקובץ אינו מתאים לייבוא. ' + supported);
    return { raw, type: ext === 'json' ? 'json' : 'table' };
  }
  function table(raw) {
    raw = raw.replace(/^sep=[,;\t]\r?\n/i, '');
    const first = raw.split(/\r?\n/, 1)[0];
    const separator = first.includes('\t') ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ',';
    return csvRows(raw, separator);
  }
  function normalize(rows) {
    if (!rows.length) throw Error('לא נמצאו נתונים בקובץ.');
    const header = rows.findIndex((row) =>
      row.some((h) =>
        /^(symbol|ticker|security ?number|security_number|סימול(?: מניה)?|מספר (?:ה?נייר(?: ערך)?|ני["״]ע))$/i.test(
          h.trim(),
        ),
      ),
    );
    if (header < 0) {
      // No headings: treat this as a ticker list, not a positional update.
      const symbols = rows.flatMap((row) => row.flatMap((v) => v.trim().split(/[\s,;]+/))).filter(Boolean);
      if (
        !symbols.length ||
        symbols.some(
          (s) => !/^[A-Z0-9^][A-Z0-9.^_-]{0,19}$/i.test(s) || (/^\d+$/.test(s) && !/^\d{6,8}$/.test(s)),
        )
      )
        throw Error('לא נמצאה רשימת סימולים תקינה. בטבלה יש להוסיף כותרת Symbol או מספר נייר.');
      return { type: 'symbols', raw: symbols.join('\n') };
    }
    const data = rows.slice(header);
    if (data.length < 2) throw Error('אין שורות נתונים מתחת לכותרות.');
    data[0] = data[0].map((h) =>
      /^(security[ _]?number|מספר (?:ה?נייר(?: ערך)?|ני["״]ע))$/i.test(h.trim()) ? 'Security Number' : h,
    );
    return { type: 'csv', raw: csvDocument(data) };
  }
  return { read, table, normalize };
})();
