import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { buildCatalogIndex, syncTemplateServiceLines } from '../../shared/templatePricingSync.ts';

/**
 * Re-prices saved quote templates from the live service catalog.
 *
 * Called with no arguments it sweeps every template; called with
 * `service_numbers` it only looks at the catalog rows that just changed, which
 * is how the catalog-change workflow keeps the sweep cheap.
 *
 * Only pricing fields are written. When a service is priced per region, a
 * pricing field every regional row agrees on is synced and a field they
 * disagree on keeps the template's stored value (a template stores no region),
 * so another region's price is never written onto a template. A template that
 * already matches the catalog is never rewritten.
 */

const PAGE_SIZE = 500;
const MAX_PAGES = 400;
const UPDATE_CHUNK = 200;
const ALLOWED_ROLES = new Set(['admin', 'data_admin']);

async function loadAll(entityApi: any, query: any, sort: string) {
  const rows: any[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await entityApi.filter(query, { limit: PAGE_SIZE, sort, cursor });
    rows.push(...(result?.items || []));
    if (!result?.has_more || !result?.next_cursor) break;
    cursor = result.next_cursor;
  }
  return rows;
}

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((error) => (error?.status === 401 ? null : Promise.reject(error)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ALLOWED_ROLES.has(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const serviceNumbers = (Array.isArray(body?.service_numbers) ? body.service_numbers : [])
      .map((value: unknown) => String(value ?? '').trim())
      .filter(Boolean);
    const dryRun = Boolean(body?.dry_run);

    const svc = base44.asServiceRole.entities;
    const catalogQuery = serviceNumbers.length ? { service_number: { $in: serviceNumbers } } : {};
    const services = await loadAll(svc.Services, catalogQuery, 'created_date');

    if (!services.length) {
      return Response.json({
        success: true,
        services: 0,
        templates_scanned: 0,
        templates_updated: 0,
        lines_updated: 0,
        partially_priced_lines: 0,
        dry_run: dryRun,
      });
    }

    const index = buildCatalogIndex(services);
    const templates = await loadAll(svc.QuoteTemplate, {}, 'created_date');

    const updates: any[] = [];
    let linesUpdated = 0;
    let partiallyPricedLines = 0;

    for (const template of templates) {
      const result = syncTemplateServiceLines(template, index);
      partiallyPricedLines += result.partial;
      if (!result.changed) continue;
      linesUpdated += result.changed;
      updates.push({ id: template.id, service_lines: result.service_lines });
    }

    if (!dryRun) {
      for (let i = 0; i < updates.length; i += UPDATE_CHUNK) {
        await svc.QuoteTemplate.bulkUpdate(updates.slice(i, i + UPDATE_CHUNK));
      }
    }

    return Response.json({
      success: true,
      services: services.length,
      templates_scanned: templates.length,
      templates_updated: updates.length,
      lines_updated: linesUpdated,
      partially_priced_lines: partiallyPricedLines,
      dry_run: dryRun,
    });
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Template pricing sync failed' }, { status: 500 });
  }
}