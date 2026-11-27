// Pure comparison maths for the Historical vs Current lead report: the server
// returns one aggregate per grouping, and these helpers turn two of those into a
// single side-by-side series.

export const SOLD_STATUS = 'Sold';

export function conversionRate(sold, total) {
  if (!total) return 0;
  return Math.round((sold / total) * 1000) / 10;
}

export function changePct(historical, current) {
  if (!historical) return current ? 100 : 0;
  return Math.round(((current - historical) / historical) * 1000) / 10;
}

export function toSeries(rows, key) {
  return (rows || []).map((row) => ({
    label: String(row[key] ?? '').trim() || 'Not set',
    count: Number(row.count) || 0,
  }));
}

export function mergeSeries(historicalSeries, currentSeries) {
  const merged = new Map();
  const add = (list, side) => {
    (list || []).forEach(({ label, count }) => {
      const entry = merged.get(label) || { label, historical: 0, current: 0 };
      entry[side] += count;
      merged.set(label, entry);
    });
  };
  add(historicalSeries, 'historical');
  add(currentSeries, 'current');
  return [...merged.values()].sort(
    (a, b) => b.historical + b.current - (a.historical + a.current),
  );
}

export function soldFromStatus(rows) {
  return (rows || []).reduce((sum, row) => {
    const label = String(row.status ?? row.label ?? '').trim().toLowerCase();
    return label === SOLD_STATUS.toLowerCase() ? sum + (Number(row.count) || 0) : sum;
  }, 0);
}