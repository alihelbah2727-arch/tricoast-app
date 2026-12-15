import React from 'react';

// New UI: one pill for every approval status, in plain words. Quotes store
// 'pending_approval' / 'approved' / 'rejected'; line items 'Pending' / 'Approved' /
// 'Rejected'. Before, a quote's raw code ("pending_approval") was shown as is.
const STATUS = {
  pending: { label: 'Waiting', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' },
  approved: { label: 'Approved', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' },
  rejected: { label: 'Rejected', cls: 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300' },
  closed: { label: 'Declined', cls: 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300' },
  none: { label: 'Not needed', cls: 'bg-muted text-muted-foreground' },
};

export function approvalKey(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'pending' || s === 'pending_approval') return 'pending';
  if (s === 'approved') return 'approved';
  if (s === 'rejected') return 'rejected';
  if (s === 'closed') return 'closed';
  return 'none';
}

export default function ApprovalPill({ status }) {
  const c = STATUS[approvalKey(status)];
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${c.cls}`} data-status={status}>
      {c.label}
    </span>
  );
}
