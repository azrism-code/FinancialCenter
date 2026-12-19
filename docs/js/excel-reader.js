// SheetJS CE runs only in this dedicated worker. Use stored values, never evaluate formulas.
importScripts('../vendor/xlsx.full.min.js');

function readRows(sheet, date1904) {
  const rows = new Map();
  for (const key of Object.keys(sheet)) {
    if (key.startsWith('!')) continue;
    const cell = sheet[key];
    if (cell.v == null || cell.v === '') continue;
    const { r, c } = XLSX.utils.decode_cell(key);
    if (c > 1023) throw Error('range');
    let row = rows.get(r);
    if (!row) {
      row = [];
      rows.set(r, row);
    }
    let value = cell.v;
    if (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) {
      const parts = XLSX.SSF.parse_date_code(value, { date1904 });
      if (parts) value = `${parts.y}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}`;
    }
    row[c] = String(value);
  }
  return [...rows.keys()].sort((a, b) => a - b).map((r) => rows.get(r));
}
self.onmessage = ({ data }) => {
  try {
    const workbook = XLSX.read(data, {
      type: 'array',
      cellFormula: false,
      cellHTML: false,
      cellNF: true,
      cellText: false,
    });
    const date1904 = !!workbook.Workbook?.WBProps?.date1904;
    const sheets = [];
    workbook.SheetNames.forEach((name, i) => {
      if (workbook.Workbook?.Sheets?.[i]?.Hidden) return;
      const rows = readRows(workbook.Sheets[name], date1904);
      if (rows.length) sheets.push({ name, rows });
    });
    self.postMessage({ sheets });
  } catch (err) {
    self.postMessage({
      error:
        err.message === 'range'
          ? 'גיליון רחב מדי. בחר רק את עמודות הניירות.'
          : 'לא ניתן לקרוא את קובץ Excel. בדוק שהוא תקין ואינו מוגן בסיסמה.',
    });
  }
};
