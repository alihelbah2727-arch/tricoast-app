import React from 'react';
import { format } from 'date-fns';

/**
 * Names who uploaded a signed contract by hand, with the upload date.
 * Prefers the upload log (it carries the person's display name), then falls
 * back to the username stamped on the quote itself, which every role can read.
 */
export default function ManualUploaderLabel({ quote, log }) {
  const name = log?.uploaded_by_name || quote?.signed_contract_uploaded_by || log?.uploaded_by_email || '';
  const rawDate = log?.uploaded_date || quote?.signed_contract_uploaded_date;
  const dateLabel = rawDate && !isNaN(new Date(rawDate)) ? format(new Date(rawDate), 'MMM d, yyyy') : '';
  if (!name && !dateLabel) return null;
  return (
    <span
      className="text-xs text-muted-foreground truncate max-w-[190px]"
      title={`Uploaded by ${name || 'unknown'}${dateLabel ? ` on ${dateLabel}` : ''}`}
    >
      {name}{dateLabel ? ` · ${dateLabel}` : ''}
    </span>
  );
}