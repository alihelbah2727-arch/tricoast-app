// Isolated test-restore drill.
//
// Reads a small sample of records from a verified backup in S3 (read-only), replays the
// restore in memory and validates ids, field values, relationships and counts. This
// function has NO write path to any restorable entity: the only record it creates is the
// RestoreDrill audit row describing the drill, plus an entry in the backup audit log.
// Production restoration is not implemented anywhere.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { BACKUP_ENTITY_NAMES, manifestKeyFor, entityPartKey } from '../../shared/backupPlan.ts';
import { readAwsConfig, createS3Client, getObjectAsString } from '../../shared/s3BackupClient.ts';
import { writeBackupAudit } from '../../shared/backupAutomation.ts';
import {
  runRestoreDrill,
  SAMPLE_PER_ENTITY_DEFAULT,
  SAMPLE_PER_ENTITY_MAX,
  MAX_ENTITIES_PER_DRILL,
} from '../../shared/restoreDrill.ts';

const CONFIRM_PHRASE = 'RESTORE TEST';
const DEADLINE_MS = 80000;
const nowIso = () => new Date().toISOString();

// Never sampled, even into memory: they hold card data, passcodes or credentials.
const EXCLUDED = new Set(['CustomerCardVault', 'AppPasscode', 'RolePIN', 'VendorCredential', 'SecuritySettings']);

export default async function (req: Request): Promise<Response> {
  const started = Date.now();
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const prefix = String(body.prefix || '');
    const runId = String(body.run_id || '');
    const kind = body.kind === 'monthly' ? 'monthly' : 'daily';
    const runDate = String(body.date || '');
    const sampleSize = Math.min(SAMPLE_PER_ENTITY_MAX, Math.max(1, Number(body.sample_size || SAMPLE_PER_ENTITY_DEFAULT)));
    const requested: string[] = Array.isArray(body.entities) ? body.entities.map(String) : [];

    // Explicit confirmation is required before any restore operation.
    if (String(body.confirmation || '').trim() !== CONFIRM_PHRASE) {
      return Response.json({ error: 'Confirmation required: type "' + CONFIRM_PHRASE + '" to run the test restore.' }, { status: 400 });
    }
    // Production restore is not available. Any request for it is refused outright.
    if (body.target && body.target !== 'isolated') {
      return Response.json({ error: 'Production restore is not enabled. Only the isolated test restore is available.' }, { status: 403 });
    }
    if (!prefix.startsWith('backups/')) return Response.json({ error: 'Invalid recovery point' }, { status: 400 });

    const audit: { at: string; step: string; detail: string }[] = [];
    const log = (step: string, detail: string) => audit.push({ at: nowIso(), step, detail });
    log('confirmed', user.email + ' typed the confirmation phrase');
    log('isolation', 'Drill runs in memory only. No production write path is used.');

    const { config, missing } = readAwsConfig((name) => secrets.get(name));
    if (missing.length) return Response.json({ error: 'Missing AWS configuration secret(s): ' + missing.join(', ') }, { status: 500 });
    const s3 = createS3Client(config);

    const manifestGot = await getObjectAsString(s3, config, manifestKeyFor(prefix));
    if (!manifestGot.ok) return Response.json({ ok: false, error: 'Manifest could not be read: ' + (manifestGot.error || 'unknown') });
    let manifest: any;
    try {
      manifest = JSON.parse(manifestGot.text);
    } catch (e) {
      return Response.json({ ok: false, error: 'Manifest is not valid JSON' });
    }
    if (manifest.verification_status !== 'verified') {
      return Response.json({ ok: false, error: 'Only a verified backup can be test-restored.' }, { status: 409 });
    }
    log('manifest', 'Manifest read and verified (' + (manifest.entities || []).length + ' entities)');

    const manifestCounts: Record<string, number> = {};
    for (const entry of manifest.entities || []) manifestCounts[entry.name] = Number(entry.records ?? 0);

    // Default sample: the core operational chain, so relationships can actually be tested.
    const defaults = ['Customer', 'Lead', 'Quote', 'ServiceLineItem', 'MaterialLineItem', 'MaterialOrder', 'ScopeLineItem'];
    const chosen = (requested.length ? requested : defaults)
      .filter((name) => BACKUP_ENTITY_NAMES.includes(name) && !EXCLUDED.has(name) && (manifestCounts[name] ?? 0) > 0)
      .slice(0, MAX_ENTITIES_PER_DRILL);
    if (!chosen.length) return Response.json({ error: 'No restorable entities were selected.' }, { status: 400 });

    const samples: Record<string, any[]> = {};
    const readErrors: Record<string, string> = {};

    for (const name of chosen) {
      if (Date.now() - started > DEADLINE_MS) {
        readErrors[name] = 'Skipped: time budget reached';
        continue;
      }
      const got = await getObjectAsString(s3, config, entityPartKey(prefix, name, 1));
      if (!got.ok) {
        readErrors[name] = got.error || 'part 1 read failed';
        continue;
      }
      try {
        const part = JSON.parse(got.text);
        const records = (Array.isArray(part.records) ? part.records : []).filter((r: any) => r && typeof r.id === 'string');
        samples[name] = records.slice(0, sampleSize);
      } catch (e) {
        readErrors[name] = 'part 1 is not valid JSON';
      }
    }
    log('sample', 'Read ' + Object.keys(samples).length + ' entities, up to ' + sampleSize + ' records each');

    const result = runRestoreDrill({
      manifestCounts,
      samples,
      readErrors,
      entityNames: BACKUP_ENTITY_NAMES,
      sampleSize,
    });
    log('validated', result.summary);

    const record = await base44.asServiceRole.entities.RestoreDrill.create({
      run_id: runId,
      run_date: runDate,
      prefix,
      point_kind: kind,
      confirmed: true,
      executed_by_email: user.email,
      executed_by_name: user.full_name || user.email,
      executed_at: nowIso(),
      duration_ms: Date.now() - started,
      mode: 'in_memory_simulation',
      production_writes: 0,
      status: result.status,
      sample_size_per_entity: result.sample_size_per_entity,
      entities_sampled: result.entities_sampled,
      records_sampled: result.records_sampled,
      records_restored: result.records_restored,
      ids_preserved: false,
      id_map_size: result.id_map_size,
      field_mismatches: result.field_mismatches,
      relationship_checked: result.relationship_checked,
      relationship_rewritten: result.relationship_rewritten,
      relationship_outside_sample: result.relationship_outside_sample,
      relationship_broken: result.relationship_broken,
      count_mismatches: result.count_mismatches,
      checks: result.checks,
      per_entity: result.per_entity,
      errors: result.errors,
      limitations: result.limitations,
      audit,
      summary: result.summary,
    });

    await writeBackupAudit(base44, 'restore_drill_' + result.status, {
      severity: result.status === 'failed' ? 'error' : result.status === 'warning' ? 'warning' : 'info',
      message: 'Isolated test restore ' + result.status + ' for ' + (runDate || prefix) + ': ' + result.records_sampled + ' record(s) sampled, 0 production writes',
      run_id: runId,
      actor_email: user.email,
      detail: { restore_drill_id: record.id, prefix, production_writes: 0 },
    });

    return Response.json({ ok: true, restore_drill_id: record.id, status: result.status, result: { ...result, audit } });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}