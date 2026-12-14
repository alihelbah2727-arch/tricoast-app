// Labels for QuoteActivityLog actions, shared by the quote's Activity panel and
// the admin activity log.
//
// On live, about 88% of activity-log entries are automatic saves
// ("line_items_saved", "line_items_duplicate_blocked"). They are hidden by
// default so the panel shows what people did; a toggle shows them again.
export const QUOTE_ACTIVITY_ACTIONS = {
  quote_created:                { label: 'Quote created',          tone: 'bg-blue-100 text-blue-700' },
  quote_updated:                { label: 'Quote updated',          tone: 'bg-slate-100 text-slate-700' },
  status_changed:               { label: 'Status changed',         tone: 'bg-amber-100 text-amber-700' },
  materials_updated:            { label: 'Materials updated',      tone: 'bg-purple-100 text-purple-700' },
  services_updated:             { label: 'Services updated',       tone: 'bg-indigo-100 text-indigo-700' },
  custom_item_pending:          { label: 'Approval requested',     tone: 'bg-orange-100 text-orange-700' },
  custom_item_approved:         { label: 'Item approved',          tone: 'bg-emerald-100 text-emerald-700' },
  custom_item_rejected:         { label: 'Item rejected',          tone: 'bg-red-100 text-red-700' },
  materials_complete:           { label: 'Materials complete',     tone: 'bg-teal-100 text-teal-700' },
  sms_sent:                     { label: 'Text sent',              tone: 'bg-sky-100 text-sky-700' },
  sold_quote_edited:            { label: 'Sold quote edited',      tone: 'bg-red-100 text-red-700' },
  contract_value_locked:        { label: 'Contract value locked',  tone: 'bg-slate-100 text-slate-700' },
  contract_value_lock_blocked:  { label: 'Change blocked by lock', tone: 'bg-red-100 text-red-700' },
  contract_value_lock_enforced: { label: 'Lock restored value',    tone: 'bg-red-100 text-red-700' },
  line_items_saved:             { label: 'Autosave',               tone: 'bg-slate-100 text-slate-500' },
  line_items_duplicate_blocked: { label: 'Duplicate save blocked', tone: 'bg-slate-100 text-slate-500' },
};

const AUTOSAVE_ACTIONS = new Set(['line_items_saved', 'line_items_duplicate_blocked']);

export const isAutosaveAction = (action) => AUTOSAVE_ACTIONS.has(action);

export function quoteActivityAction(action) {
  return QUOTE_ACTIVITY_ACTIONS[action] || { label: action || 'Activity', tone: 'bg-slate-100 text-slate-600' };
}
