import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { normalizePricingOptions, primaryPricingMode } from '../../shared/installerPricing.ts';

/**
 * Creates a shareable installer scope link.
 *
 * Scheduling assigns a subcontractor to a trade on a sold job; this function
 * lets that subcontractor hand the trade scope of work to one of their own
 * installers as a no-sign-in link, with the pricing options chosen for the
 * trade (a totals treatment, line item total amounts, and the General Labour
 * scope, in any combination).
 *
 * Only the subcontractor assigned to that trade on that job may issue a link,
 * and only for an installer on their own roster. Admins may issue links too.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const role = user.role || 'user';
    if (role !== 'subcontractor' && role !== 'admin') {
      return Response.json({ error: 'Only the assigned subcontractor can share a scope link' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const quoteId = (body.quoteId || '').toString().trim();
    const trade = (body.trade || '').toString().trim();
    const installerName = (body.installerName || '').toString().trim();
    // Scheduling saves the trade's pricing options on assignment; the panel
    // sends them here (an explicit choice on the panel always wins).
    const pricingOptions = normalizePricingOptions(body.pricingOptions ?? body.pricingMode);
    const pricingMode = primaryPricingMode(pricingOptions);

    // The installer may be responsible for only some lines of the trade.
    const lineItemIds = Array.isArray(body.lineItemIds)
      ? [...new Set(body.lineItemIds.map((v) => (v || '').toString().trim()).filter(Boolean))].slice(0, 500)
      : [];

    if (!quoteId || !trade || !installerName) {
      return Response.json({ error: 'quoteId, trade and installerName are required' }, { status: 400 });
    }

    const svc = base44.asServiceRole;

    const quote = await svc.entities.Quote.get(quoteId).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!quote) return Response.json({ error: 'Job not found' }, { status: 404 });

    const assignedName = (quote.trade_contractors || {})[trade];
    if (!assignedName) {
      return Response.json({ error: `No subcontractor is assigned to ${trade} on this job` }, { status: 400 });
    }

    // Resolve the signed-in subcontractor company. Subcontractor accounts sign in
    // with any email on the company record (primary contact, a contact, or one of
    // the installers), which is how the contractor dashboard resolves them too.
    const email = (user.email || '').toLowerCase();
    const subs = await svc.entities.Subcontractor.filter({ is_active: true }, null, 500).catch(() => []);
    const sub = (subs || []).find((s) => {
      if ((s.email || '').toLowerCase() === email) return true;
      if ((s.installer_email || '').toLowerCase() === email) return true;
      if ((s.contacts || []).some((c) => (c.email || '').toLowerCase() === email)) return true;
      return (s.installers || []).some((i) => (i.email || '').toLowerCase() === email);
    });

    if (role !== 'admin') {
      if (!sub) return Response.json({ error: 'No subcontractor company is linked to your account' }, { status: 403 });
      if ((sub.name || '').trim().toLowerCase() !== (assignedName || '').trim().toLowerCase()) {
        return Response.json({ error: `You are not the assigned subcontractor for ${trade} on this job` }, { status: 403 });
      }
      const roster = [
        sub.installer_name,
        ...(sub.installers || []).map((i) => i.name),
      ].filter(Boolean).map((n) => n.trim().toLowerCase());
      if (!roster.includes(installerName.toLowerCase())) {
        return Response.json({ error: 'That installer is not on your installer list' }, { status: 400 });
      }
    }

    const installer = (sub?.installers || []).find((i) => (i.name || '').trim().toLowerCase() === installerName.toLowerCase());

    const token = `${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '')}`;

    const record = await svc.entities.InstallerScopeLink.create({
      token,
      quote_id: quote.id,
      quote_number: quote.quote_number || '',
      customer_name: quote.customer_name || '',
      trade,
      subcontractor_id: sub?.id || '',
      subcontractor_name: sub?.name || assignedName,
      installer_name: installerName,
      installer_email: installer?.email || '',
      line_item_ids: lineItemIds,
      pricing_mode: pricingMode,
      pricing_options: pricingOptions,
      revoked: false,
      view_count: 0,
      created_by_email: user.email || '',
      created_by_name: user.full_name || user.email || '',
    });

    return Response.json({ success: true, id: record.id, token, line_item_ids: lineItemIds, path: `/installer-scope/${token}` });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}