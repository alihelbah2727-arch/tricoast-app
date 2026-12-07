// Next lead number: the highest numeric lead_number on record + 1 (first number 1001).
// One rule for every place that numbers a lead:
// - generateLeadNumber (screens: a logged-in user calls it), and
// - the intakes (Home Depot API / XML, Outlook email, Meta), which run with no user.
//   They used to call generateLeadNumber through functions.invoke, which refuses a call
//   without a logged-in user (auth.me), so their leads were saved with no number (L19 / D11).
//   They now call this directly with their service access.
//
// The number is read from ALL leads (paged), not only the newest 10,000.
// Known limit (H07, not fixed here): two leads numbered at the same moment can still get
// the same number; making numbering atomic needs a counter record.

import { readAll } from './readAll.ts';

// deno-lint-ignore no-explicit-any
export function maxLeadNumber(leads: any[], start = 1000): number {
  let max = start;
  for (const lead of leads || []) {
    const n = parseInt(String(lead?.lead_number ?? ''), 10);
    if (!Number.isNaN(n) && n > max) max = n;
  }
  return max;
}

/** The next lead number, as text (e.g. "1001"). */
// deno-lint-ignore no-explicit-any
export async function nextLeadNumber(base44: any): Promise<string> {
  const { items } = await readAll(base44.asServiceRole.entities.Lead, {}, { sort: '-created_date', fields: ['id', 'lead_number'] });
  return String(maxLeadNumber(items) + 1);
}
