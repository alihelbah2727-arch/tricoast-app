// Post-run integrity audit for a completed backup run.
//
// Re-checks the run against the plan it started with (every data set in that plan present), the
// per-entity record counts, the S3 object listing and the manifest. If anything is missing
// or fails, the run is marked incomplete (downgraded from completed to partial) and
// administrators are notified. Data sets added to the backup plan while the run was in flight
// are reported as a note on the run instead, because no run can export a data set that did not
// exist when it began. Idempotent: a run already partial or failed is not
// re-downgraded or re-notified, so a repeat audit (or the workflow re-firing) does nothing.
//
// Invoked automatically by the "Audit Backup Run on Completion" workflow whenever a BackupRun
// reaches a final state, and callable directly by an administrator. It reads through the
// service role and touches only the BackupRun record; no production record is modified.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { BACKUP_ENTITY_NAMES, manifestKeyFor, entityPartKey } from '../../shared/backupPlan.ts';
import { readAwsConfig, createS3Client, headBucket, listObjects } from '../../shared/s3BackupClient.ts';
import { sendBackupAlert, writeBackupAudit } from '../../shared/backupAutomation.ts';

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const runId = body.run_id || body.runId;
    if (!runId) return Response.json({ error: 'run_id is required' }, { status: 400 });

    const run = await base44.asServiceRole.entities.BackupRun.get(runId);
    if (!run) return Response.json({ error: 'Backup run not found' }, { status: 404 });

    // The run's own plan: entity_progress is seeded from BACKUP_ENTITY_NAMES when the run is
    // created, so it records exactly what this run set out to export.
    const progress = run.entity_progress || [];
    const runPlan = progress.length ? progress.map((e) => e.name) : BACKUP_ENTITY_NAMES.slice();
    const runPlanSet = new Set(runPlan);
    const livePlanSet = new Set(BACKUP_ENTITY_NAMES);
    const missingEntities = progress.filter((e) => e.status !== 'completed').map((e) => e.name);
    const addedSinceStart = BACKUP_ENTITY_NAMES.filter((n) => !runPlanSet.has(n));
    const removedSinceStart = runPlan.filter((n) => !livePlanSet.has(n));
    const countShortfalls = progress
      .filter((e) => e.expected_records != null && Number(e.records) < Number(e.expected_records))
      .map((e) => ({ name: e.name, expected: e.expected_records, records: e.records }));

    // Re-list the run's S3 prefix and verify every part file and the manifest against it.
    const { config, missing } = readAwsConfig((n) => secrets.get(n));
    let s3Ok = false;
    let s3Error = '';
    let objectsFound = 0;
    let missingParts = 0;
    let sizeMismatches = 0;
    let manifestPresent = false;
    if (missing.length) {
      s3Error = 'Missing AWS configuration secret(s): ' + missing.join(', ');
    } else {
      const s3 = createS3Client(config);
      const head = await headBucket(s3, config);
      if (!head.ok) {
        s3Error = 'Bucket not reachable: ' + head.error;
      } else {
        const listing = await listObjects(s3, config, run.prefix);
        if (!listing.ok) {
          s3Error = 'S3 list failed: ' + listing.error;
        } else {
          const map = new Map(listing.objects.map((o) => [o.key, o]));
          objectsFound = listing.objects.length;
          manifestPresent = map.has(manifestKeyFor(run.prefix));
          for (const entry of progress) {
            for (let i = 0; i < (entry.part_sizes || []).length; i++) {
              const key = entityPartKey(run.prefix, entry.name, i + 1);
              const obj = map.get(key);
              if (!obj) missingParts += 1;
              else if (Number(obj.size) !== Number(entry.part_sizes[i])) sizeMismatches += 1;
            }
          }
          s3Ok = true;
        }
      }
    }

    const passed =
      missingEntities.length === 0 &&
      countShortfalls.length === 0 &&
      s3Ok &&
      missingParts === 0 &&
      sizeMismatches === 0 &&
      manifestPresent;

    if (passed) {
      const additionNote = addedSinceStart.length
        ? addedSinceStart.length + ' data set(s) added to the backup plan after this run started (' +
          addedSinceStart.join(', ') + ') — first covered by the next run'
        : '';
      const notes = Array.isArray(run.notes) ? run.notes : [];
      const alreadyNoted = notes.some((n) => String(n).includes('added to the backup plan after this run started'));
      if (additionNote && !alreadyNoted) {
        await base44.asServiceRole.entities.BackupRun.update(run.id, { notes: [...notes, additionNote] });
      }

      await writeBackupAudit(base44, 'audit_passed', {
        severity: 'info',
        message:
          'Post-run audit passed: all ' + runPlan.length + ' data sets in the run\'s plan present, ' +
          objectsFound + ' S3 objects listed, manifest intact' + (additionNote ? '; ' + additionNote : ''),
        run_id: run.id,
        actor_email: user.email,
        detail: {
          entities_expected: runPlan.length,
          added_since_start: addedSinceStart,
          removed_since_start: removedSinceStart,
          objects_listed: objectsFound,
          manifest: manifestPresent,
        },
      });
      return Response.json({
        ok: true,
        passed: true,
        run_id: run.id,
        entities_expected: runPlan.length,
        added_since_start: addedSinceStart,
        removed_since_start: removedSinceStart,
        objects_listed: objectsFound,
        manifest: manifestPresent,
        note: additionNote || undefined,
      });
    }

    const problems: string[] = [];
    if (missingEntities.length)
      problems.push(missingEntities.length + " data set(s) in the run's plan did not complete: " + missingEntities.join(', '));
    if (countShortfalls.length)
      problems.push(countShortfalls.length + ' data set(s) with record shortfalls: ' + countShortfalls.map((s) => s.name + ' (' + s.records + '/' + s.expected + ')').join(', '));
    if (!s3Ok) problems.push('S3 verification unavailable: ' + s3Error);
    if (missingParts) problems.push(missingParts + ' part file(s) missing from S3');
    if (sizeMismatches) problems.push(sizeMismatches + ' part file(s) with a size mismatch');
    if (!manifestPresent) problems.push('manifest.json missing from S3');
    const message = 'Post-run audit failed: ' + problems.join('; ');

    const wasAlreadyFlagged = run.status === 'partial' || run.status === 'failed';
    const shouldDowngrade = run.status === 'completed';
    let updated = run;
    if (shouldDowngrade) {
      updated = await base44.asServiceRole.entities.BackupRun.update(run.id, {
        status: 'partial',
        verified: false,
        notes: [...(run.notes || []), message],
      });
    }

    await writeBackupAudit(base44, 'audit_failed', {
      severity: 'error',
      message,
      run_id: run.id,
      actor_email: user.email,
      detail: {
        missingEntities,
        addedSinceStart,
        removedSinceStart,
        countShortfalls,
        missingParts,
        sizeMismatches,
        manifestPresent,
        s3Ok,
        downgraded: shouldDowngrade,
      },
    });

    // Notify only the first time a run is flagged, so a repeat audit does not spam admins.
    if (!wasAlreadyFlagged) {
      await sendBackupAlert(base44, 'incomplete', updated);
    }

    return Response.json({
      ok: false,
      passed: false,
      run_id: run.id,
      downgraded: shouldDowngrade,
      problems,
      missingEntities,
      addedSinceStart,
      removedSinceStart,
      countShortfalls,
      objects_listed: objectsFound,
      manifest: manifestPresent,
      s3Ok,
    });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}