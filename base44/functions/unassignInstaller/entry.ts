import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { SCOPE_WRITE_STAFF_ROLES, loadScopeWriteContext } from '../../shared/installerScopeWrites.ts';

const normName = (v) => (v || '').toString().trim().replace(/\s+/g, ' ').toLowerCase();
const cleanIds = (v) => (Array.isArray(v) ? [...new Set(v.map((x) => (x || '').toString().trim()).filter(Boolean))] : []);

/**
 * Unassigns an installer from a job's trade scope.
 *
 * Unassigning a line is not just a display change: the installer's pay for the
 * affected lines is removed, and those lines leave the installer's scope links,
 * so no payout stays attached to a line nobody is assigned to. An empty
 * installerName clears every installer on the trade. Allocations belonging to
 * other installers on other lines are left untouched, and the trade's approved
 * pricing is never changed.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const role = user.role || 'user';
    if (role !== 'subcontractor' && !SCOPE_WRITE_STAFF_ROLES.includes(role)) {
      return Response.json({ error: 'Not allowed to change installer assignments' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const quoteId = (body.quoteId || '').toString().trim();
    const trade = (body.trade || '').toString().trim();
    const installerName = normName(body.installerName);
    const unassignIds = cleanIds(body.lineItemIds);
    const tradeIds = cleanIds(body.tradeLineIds);
    if (!quoteId || !trade) {
      return Response.json({ error: 'quoteId and trade are required' }, { status: 400 });
    }

    const svc = base44.asServiceRole;

    const context = await loadScopeWriteContext(svc, user, quoteId, trade);
    if (context.error) return Response.json({ error: context.error }, { status: context.status });
    const quote = context.quote;

    const idSet = new Set(unassignIds);
    const clearAll = idSet.size === 0;

    // 1. Pay: an installer who no longer holds these lines is no longer paid for them.
    const allocations = await svc.entities.InstallerPayAllocation.filter({ quote_id: quote.id, trade }, null, 500);
    const stale = (allocations || []).filter((a) => {
      if (installerName && normName(a.installer_name) !== installerName) return false;
      return clearAll || idSet.has(a.line_item_id);
    });
    for (const a of stale) {
      await svc.entities.InstallerPayAllocation.delete(a.id);
    }

    // 2. Assignment: those lines leave the installer's links, so the unassignment
    //    survives a reload. A link with no lines left is revoked.
    const links = await svc.entities.InstallerScopeLink.filter({ quote_id: quote.id, trade }, '-created_date', 200);
    let revokedLinks = 0;
    for (const link of links || []) {
      if (link.revoked) continue;
      if (installerName && normName(link.installer_name) !== installerName) continue;
      const stored = Array.isArray(link.line_item_ids) ? link.line_item_ids : [];
      // An empty list means the link covers the whole trade, so the trade's own
      // line ids are used to work out what is left after the unassignment.
      const covered = stored.length ? stored : tradeIds;
      const remaining = covered.filter((id) => !idSet.has(id));
      if (!clearAll && remaining.length === covered.length) continue;
      if (remaining.length === 0) {
        await svc.entities.InstallerScopeLink.update(link.id, { revoked: true });
        revokedLinks += 1;
      } else {
        await svc.entities.InstallerScopeLink.update(link.id, { line_item_ids: remaining });
      }
    }

    return Response.json({
      success: true,
      removed_allocations: stale.length,
      revoked_links: revokedLinks,
    });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}