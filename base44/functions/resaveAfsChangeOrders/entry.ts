import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import {
  afsServiceBaseName,
  isLegacyAfsServiceWording,
  normAfsText,
  planAfsServiceWordingFixes,
} from '../../shared/afsServiceWording.ts';

// One-time (re-runnable) repair for AFS change orders saved before change lines
// stored the configured service wording: those rows repeated the internal change
// label ("Added service — X") in their description, so the AFS contract printed
// that label instead of the service description. This rewrites only those rows,
// taking the wording from the parent contract's own service line and then the
// service catalog. Rows whose wording cannot be recovered are left untouched —
// the contract already falls back to the line-item name for them.
//
// Admin / data_admin only, and a dry run unless { dry_run: false } is passed.

const ADMIN_ROLES = ['admin', 'data_admin'];

// Entity reads return a plain array when no paging options are passed.
const asArray = (res: any) => (Array.isArray(res) ? res : (res?.items || []));

const chunk = (items: any[], size: number) => {
  const out: any[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

export default async function (req: Request): Promise<Response> {
  let step = 'init';
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ADMIN_ROLES.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const dryRun = body?.dry_run !== false;
    const svc = base44.asServiceRole;

    step = 'addons';
    const addons = asArray(await svc.entities.Quote.filter({ renovation_type: 'AFS Add-on' }));
    const addonById = new Map(addons.map((a: any) => [a.id, a]));

    step = 'serviceRows';
    const serviceRows = asArray(await svc.entities.ServiceLineItem.filter({
      $or: [{ category: 'AFS Service Adjustment' }, { service_type: 'AFS Service Adjustment' }],
    }));
    const addonLines = serviceRows.filter((line: any) => line && addonById.has(line.quote_id));
    const legacyLines = addonLines.filter((line: any) => !line.is_custom && isLegacyAfsServiceWording(line));

    if (legacyLines.length === 0) {
      return Response.json({ dry_run: dryRun, addons: addons.length, scanned: addonLines.length, legacy: 0, resolved: 0, updated: 0, unresolved: 0, changes: [] });
    }

    // Parent contract lines: the wording each removed/adjusted service had on
    // the sold job, which is what the AFS configurator shows for it.
    step = 'parentLines';
    const parentIds = [...new Set(legacyLines.map((line: any) => addonById.get(line.quote_id)?.parent_quote_id).filter(Boolean))] as string[];
    const parentLinesByQuoteId: Record<string, any[]> = {};
    for (const ids of chunk(parentIds, 10)) {
      const rows = asArray(await svc.entities.ServiceLineItem.filter({ quote_id: { $in: ids } }));
      rows.forEach((row: any) => {
        if (!row?.quote_id) return;
        (parentLinesByQuoteId[row.quote_id] ||= []).push(row);
      });
    }

    // Catalog entries for the added services, which came from the catalog.
    step = 'catalog';
    const catalogByName: Record<string, any[]> = {};
    const names = [...new Set(legacyLines.map((line: any) => afsServiceBaseName(line)).filter(Boolean))] as string[];
    for (const nameChunk of chunk(names, 8)) {
      const rows = asArray(await svc.entities.Services.filter({ line_item: { $in: nameChunk } }));
      rows.forEach((row: any) => {
        const key = normAfsText(row?.line_item);
        if (!key) return;
        (catalogByName[key] ||= []).push(row);
      });
    }

    // The job's renovation type and region decide which catalog entry supplies
    // the wording when the same service name exists in several regions.
    step = 'parents';
    const contextByQuoteId: Record<string, any> = {};
    const parents: any[] = [];
    for (const ids of chunk(parentIds, 20)) {
      parents.push(...asArray(await svc.entities.Quote.filter({ id: { $in: ids } })));
    }
    const parentById = new Map(parents.map((p: any) => [p.id, p]));
    for (const addon of addons) {
      const parent: any = parentById.get(addon.parent_quote_id);
      contextByQuoteId[addon.id] = {
        renovationType: parent?.renovation_type || '',
        region: parent?.region || addon.region || '',
      };
    }

    step = 'plan';
    const fixes = planAfsServiceWordingFixes({ lines: legacyLines, parentLinesByQuoteId, catalogByName, contextByQuoteId });

    step = 'update';
    if (!dryRun && fixes.length > 0) {
      for (const batch of chunk(fixes, 100)) {
        await svc.entities.ServiceLineItem.bulkUpdate(batch.map((fix: any) => ({ id: fix.id, description: fix.to })));
      }
    }

    const fixedIds = new Set(fixes.map((fix: any) => fix.id));
    return Response.json({
      dry_run: dryRun,
      addons: addons.length,
      scanned: addonLines.length,
      legacy: legacyLines.length,
      resolved: fixes.length,
      updated: dryRun ? 0 : fixes.length,
      unresolved: legacyLines.length - fixes.length,
      changes: fixes.slice(0, 15),
      unresolved_samples: legacyLines
        .filter((line: any) => !fixedIds.has(line.id))
        .slice(0, 10)
        .map((line: any) => ({ id: line.id, line_item_name: line.line_item_name })),
    });
  } catch (error: any) {
    return Response.json({ error: error.message, step }, { status: 500 });
  }
}