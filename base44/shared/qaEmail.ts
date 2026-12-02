// Shared helpers for QA email/notification backend functions.
// Kept here (not copied into each function) so the QA notification
// functions share one source of truth for email normalization,
// pagination extraction and HTML escaping.

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function pageItems(result) {
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.items)) return result.items;
  return [];
}

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Builds the standard Tri Coast OS QA email envelope (orange header band,
 * white card, matching the system emails) from a list of label/value rows
 * and optional inner HTML sections. Returns the full HTML string.
 */
export function buildQaEmailHtml({ heading, subheading, rows, innerHtml = '', linkHref, linkLabel = 'Open the QA Dashboard', footer = 'Sent from Tri Coast OS — QA module.' }) {
  const tableHtml = (rows || [])
    .map(
      (row) =>
        '<tr><td style="padding:6px 12px;color:#6a7181;font-weight:600;text-transform:uppercase;font-size:11px;white-space:nowrap">' +
        escapeHtml(row[0]) +
        '</td><td style="padding:6px 12px;color:#141d2e;font-size:14px">' +
        escapeHtml(row[1]) +
        '</td></tr>'
    )
    .join('');

  return (
    '<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#141d2e;background:#f6f7f9;padding:24px">' +
    '<div style="background:#f35f20;color:#000;padding:16px 20px;border-radius:10px 10px 0 0">' +
    '<h2 style="margin:0;font-size:18px">' + escapeHtml(heading) + '</h2>' +
    (subheading ? '<p style="margin:4px 0 0;font-size:13px">' + escapeHtml(subheading) + '</p></div>' : '</div>') +
    '<div style="background:#ffffff;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 10px 10px;overflow:hidden">' +
    '<table style="width:100%;border-collapse:collapse">' + tableHtml + '</table></div>' +
    innerHtml +
    (linkHref ? '<a href="' + linkHref + '" style="display:inline-block;margin-top:16px;background:#f35f20;color:#000;text-decoration:none;padding:11px 22px;border-radius:10px;font-size:13px;font-weight:700">' + escapeHtml(linkLabel) + '</a>' : '') +
    '<p style="margin:18px 0 0;color:#6a7181;font-size:11px">' + escapeHtml(footer) + '</p></div>'
  );
}