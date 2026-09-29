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