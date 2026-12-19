function miniChart(x) {
  const recent =
    x.quoteSource === 'TASE' || x.quoteSource === 'TASE Maya'
      ? (x.history || []).slice(-20).map((value) => ({ value }))
      : validIntraday(x);
  if (recent.length < 2) return '';
  const vals = recent.map((p) => p.value),
    baseline = Number(x.prevClose) || vals[0],
    lo = Math.min(...vals, baseline),
    hi = Math.max(...vals, baseline),
    span = hi - lo || 1,
    y = (v) => 26 - ((v - lo) / span) * 20,
    points = vals.map((v, i) => `${(i * 95) / (vals.length - 1)},${y(v)}`).join(' ');
  return `<svg class="mini-chart" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label="גרף יומי ${esc(x.symbol)}"><line x1="0" x2="95" y1="${y(baseline)}" y2="${y(baseline)}" stroke="#8fa4b5" stroke-dasharray="3 3"/><polyline points="${points}" fill="none" class="${directionClass(vals.at(-1) - baseline)}" stroke-width="2"/></svg>`;
}
function validIntraday(x) {
  return x.intradaySessionDate === x.quoteSessionDate && x.intradaySource === x.quoteSource
    ? x.intraday || []
    : [];
}
function portfolioSeries() {
  const rows = convertedPositions();
  if (!rows.length || rows.some((r) => r.weight === null)) return [];
  if (period === 'day') {
    if (
      rows.some((r) => validIntraday(r.item).length < 2) ||
      new Set(rows.map((r) => r.item.intradaySessionDate)).size !== 1
    )
      return [];
    const maps = rows.map((r) => new Map(validIntraday(r.item).map((p) => [p.time, p])));
    return [...maps[0].keys()]
      .filter((t) => maps.every((m) => m.has(t)))
      .sort((a, b) => a - b)
      .map((t) => ({
        time: t,
        date: maps[0].get(t).date,
        value: rows.reduce((n, r, i) => n + r.weight * maps[i].get(t).value, 0),
      }));
  }
  if (rows.some(({ item }) => item.historySource !== item.quoteSource)) return [];
  const maps = rows.map(
    ({ item }) =>
      new Map((item.historyDates || []).map((d, i) => [String(d).slice(0, 10), Number(item.history?.[i])])),
  );
  if (maps.some((m) => !m.size)) return [];
  const cutoff =
    period === 'all' ? '0000' : new Date(Date.now() - days[period] * 86400000).toISOString().slice(0, 10);
  const dates = [...maps[0].keys()].filter((d) => d >= cutoff && maps.every((m) => m.get(d) > 0)).sort();
  return dates.map((d) => ({ date: d, value: rows.reduce((sum, r, i) => sum + r.weight * maps[i].get(d), 0) }));
}
function axisDate(value) {
  const d = String(value || '');
  if (/^\d{4}-\d{2}-\d{2}/.test(d)) {
    const date = new Date(d.slice(0, 10) + 'T12:00:00Z');
    return date.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
  }
  return d || '—';
}
function lineChart(points, label, digits = 2) {
  if (points.length < 2) return '<div class="chart-empty">ממתין לנתוני גרף מתאימים לכל האחזקות.</div>';
  const vals = points.map((p) => Number(p.value)),
    min = Math.min(...vals),
    max = Math.max(...vals),
    pad = min === max ? Math.max(Math.abs(min) * 0.005, 0.01) : 0,
    low = min - pad,
    high = max + pad,
    span = high - low,
    x = (i) =>
      10 +
      (points.at(-1).time > points[0].time
        ? (points[i].time - points[0].time) / (points.at(-1).time - points[0].time)
        : i / (points.length - 1)) *
        325,
    y = (v) => 170 - ((v - low) / span) * 135,
    coordinates = vals.map((v, i) => x(i) + ',' + y(v)).join(' '),
    ticks = [high, (high + low) / 2, low],
    horizontal = ticks
      .map(
        (v) =>
          `<line x1="10" x2="335" y1="${y(v)}" y2="${y(v)}" stroke="#587083" stroke-opacity=".38" stroke-dasharray="4 5"/><text x="435" y="${y(v) + 4}" text-anchor="end">${fmt(v, digits)}</text>`,
      )
      .join(''),
    indices = [0, Math.floor((points.length - 1) / 2), points.length - 1],
    labels = [...new Set(indices)]
      .map(
        (i) =>
          `<text x="${x(i)}" y="205" text-anchor="${i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}">${esc(axisDate(points[i].date))}</text>`,
      )
      .join('');
  return `<svg class="dashboard-chart" viewBox="0 0 440 218" preserveAspectRatio="none" role="img" aria-label="${esc(label)}" direction="ltr"><line x1="10" x2="335" y1="170" y2="170" stroke="#587083"/>${horizontal}<polyline points="${coordinates}" fill="none" class="${directionClass(vals.at(-1) - vals[0])}" stroke-width="3" vector-effect="non-scaling-stroke"/>${labels}</svg>`;
}
function chart(x) {
  if (period === 'day' && (x.quoteSource === 'TASE' || x.quoteSource === 'TASE Maya')) {
    const dates = x.historyDates || [];
    return lineChart(
      (x.history || [])
        .slice(-20)
        .map((v, i, a) => ({
          value: Number(v),
          date: String(dates[dates.length - a.length + i] || '').slice(0, 10),
        })),
      `שערים אחרונים ל${x.symbol}`,
    );
  }
  if (period === 'day') {
    const points = validIntraday(x);
    return points.length >= 2
      ? lineChart(points, `גרף יומי ${x.symbol}`)
      : `<div class="chart-empty">${esc(x.intradayError || 'טוען נתוני מסחר לגרף היומי…')}</div>`;
  }
  const dates = x.historyDates || [],
    cutoff =
      period === 'all' ? '0000' : new Date(Date.now() - days[period] * 86400000).toISOString().slice(0, 10);
  const points = (x.history || [])
    .map((v, i) => ({ value: Number(v), date: String(dates[i] || '').slice(0, 10) }))
    .filter((p) => p.value > 0 && (period === 'all' || p.date >= cutoff));
  return lineChart(points, `גרף מחירי סגירה ל${x.symbol}`);
}
