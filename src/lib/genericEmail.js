// Mirror of base44/shared/genericEmail.ts — keep the two in sync.
//
// Placeholder and shared inboxes (info@homedepot.com, na@noname.com,
// 123@email.com, ...) say nothing about WHO the customer is, so duplicate
// checks on the client must ignore them exactly as the backend does.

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

const GENERIC_DOMAINS = new Set([
  'email.com', 'email.ca', 'noname.com', 'noname.ca', 'na.com', 'none.com',
  'noemail.com', 'example.com', 'example.org', 'example.net', 'test.com',
  'test.ca', 'domain.com', 'sample.com', 'mailinator.com',
  'guerrillamail.com', '10minutemail.com', 'yopmail.com', 'trashmail.com',
  'homedepot.com', 'homedepot.ca', 'hd.com', 'lowes.com', 'lowes.ca',
]);

export function normalizeCustomerEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isGenericEmail(email) {
  const value = normalizeCustomerEmail(email);
  if (!value) return false;
  const at = value.lastIndexOf('@');
  if (at <= 0 || at === value.length - 1) return true;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);

  if (GENERIC_LOCAL_PARTS.has(local)) return true;
  if (/^(n\/?a|null|none|undefined)$/.test(local)) return true;
  if (/^\d+$/.test(local)) return true;
  if (/^(.)\1{2,}$/.test(local)) return true;
  if (GENERIC_DOMAINS.has(domain)) return true;
  if (!domain.includes('.')) return true;
  const domainLabel = domain.split('.')[0];
  if (local === domainLabel) return true;

  return false;
}

export function customerMatchEmail(email) {
  const value = normalizeCustomerEmail(email);
  if (!value || isGenericEmail(value)) return '';
  return value;
}