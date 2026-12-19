// Plan changes against existing objects. Never create positions from a date import.
const dateMerge = (() => {
  function plan(records, items) {
    const index = new Map(),
      dates = new Map(),
      ambiguous = new Set();
    const changes = [];
    let unmatched = 0,
      skipped = 0,
      same = 0,
      matched = 0;
    for (const item of items) {
      for (const key of listings.keys(item)) {
        if (!index.has(key)) index.set(key, new Set());
        index.get(key).add(item);
      }
    }
    for (const record of records) {
      if (
        !record ||
        typeof record !== 'object' ||
        /^(SELL|SALE|מכירה)$/i.test(String(record.transactionType || '').trim())
      ) {
        skipped++;
        continue;
      }
      const security = listings.resolve(record);
      if (!security) {
        skipped++;
        continue;
      }
      const matches = new Set(listings.keys(security).flatMap((k) => [...(index.get(k) || [])]));
      if (!matches.size) {
        unmatched++;
        continue;
      }
      const [item] = matches;
      const local = listings.localNumber(security);
      if (matches.size !== 1 || (local && listings.localNumber(item) && local !== listings.localNumber(item))) {
        ambiguous.add(security.symbol);
        continue;
      }
      let lots = record.lots;
      if (typeof lots === 'string' && lots) {
        try {
          lots = JSON.parse(lots);
        } catch {
          skipped++;
          continue;
        }
      }
      const rows = Array.isArray(lots) && lots.length ? lots : [record];
      for (const row of rows) {
        let day;
        try {
          day = readDay(row?.purchaseDate);
        } catch {
          skipped++;
          continue;
        }
        if (!day) {
          skipped++;
          continue;
        }
        matched++;
        let target = item;
        if (item.lots?.length) {
          // A date can only be assigned to a uniquely identifiable purchase.
          const qty = numeric(row.qty),
            avg = numeric(row.avg);
          const scale =
            security.currency === 'ILS' && item.currency === 'ILA'
              ? 100
              : security.currency === 'ILA' && item.currency === 'ILS'
                ? 0.01
                : 1;
          const candidates = item.lots.filter(
            (l) => qty > 0 && qty === l.qty && (!avg || Math.abs(l.avg - avg * scale) < 1e-7),
          );
          if (candidates.length !== 1) {
            ambiguous.add(item.symbol);
            continue;
          }
          target = candidates[0];
        }
        if (!dates.has(item)) dates.set(item, new Map());
        const updates = dates.get(item);
        if (updates.has(target) && updates.get(target) !== day) ambiguous.add(item.symbol);
        updates.set(target, day);
      }
    }
    for (const [item, updates] of dates) {
      if (ambiguous.has(item.symbol)) continue;
      for (const [target, day] of updates) {
        if (target.purchaseDate === day) same++;
        else changes.push({ item, target, day });
      }
    }
    return { kind: 'merge', changes, matched, same, unmatched, skipped, ambiguous: [...ambiguous] };
  }
  function apply(plan) {
    const touched = new Set();
    for (const { item, target, day } of plan.changes) {
      target.purchaseDate = day;
      if (item !== target) touched.add(item);
    }
    for (const item of touched) {
      const dates = item.lots.map((l) => l.purchaseDate);
      if (dates.every(Boolean)) item.purchaseDate = dates.sort()[0];
    }
  }
  return { plan, apply };
})();
