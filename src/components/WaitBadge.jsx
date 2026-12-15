import React from 'react';

// New UI: "how long has this waited" — grey under a week, amber from 7 days, red from 14.
// The same look as the Today and Team today badges.
export const daysSinceMs = (ms, now = Date.now()) => (ms ? Math.max(0, Math.floor((now - ms) / 86400000)) : 0);

export default function WaitBadge({ since, days: given, title }) {
  const ms = since ? new Date(since).getTime() : 0;
  const days = given ?? daysSinceMs(Number.isFinite(ms) ? ms : 0);
  const level = days >= 14 ? 'bg-red-500/15 text-red-700 dark:text-red-300' : days >= 7 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-muted text-muted-foreground';
  return (
    <span title={title || `Waiting ${days} day${days === 1 ? '' : 's'}`} data-testid="wait-badge" className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${level}`}>
      {days === 0 ? 'today' : days === 1 ? '1 day' : `${days} days`}
    </span>
  );
}
