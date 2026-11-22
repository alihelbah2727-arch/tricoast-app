import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Only admins / finance / contract_admin can review suggestions
    const allowedRoles = ['admin', 'finance', 'contract_admin'];
    if (!allowedRoles.includes(user.role)) {
      return Response.json({ error: 'Forbidden — admin only' }, { status: 403 });
    }

    const { suggestion_id, decision, notes, placement } = await req.json();
    if (!suggestion_id || !decision || !['approve', 'reject'].includes(decision)) {
      return Response.json({ error: 'Invalid request — suggestion_id and decision (approve/reject) required' }, { status: 400 });
    }

    // Load the suggestion with the service role so any eligible admin can review it
    // regardless of ownership.
    const suggestion = await base44.asServiceRole.entities.ServiceCatalogSuggestion.get(suggestion_id);
    if (!suggestion) {
      return Response.json({ error: 'Suggestion not found' }, { status: 404 });
    }
    if (suggestion.status !== 'pending') {
      return Response.json({ error: `Suggestion already ${suggestion.status}` }, { status: 409 });
    }

    const reviewedAt = new Date().toISOString();
    let catalogEntryId = null;

    if (decision === 'approve') {
      // Admin assigns placement (renovation type(s), service title, region(s))
      // and pricing at approval time. Both renovation_type and region may be a
      // single value (legacy) or an array — one catalog entry is created per
      // renovation_type × region combination so the item is available everywhere
      // the admin placed it. Use the service role to cover finance/contract_admin
      // reviewers too (Services create is admin-only via user-scoped RLS).
      const p = placement || {};
      const num = (v) => (typeof v === 'number' && !isNaN(v)) ? v : 0;
      let renoTypes = Array.isArray(p.renovation_types) && p.renovation_types.length
        ? p.renovation_types
        : (p.renovation_type ? [p.renovation_type] : (suggestion.renovation_type ? [suggestion.renovation_type] : ['']));
      renoTypes = [...new Set(renoTypes.filter(Boolean))];
      let regions = Array.isArray(p.regions) && p.regions.length
        ? p.regions
        : (p.region ? [p.region] : (suggestion.region ? [suggestion.region] : ['']));
      regions = [...new Set(regions.filter(Boolean))];
      const catalogEntryIds = [];
      for (const renovation_type of renoTypes) {
        for (const region of regions) {
          const str = (v) => (typeof v === 'string' ? v.trim() : '');
          const created = await base44.asServiceRole.entities.Services.create({
            line_item: (p.line_item || suggestion.line_item || '').trim() || suggestion.line_item,
            description: (p.description ?? suggestion.description ?? '').trim(),
            renovation_type,
            title: p.service_type || '',
            region,
            unit_price: num(p.unit_price),
            labour: num(p.labour),
            plumbing: num(p.plumbing),
            electrical: num(p.electrical),
            hvac: num(p.hvac),
            labour_description: str(p.labour_description),
            plumbing_description: str(p.plumbing_description),
            electrical_description: str(p.electrical_description),
            hvac_description: str(p.hvac_description),
          });
          catalogEntryIds.push(created.id);
        }
      }
      catalogEntryId = catalogEntryIds[0] || null;
    }

    await base44.asServiceRole.entities.ServiceCatalogSuggestion.update(suggestion_id, {
      status: decision === 'approve' ? 'approved' : 'rejected',
      admin_notes: notes || '',
      reviewed_by_email: user.email,
      reviewed_at: reviewedAt,
      catalog_entry_id: catalogEntryId,
    });

    // Email the consultant the decision (best-effort — never block the response)
    if (suggestion.submitted_by_email) {
      try {
        const approved = decision === 'approve';
        const subject = approved
          ? `Service Catalog Suggestion Approved — "${suggestion.line_item}"`
          : `Service Catalog Suggestion Update — "${suggestion.line_item}"`;
        const body = `
          <div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;">
            <h2 style="color:${approved ? '#1B2A4A' : '#7a3b1b'};">
              ${approved ? 'Suggestion Approved' : 'Suggestion Rejected'}
            </h2>
            <p>Hi ${suggestion.submitted_by_name || 'there'},</p>
            <p>
              Your suggested Service Catalog line item
              <strong>"${suggestion.line_item}"</strong>
              ${approved ? 'has been <strong>approved</strong> and is now available in the Service Catalog.' : 'was <strong>rejected</strong>.'}
            </p>
            ${suggestion.description ? `<p style="color:#555;"><em>Description:</em> ${suggestion.description}</p>` : ''}
            ${notes ? `<p style="background:#f6f7f8;padding:10px 14px;border-radius:8px;"><strong>Admin notes:</strong> ${notes}</p>` : ''}
            <p style="font-size:12px;color:#888;margin-top:20px;">
              Submitted from quote ${suggestion.quote_number || '—'}
              ${suggestion.renovation_type ? ` · ${suggestion.renovation_type}` : ''}
              ${suggestion.region ? ` · ${suggestion.region}` : ''}
            </p>
          </div>
        `;
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: suggestion.submitted_by_email,
          subject,
          body,
        });
      } catch (emailErr) {
        console.error('reviewServiceCatalogSuggestion: failed to email consultant:', emailErr);
      }
    }

    return Response.json({
      success: true,
      status: decision === 'approve' ? 'approved' : 'rejected',
      catalog_entry_id: catalogEntryId,
      catalog_entry_ids: catalogEntryId ? [catalogEntryId] : [],
    });
  } catch (error) {
    console.error('reviewServiceCatalogSuggestion error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}