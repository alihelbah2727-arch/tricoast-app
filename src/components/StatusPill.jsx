import React from 'react';
import { STATUS_CONFIG } from '@/lib/quoteUtils';

export default function StatusPill({ status, statusOverride }) {
  if (statusOverride) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
        <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
        {statusOverride}
        <span className="text-slate-400 font-normal">(override)</span>
      </span>
    );
  }
  const config = STATUS_CONFIG[status] || STATUS_CONFIG['Pending'];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${config.bg} ${config.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
      {status}
    </span>
  );
}