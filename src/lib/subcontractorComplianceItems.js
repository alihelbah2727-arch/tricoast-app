import { effectiveWsib, effectiveLiability, isMergedCredentialType } from '@/lib/complianceStatus';
import { getComplianceStatus } from '@/lib/complianceMetrics';

// Every dated compliance document a subcontractor holds, from the record's own
// WSIB / liability fields, its renewal credentials and its Home Depot badges.
// The expired-document request email works from this list so a built-in WSIB
// date can be requested just like a credential record.
function daysLeftFor(expiry) {
  const d = new Date(expiry);
  if (isNaN(d.getTime())) return null;
  return Math.ceil((d - new Date()) / 86400000);
}

export function buildComplianceItems(subcontractor, credentials = []) {
  if (!subcontractor) return [];
  const items = [];
  const push = (id, label, expiry) => {
    if (!expiry) return;
    items.push({
      id,
      label,
      expiry,
      status: getComplianceStatus(expiry),
      daysLeft: daysLeftFor(expiry),
    });
  };

  const wsib = effectiveWsib(subcontractor, credentials);
  const liability = effectiveLiability(subcontractor, credentials);
  push('wsib', 'WSIB / WCB', wsib.expiry);
  push('liability', 'Liability Insurance', liability.expiry);

  credentials
    .filter((c) => !isMergedCredentialType(c))
    .forEach((c) => {
      const label = `${c.credential_type}${c.credential_label ? ` — ${c.credential_label}` : ''}`;
      push(`cred-${c.id}`, label, c.expiry_date);
    });

  (subcontractor.home_depot_badges || []).forEach((b, i) => {
    const label = `Home Depot Badge${b.installer_name ? ` (${b.installer_name})` : ''}`;
    push(`badge-${i}`, label, b.expiry_date);
  });

  const order = { expired: 0, expiring: 1, valid: 2, none: 3 };
  return items.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
}

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' });
}

// The request email: it names only the documents the sender ticked, so the
// subcontractor is never asked to resubmit a file that is still valid.
export function buildDocumentRequestEmail({ subcontractor, items = [], note = '' }) {
  const name = subcontractor?.name || 'there';
  const plural = items.length > 1;
  const subject = items.length === 1
    ? `Action Required: Updated ${items[0].label} needed`
    : `Action Required: ${items.length} compliance documents need updating`;

  const rows = items
    .map((item) => `<tr>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#141d2e;">${item.label}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#6a7181;">${formatDate(item.expiry)}</td>
    </tr>`)
    .join('');

  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#141d2e;line-height:1.6;">
    <h2 style="margin:0 0 4px;font-size:20px;">${plural ? 'Compliance documents need updating' : 'Compliance document needs updating'}</h2>
    <p style="color:#6a7181;margin:0 0 20px;">Please send us the updated ${plural ? 'documents' : 'document'} below.</p>
    <p>Hello ${name},</p>
    <p>Our records show that the following ${plural ? 'documents are' : 'document is'} no longer current:</p>
    <table style="width:100%;border-collapse:collapse;margin:12px 0 20px;font-size:14px;">
      <thead>
        <tr>
          <th style="text-align:left;padding:8px 12px;background:#f6f7f9;color:#6a7181;font-size:12px;text-transform:uppercase;letter-spacing:0.04em;">Document</th>
          <th style="text-align:left;padding:8px 12px;background:#f6f7f9;color:#6a7181;font-size:12px;text-transform:uppercase;letter-spacing:0.04em;">Expired</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    ${note ? `<p style="background:#f6f7f9;border-radius:10px;padding:12px 16px;">${note.replace(/</g, '&lt;').replace(/\n/g, '<br/>')}</p>` : ''}
    <p>Please reply to this email with the updated ${plural ? 'documents' : 'document'}. Everything else on your file is still valid, so nothing else is needed.</p>
    <p style="margin-bottom:0;">Thank you,<br/>Tri Coast Renovations</p>
  </div>`;

  return { subject, html };
}