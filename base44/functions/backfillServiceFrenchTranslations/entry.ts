import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

const FR_PAIRS = [
  ['title_fr', 'title'],
  ['line_item_fr', 'line_item'],
  ['description_fr', 'description'],
  ['labour_description_fr', 'labour_description'],
  ['plumbing_description_fr', 'plumbing_description'],
  ['electrical_description_fr', 'electrical_description'],
  ['hvac_description_fr', 'hvac_description'],
];

const BATCH = 20;

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    let body: any = {};
    try { body = await req.json(); } catch { body = {}; }
    const skip = Number(body.skip) || 0;
    const window = Number(body.window) || 250;

    const svc = base44.asServiceRole;
    // Sort by created_date (stable, immutable) so skip pagination reliably covers the full
    // catalog — the default sort shifts as records are updated, causing higher skips to
    // re-read already-translated records instead of advancing.
    const slice = await svc.entities.Services.list('created_date', window, skip);
    const needing = slice.filter((r: any) =>
      FR_PAIRS.some(([fr, en]) => !String(r[fr] || '').trim() && String(r[en] || '').trim())
    );

    let updated = 0;
    let llmCalls = 0;
    let errors = 0;

    for (let i = 0; i < needing.length; i += BATCH) {
      const chunk = needing.slice(i, i + BATCH);
      const toTranslate: Record<string, string> = {};
      chunk.forEach((r: any) => {
        FR_PAIRS.forEach(([fr, en]) => {
          if (!String(r[fr] || '').trim() && String(r[en] || '').trim()) {
            toTranslate[`${r.id}__${fr}`] = r[en];
          }
        });
      });
      if (Object.keys(toTranslate).length === 0) continue;

      const properties: any = {};
      Object.keys(toTranslate).forEach((k) => { properties[k] = { type: 'string' }; });

      try {
        const res = await svc.integrations.Core.InvokeLLM({
          prompt: `Translate the following renovation service text from English to Canadian French (Quebec French). Preserve construction/renovation terminology and product names. Return ONLY a JSON object mapping each key to its French translation. ${JSON.stringify(toTranslate)}`,
          response_json_schema: { type: 'object', properties, required: Object.keys(toTranslate) },
        });
        const parsed = typeof res === 'string' ? JSON.parse(res) : res;
        const updatesById: Record<string, any> = {};
        Object.keys(toTranslate).forEach((key) => {
          const [id, field] = key.split('__');
          const val = parsed && typeof parsed[key] === 'string' ? parsed[key].trim() : '';
          if (val) {
            if (!updatesById[id]) updatesById[id] = { id };
            updatesById[id][field] = val;
          }
        });
        const updates = Object.values(updatesById);
        if (updates.length > 0) {
          for (let j = 0; j < updates.length; j += 500) {
            await svc.entities.Services.bulkUpdate(updates.slice(j, j + 500));
          }
          updated += updates.length;
        }
        llmCalls++;
      } catch (e) {
        errors++;
      }
    }

    const isEnd = slice.length < window;
    return Response.json({
      skip,
      window,
      fetched: slice.length,
      needing: needing.length,
      updated,
      llmCalls,
      errors,
      nextSkip: skip + slice.length,
      isEnd,
    });
  } catch (error: any) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}