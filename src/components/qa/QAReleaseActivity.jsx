import React from 'react';

/** The release's audit trail: evaluations, commit links, retests, exceptions, approvals. */
export default function QAReleaseActivity({ activity }) {
  const rows = (activity || []).slice().reverse().slice(0, 30);

  if (!rows.length) {
    return <p className="text-xs text-muted-foreground">Nothing recorded on this release yet.</p>;
  }

  return (
    <ul className="max-h-72 space-y-1.5 overflow-y-auto">
      {rows.map((row, index) => (
        <li key={(row.at || '') + index} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
          <span className="font-medium text-foreground">{row.action}</span>
          <span className="text-muted-foreground">{row.detail}</span>
          <span className="ml-auto whitespace-nowrap text-muted-foreground">
            {row.by_name || row.by} · {row.at ? new Date(row.at).toLocaleString() : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}