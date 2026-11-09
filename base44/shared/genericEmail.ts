// Shared classification of "generic" email addresses.
//
// Placeholder and shared inboxes (info@homedepot.com, na@noname.com,
// 123@email.com, ...) say nothing about WHO the customer is, so two unrelated
// leads that happen to carry the same one must never be treated as the same
// person. Every duplicate-check path — Outlook intake, Home Depot intake,
// Meta import, the shared duplicate-client matcher and the client-side
// Duplicates Review — calls customerMatchEmail() before comparing emails, so
// there is exactly one rule in the system.
//
// The mirror in src/lib/genericEmail.js must stay in sync.

/** Local parts that are a department, a role, or an obvious placeholder. */
const GENERIC_LOCAL_PARTS = new Set([
  'info', 'information', 'support', 'sales', 'service', 'services', 'admin',
  'administrator', 'office', 'contact', 'contactus', 'contact-us', 'hello',
  'help', 'enquiries', 'enquiry', 'inquiries', 'inquiry', 'customerservice',
  'customer-service', 'accounts', 'billing', 'mail', 'email', 'mailbox',
  'noreply', 'no-reply', 'no_reply', 'donotreply', 'do-not-reply',
  'webmaster', 'postmaster', 'na', 'n', 'none', 'null', 'nil', 'nobody',
  'noname', 'no-name', 'name', 'nonameprovided', 'noemail', 'no-email',
  'notprovided', 'not-provided', 'unknown', 'placeholder', 'fake', 'dummy',
  'sample', 'example', 'temp', 'temporary', 'test', 'testing', 'testuser',
  'user', 'customer', 'client', 'abc', 'abcd', 'asdf', 'qwerty', 'xyz',
  'homedepot', 'lowes', 'firstname', 'lastname', 'first.last',
]);

/** Domains that are placeholder, disposable, or belong to a retailer rather
 *  than a customer. */
const GENERIC_DOMAINS = new Set([
  'email.com', 'email.ca', 'noname.com', 'noname.ca', 'na.com', 'none.com',
  'noemail.com', 'example.com', 'example.org', 'example.net', 'test.com',
  'test.ca', 'domain.com', 'sample.com', 'mailinator.com',
  'guerrillamail.com', '10minutemail.com', 'yopmail.com', 'trashmail.com',
  'homedepot.com', 'homedepot.ca', 'hd.com', 'lowes.com', 'lowes.ca',
]);

/** Lowercase + trim, as everywhere else in the app. */
export function normalizeCustomerEmail(email: string | null | undefined): string {
  return String(email || '').trim().toLowerCase();
}

/**
 * True when the address cannot identify a customer: a shared/department inbox,
 * a placeholder, a disposable domain, a retailer address, a numeric-only local
 * part (123@…) or a repeating filler (xxx@, aaa@).
 */
export function isGenericEmail(email: string | null | undefined): boolean {
  const value = normalizeCustomerEmail(email);
  if (!value) return false; // absent is not "generic" — there is simply nothing to compare
  const at = value.lastIndexOf('@');
  if (at <= 0 || at === value.length - 1) return true; // malformed
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);

  if (GENERIC_LOCAL_PARTS.has(local)) return true;
  if (/^(n\/?a|null|none|undefined)$/.test(local)) return true;
  if (/^\d+$/.test(local)) return true; // 123@, 12345@
  if (/^(.)\1{2,}$/.test(local)) return true; // aaa@, xxx@, 111@
  if (GENERIC_DOMAINS.has(domain)) return true;
  if (!domain.includes('.')) return true; // na@na
  // local part mirrors the domain (x@x.com, test@test.com)
  const domainLabel = domain.split('.')[0];
  if (local === domainLabel) return true;

  return false;
}

/**
 * The address to use when comparing two records for duplication: the
 * normalized email for a real customer inbox, or '' when the address is
 * generic — so generic emails never create or break a match.
 */
export function customerMatchEmail(email: string | null | undefined): string {
  const value = normalizeCustomerEmail(email);
  if (!value || isGenericEmail(value)) return '';
  return value;
}