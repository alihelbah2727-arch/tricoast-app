// Calendar chip palette for trades. These mirror the Gantt chart's TRADE_COLORS
// (src/components/scheduling/GanttTradeBars.jsx) so a trade reads the same colour
// on the calendar as its bar does on the schedule.
export const TRADE_STYLES = {
  Labour:      { dot: 'bg-red-500',     chip: 'bg-red-50 text-red-700' },
  Plumbing:    { dot: 'bg-violet-500',  chip: 'bg-violet-50 text-violet-700' },
  Electrical:  { dot: 'bg-orange-500',  chip: 'bg-orange-50 text-orange-700' },
  HVAC:        { dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700' },
  General:     { dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700' },
  Tile:        { dot: 'bg-rose-500',    chip: 'bg-rose-50 text-rose-700' },
  Carpentry:   { dot: 'bg-amber-500',   chip: 'bg-amber-50 text-amber-700' },
  // Trades that can appear on a schedule but have no Gantt bar colour of their own.
  Countertops: { dot: 'bg-stone-500',   chip: 'bg-stone-100 text-stone-700' },
  Glass:       { dot: 'bg-cyan-500',    chip: 'bg-cyan-50 text-cyan-700' },
  Painting:    { dot: 'bg-sky-500',     chip: 'bg-sky-50 text-sky-700' },
  Remediation: { dot: 'bg-lime-500',    chip: 'bg-lime-50 text-lime-700' },
  Multiple:    { dot: 'bg-indigo-500',  chip: 'bg-indigo-50 text-indigo-700' },
};

export function getTradeStyle(trade) {
  return TRADE_STYLES[trade] || null;
}