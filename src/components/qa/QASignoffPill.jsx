import React from 'react';
import { Tag } from '@/components/qa/QAMetric';

const STATUS_STYLE = {
  Pending: 'bg-amber-100 text-amber-700',
  Approved: 'bg-emerald-100 text-emerald-700',
  Rejected: 'bg-red-100 text-red-700',
};

export default function QASignoffPill({ signoff }) {
  if (!signoff) return null;
  return (
    <Tag
      label={`Sign-off: ${signoff.status || 'Pending'}`}
      className={STATUS_STYLE[signoff.status] || 'bg-slate-100 text-slate-600'}
    />
  );
}