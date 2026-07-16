import React from 'react';
import { Input } from '@/components/ui/input';
import { startOfMonth, startOfQuarter, startOfYear, subDays, subYears, format } from 'date-fns';

export const DATE_RANGE_OPTIONS = [
  { key: '7d',      label: 'Last 7 Days' },
  { key: 'mtd',     label: 'MTD' },
  { key: 'qtd',     label: 'QTD' },
  { key: 'ytd',     label: 'YTD' },
  { key: 'ly_mtd',  label: 'LY-MTD' },
  { key: 'ly_qtd',  label: 'LY-QTD' },
  { key: 'ly_ytd',  label: 'LY-YTD' },
  { key: 'all',     label: 'All Time' },
  { key: 'custom',  label: 'Custom' },
];

export function getDateBounds(dateRange, startDate, endDate) {
  const now = new Date();
  const lastYear = subYears(now, 1);
  switch (dateRange) {
    case '7d':      return { start: subDays(now, 7), end: now };
    case 'mtd':     return { start: startOfMonth(now), end: now };
    case 'qtd':     return { start: startOfQuarter(now), end: now };
    case 'ytd':     return { start: startOfYear(now), end: now };
    case 'ly_mtd':  return { start: startOfMonth(lastYear), end: lastYear };
    case 'ly_qtd':  return { start: startOfQuarter(lastYear), end: lastYear };
    case 'ly_ytd':  return { start: startOfYear(lastYear), end: lastYear };
    case 'all':     return { start: new Date(2000, 0, 1), end: now };
    case 'custom':  return { start: startDate ? new Date(startDate) : new Date(2000, 0, 1), end: endDate ? new Date(endDate) : now };
    default:        return { start: startOfMonth(now), end: now };
  }
}

export default function DateRangeFilter({ dateRange, setDateRange, startDate, setStartDate, endDate, setEndDate, className = '' }) {
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {DATE_RANGE_OPTIONS.map(opt => (
        <button
          key={opt.key}
          onClick={() => setDateRange(opt.key)}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
            dateRange === opt.key
              ? 'bg-primary text-primary-foreground'
              : 'bg-background border hover:bg-muted'
          }`}
        >
          {opt.label}
        </button>
      ))}
      {dateRange === 'custom' && (
        <div className="flex items-center gap-2 ml-1">
          <input
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            onClick={e => { try { e.target.showPicker?.(); } catch (_) {} }}
            className="h-7 text-xs w-36 cursor-pointer rounded-md border border-input bg-transparent px-2 py-1 shadow-sm focus:outline-none focus:ring-1 focus:ring-ring [&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-calendar-picker-indicator]:cursor-pointer"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <input
            type="date"
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            onClick={e => { try { e.target.showPicker?.(); } catch (_) {} }}
            className="h-7 text-xs w-36 cursor-pointer rounded-md border border-input bg-transparent px-2 py-1 shadow-sm focus:outline-none focus:ring-1 focus:ring-ring [&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-calendar-picker-indicator]:cursor-pointer"
          />
        </div>
      )}
    </div>
  );
}