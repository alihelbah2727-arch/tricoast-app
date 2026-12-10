import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { SCOPE_WRITE_STAFF_ROLES, loadScopeWriteContext } from '../../shared/installerScopeWrites.ts';

/**
 * Saves (or clears) what one installer is paid for a single line of a job's
 * trade scope. The pay lives in InstallerPayAllocation, gives the subcontractor
 * their remaining balance on that trade, and is the amount that installer's own
 * scope link shows in place of the trade's installer price. It never changes the
 * job's customer pricing.
 *
 * A subcontractor may only allocate pay on the trades assigned to their own
 * company on that job; staff roles may allocate on any trade.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const role = user.role || 'user';
    if (role !== 'subcontractor' && !SCOPE_WRITE_STAFF_ROLES.includes(role)) {
      return Response.json({ error: 'Not allowed to change installer pay' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const quoteId = (body.quoteId || '').toString().trim();
    const trade = (body.trade || '').toString().trim();
    const lineItemId = (body.lineItemId || '').toString().trim();
    const installerName = (body.installerName || '').toString().trim();
    if (!quoteId || !trade || !lineItemId) {
      return Response.json({ error: 'quoteId, trade and lineItemId are required' }, { status: 400 });
    }

    const svc = base44.asServiceRole;

    const context = await loadScopeWriteContext(svc, user, quoteId, trade);
    if (context.error) return Response.json({ error: context.error }, { status: context.status });
    const quote = context.quote;

    const existing = await svc.entities.InstallerPayAllocation.filter(
      { quote_id: quote.id, trade, line_item_id: lineItemId },
      null,
      1,
    );
    const current = (existing || [])[0] || null;

    // An empty amount clears the allocation for that line.
    if (body.amount === null || body.amount === undefined || body.amount === '') {
      if (current) await svc.entities.InstallerPayAllocation.delete(current.id);
      return Response.json({ success: true, cleared: true });
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      return Response.json({ error: 'Amount must be a positive number' }, { status: 400 });
    }

    const payload = {
      quote_id: quote.id,
      trade,
      line_item_id: lineItemId,
      installer_name: installerName,
      amount,
      subcontractor_name: (quote.trade_contractors || {})[trade] || '',
      updated_by_email: user.email || '',
      updated_by_name: user.full_name || '',
      updated_at: new Date().toISOString(),
    };

    const saved = current
      ? await svc.entities.InstallerPayAllocation.update(current.id, payload)
      : await svc.entities.InstallerPayAllocation.create(payload);

    return Response.json({ success: true, allocation: saved });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}