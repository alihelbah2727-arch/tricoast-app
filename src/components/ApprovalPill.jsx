import React from 'react';
import { APPROVAL_CONFIG } from '@/lib/quoteUtils';

export default function ApprovalPill({ status }) {
  const config = APPROVAL_CONFIG[status] || APPROVAL_CONFIG['N/A'];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${config.bg} ${config.text}`}>
      {status}
    </span>
  );
}