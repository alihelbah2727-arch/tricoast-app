import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { SCOPE_WRITE_STAFF_ROLES, loadScopeWriteContext } from '../../shared/installerScopeWrites.ts';

/**
 * Saves (or clears) the price a subcontractor hands their installer for one line
 * item, or for a trade's whole total.
 *
 * The job's own approved installer pricing is never touched: the saved price lives
 * in InstallerScopePriceOverride and is shown only on the installer's scope link
 * and in the Subcontractor Hub's Scope Documents panel. A subcontractor may only
 * price the trades assigned to their own company on that job; staff roles may
 * price any trade.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const role = user.role || 'user';
    if (role !== 'subcontractor' && !SCOPE_WRITE_STAFF_ROLES.includes(role)) {
      return Response.json({ error: 'Not allowed to change installer pricing' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const quoteId = (body.quoteId || '').toString().trim();
    const trade = (body.trade || '').toString().trim();
    const lineItemId = (body.lineItemId || '').toString().trim();
    if (!quoteId || !trade) {
      return Response.json({ error: 'quoteId and trade are required' }, { status: 400 });
    }

    const svc = base44.asServiceRole;

    const context = await loadScopeWriteContext(svc, user, quoteId, trade);
    if (context.error) return Response.json({ error: context.error }, { status: context.status });
    const quote = context.quote;

    const existing = await svc.entities.InstallerScopePriceOverride.filter(
      { quote_id: quote.id, trade, line_item_id: lineItemId },
      null,
      1,
    );
    const current = (existing || [])[0] || null;

    // An empty price clears the override, so the installer sees the approved price again.
    if (body.price === null || body.price === undefined || body.price === '') {
      if (current) await svc.entities.InstallerScopePriceOverride.delete(current.id);
      return Response.json({ success: true, cleared: true });
    }

    const price = Number(body.price);
    if (!Number.isFinite(price)) return Response.json({ error: 'Price must be a number' }, { status: 400 });

    const payload = {
      quote_id: quote.id,
      trade,
      line_item_id: lineItemId,
      price,
      subcontractor_name: (quote.trade_contractors || {})[trade] || '',
      updated_by_email: user.email || '',
      updated_by_name: user.full_name || '',
      updated_at: new Date().toISOString(),
    };

    const saved = current
      ? await svc.entities.InstallerScopePriceOverride.update(current.id, payload)
      : await svc.entities.InstallerScopePriceOverride.create(payload);

    return Response.json({ success: true, override: saved });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}