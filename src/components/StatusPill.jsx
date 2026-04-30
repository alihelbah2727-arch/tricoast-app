import React from 'react';
import { STATUS_CONFIG } from '@/lib/quoteUtils';

export default function StatusPill({ status }) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG['In-progress'];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${config.bg} ${config.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
      {status}
    </span>
  );
}