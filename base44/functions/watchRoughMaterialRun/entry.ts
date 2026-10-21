import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { sweepRoughMaterialRuns, tickRoughMaterialRun } from '../../shared/roughMaterialRun.ts';

/**
 * Keeps rough materials generation runs moving.
 *
 * Called two ways:
 *  - while a generation dialog is open: { run_id } — one short step for that run, which
 *    continues the advisor if its turn ended before the list was saved;
 *  - by the "Drive Rough Materials Runs" schedule: no payload — a sweep over every run still
 *    in flight, so a run finishes even with nobody watching it.
 *
 * Each call inspects state, reports progress and returns immediately, so no request is ever
 * held open by a long generation.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const runId = body?.run_id;

    if (!runId) {
      // Sweep mode — the schedule calls this as an app admin.
      if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
      const results = await sweepRoughMaterialRuns(base44);
      return Response.json({ success: true, swept: results.length, results });
    }

    // Single-run mode: the caller must be allowed to see the run (entity rules decide),
    // then the step itself runs with the service role.
    const visible = await base44.entities.RoughMaterialRun.get(runId).catch(() => null);
    if (!visible) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const result = await tickRoughMaterialRun(base44, runId, { force: !!body?.force, progress: body?.progress || null });
    return Response.json({ success: true, run_id: runId, ...result });
  } catch (error: any) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}