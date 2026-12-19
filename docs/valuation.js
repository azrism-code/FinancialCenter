// Prices and average costs stay in the security's original units, including agorot.
const valuation = (() => {
  function unit(item) {
    return item.currency || (/^\d{6,8}$/.test(item.symbol) ? 'ILA' : 'USD');
  }
  function factor(item, target, rate) {
    const currency = unit(item);
    const source = currency === 'ILA' ? 'ILS' : currency;
    const scale = currency === 'ILA' ? 0.01 : 1;
    if (source === target) return scale;
    if (!['ILS','USD'].includes(source) || !Number.isFinite(rate) || rate <= 0) return null;
    return scale * (source === 'USD' ? rate : 1 / rate);
  }
  function positions(portfolio, target, rate) {
    if (portfolio.kind === 'watchlist') return [];
    return portfolio.items.filter(x => Number(x.qty) > 0).map(item => {
      const fx = factor(item, target, rate);
      return {item, weight: fx === null ? null : Number(item.qty) * fx};
    });
  }
  function summary(portfolio, target, rate) {
    const rows = positions(portfolio, target, rate);
    const count = rows.length;
    const missing = reason => ({count, reason, amount:null, cost:null});
    if (!count) return missing('empty');
    if (rows.some(({item}) => !['ILS','USD','ILA'].includes(unit(item)))) return missing('currency');
    if (rows.some(r => r.weight === null)) return missing('fx');
    // Avoid presenting a partial portfolio or missing cost as a real return.
    if (rows.some(({item}) => !(Number(item.price) > 0))) return missing('price');
    const sum = key => rows.reduce((n,{item, weight}) => n + Number(item[key]) * weight, 0);
    const cost = rows.every(({item}) => Number(item.avg) > 0) ? sum('avg') : null;
    return {count, amount:sum('price'), cost, reason:cost === null ? 'cost' : ''};
  }
  function validFx(data, now=Date.now()) {
    return data?.pair === 'USDILS' && Number.isFinite(data.rate) && data.rate > 0 &&
      Number.isFinite(data.time) && data.time <= now + 300000 && now - data.time <= 7 * 86400000;
  }
  return {unit, factor, positions, summary, validFx};
})();
