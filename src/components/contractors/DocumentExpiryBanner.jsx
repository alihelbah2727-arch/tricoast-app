import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { differenceInDays, parseISO, isValid } from 'date-fns';

const DOCS = [
  { label: 'WSIB', field: 'wsib_expiry' },
  { label: 'Liability Insurance', field: 'liability_insurance_expiry' },
];

export default function DocumentExpiryBanner({ subcontractor }) {
  if (!subcontractor) return null;

  const warnings = DOCS.flatMap(({ label, field }) => {
    const val = subcontractor[field];
    if (!val) return [];
    const date = parseISO(val);
    if (!isValid(date)) return [];
    const days = differenceInDays(date, new Date());
    if (days > 30) return [];
    return [{ label, days, expired: days < 0 }];
  });

  if (warnings.length === 0) return null;

  return (
    <div className="space-y-2">
      {warnings.map(({ label, days, expired }) => (
        <div
          key={label}
          className={`flex items-start gap-3 px-4 py-3 rounded-lg border ${
            expired
              ? 'bg-red-50 border-red-300 text-red-800'
              : 'bg-amber-50 border-amber-300 text-amber-800'
          }`}
        >
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <p className="text-sm font-medium">
            {expired
              ? `⚠️ Your ${label} certificate has expired. Please upload a renewed document immediately.`
              : `Your ${label} certificate expires in ${days} day${days !== 1 ? 's' : ''}. Please renew it soon.`}
          </p>
        </div>
      ))}
    </div>
  );
}