// Pure derivation helpers for the PM "Rough Materials Due" tab.
// A job is "due" when its job start date falls inside the selected window
// (default 28 days), so PMs can review and approve rough materials before
// the crew is on site.

import { daysUntilStart, getJobStartDate } from '@/lib/purchasingChecklist';
import { getAddOnType } from '@/lib/quoteUtils';

export const ROUGH_DUE_WINDOWS = [14, 21, 28];
export const DEFAULT_ROUGH_WINDOW = 28;

// Rough-material state for one job: no list yet, a list awaiting PM approval,
// or approved (manually or through the advisor).
export function roughMaterialStatus(quote, roughLists) {
  const lists = (roughLists || []).filter(r => r.quote_number && r.quote_number === quote.quote_number);
  const latest = lists.slice().sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0] || null;
  const itemCount = lists.reduce((sum, r) => sum + (Number(r.item_count) || 0), 0);
  const approved = lists.find(r => r.status === 'approved');

  if (!lists.length) {
    return { key: 'not_generated', label: 'Not generated', tone: 'red', lists, latest, itemCount: 0 };
  }
  if (approved) {
    return {
      key: 'approved',
      label: approved.manual_approval ? 'Approved (manual)' : 'Approved',
      tone: 'green',
      lists,
      latest: approved,
      itemCount,
      approvedAt: approved.approved_at,
      approvedBy: approved.approved_by,
    };
  }
  return { key: 'awaiting', label: 'Awaiting approval', tone: 'amber', lists, latest, itemCount };
}

// Every active job (add-ons folded into their parent) whose start date is
// today or within `windowDays`, sorted by how soon it starts.
export function roughMaterialsDueRows(quotes, roughLists, windowDays = DEFAULT_ROUGH_WINDOW) {
  return (quotes || [])
    .filter(q => !getAddOnType(q))
    .map(quote => ({
      quote,
      // Job start = earliest of the job start date and the scheduled trade dates.
      startDate: getJobStartDate(quote),
      days: daysUntilStart(quote),
      rough: roughMaterialStatus(quote, roughLists),
    }))
    .filter(row => row.days !== null && row.days >= 0 && row.days <= windowDays)
    .sort((a, b) => a.days - b.days);
}