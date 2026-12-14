// New UI: what a quote needs, in one place.
// - `needed`: without these the quote cannot be saved. The save itself uses this list, and
//   the Save bar shows it all the time, so nothing is a surprise when Save is pressed.
// - `later`: not needed to save, but needed further on (to send it, or for commission).
// Each item: { key, text, section } where `key` is the field ringed in red and `section`
// is the part of the quote editor to jump to.

export function quoteRequirements({ quote, report, serviceItems = [], attachments = [], incompatMessage = '' }) {
  const needed = [];
  const add = (key, text, section) => needed.push({ key, text, section });

  if (!quote.customer_name) add('customer_name', 'Customer name is required', 'details');
  if (!quote.renovation_type) add('renovation_type', 'Renovation type is required', 'details');
  if (!quote.quote_date) add('quote_date', 'Quote date is required', 'details');
  if (!quote.sales_rep_name) add('sales_rep_name', 'Sales rep name is required', 'details');
  if (!quote.region) add('region', 'Region is required', 'details');
  const isPrivateLead = quote.is_private_lead === true || (quote.lead_id || '').startsWith('PL-');
  if (!quote.store_number && !isPrivateLead) add('store_number', 'Store is required', 'details');
  if (!quote.lead_id) add('lead_id', 'Lead ID is required', 'details');
  // AFS add-on quotes are exempt from the site-visit-date requirement: they are price or
  // scope adjustments to an already-sold contract, not new jobs that need a site visit.
  const isAfsAddon = !!quote.parent_quote_id && quote.renovation_type === 'AFS Add-on';
  if (!isAfsAddon && !report?.site_visit_date) add('site_visit_date', 'Site visit date is required', 'details');
  if (quote.condo_charge_enabled) {
    if (!quote.buzz_code || !String(quote.buzz_code).trim()) add('buzz_code', 'Buzz code is required for condo properties', 'details');
    if (quote.has_concierge && (!quote.concierge_info || !String(quote.concierge_info).trim())) add('concierge_info', 'Concierge info is required when the building has a concierge', 'details');
  }
  if (serviceItems.length === 0) add('services', 'At least one service line item is required', 'services');
  if (incompatMessage) add('services', incompatMessage, 'services');

  const later = [];
  const pending = serviceItems.filter((s) => s.is_custom && s.approval_status === 'Pending').length;
  const rejected = serviceItems.filter((s) => s.is_custom && s.approval_status === 'Rejected').length;
  if (pending) later.push({ key: 'custom_pending', text: `${pending} hand-typed line${pending === 1 ? ' is' : 's are'} waiting for a manager's approval. The quote cannot be sent until then.`, section: 'services' });
  if (rejected) later.push({ key: 'custom_rejected', text: `${rejected} hand-typed line${rejected === 1 ? ' was' : 's were'} rejected and must be changed or removed before the quote is sent.`, section: 'services' });
  const hasDoc = attachments.some((a) => a.attachment_type === 'Drawing' || a.attachment_type === 'Photo');
  if (!isAfsAddon && !quote.parent_quote_id && !hasDoc) later.push({ key: 'documentation', text: 'A drawing or a photo. It is needed before the quote can be marked sold, and commission is not paid without it.', section: 'attachments' });

  return { needed, later };
}
