/**
 * Resolve the primary email address for a Subcontractor record.
 *
 * Subcontractor contact info was migrated from the singular legacy `email`
 * field into a flexible `contacts` array (see Subcontractor entity). Many
 * records now have an empty legacy `email` but one or more entries in
 * `contacts`. Components that send emails to a subcontractor must fall back
 * to the first contact with an email when the legacy field is blank.
 *
 * @param {object} c - Subcontractor record
 * @returns {string} primary email address, or '' if none found
 */
export function getSubcontractorEmail(c) {
  if (!c) return '';
  if (c.email && c.email.includes('@')) return c.email;
  const contacts = Array.isArray(c.contacts) ? c.contacts : [];
  for (const ct of contacts) {
    if (ct?.email && ct.email.includes('@')) return ct.email;
  }
  // Installer email as a last resort
  if (c.installer_email && c.installer_email.includes('@')) return c.installer_email;
  return '';
}

/**
 * Collect every email address on a Subcontractor record — the legacy `email`
 * field, every entry in the `contacts` array, and the installer email. Used
 * when an action (e.g. assigning a subcontractor in the scheduling scope
 * panel) should fan out to ALL contacts on the profile, not just the primary
 * one resolved by getSubcontractorEmail.
 *
 * @param {object} c - Subcontractor record
 * @returns {string[]} de-duplicated list of valid email addresses
 */
export function getSubcontractorAllEmails(c) {
  if (!c) return [];
  const emails = new Set();
  if (c.email && c.email.includes('@')) emails.add(c.email.trim());
  const contacts = Array.isArray(c.contacts) ? c.contacts : [];
  for (const ct of contacts) {
    if (ct?.email && ct.email.includes('@')) emails.add(ct.email.trim());
  }
  if (c.installer_email && c.installer_email.includes('@')) emails.add(c.installer_email.trim());
  return Array.from(emails);
}

/**
 * Collect every named contact on a Subcontractor record, returning
 * `{ name, email }` pairs (name falls back to the contact role/label or the
 * subcontractor company name when the contact has no name). De-duplicated by
 * email. Used by UI that wants to show the user exactly who will receive a
 * fan-out send (names + emails), not just the addresses.
 *
 * @param {object} c - Subcontractor record
 * @returns {{name: string, email: string}[]} de-duplicated list
 */
export function getSubcontractorAllContacts(c) {
  if (!c) return [];
  const seen = new Set();
  const out = [];
  const push = (name, email) => {
    const e = (email || '').trim();
    if (!e || !e.includes('@') || seen.has(e)) return;
    seen.add(e);
    out.push({ name: (name || '').trim(), email: e });
  };
  const contacts = Array.isArray(c.contacts) ? c.contacts : [];
  for (const ct of contacts) {
    push(ct?.name, ct?.email);
  }
  // Legacy primary contact / installer — keep them in the fan-out so the
  // user sees everyone, but only when no contacts entry already carries
  // the same email.
  if (c.email) push(c.contact_person || c.installer_name, c.email);
  if (c.installer_email) push(c.installer_name, c.installer_email);
  // Give a name to any unnamed entry so the list isn't blank
  return out.map((r, i) => r.name ? r : { ...r, name: `Contact ${i + 1}` });
}