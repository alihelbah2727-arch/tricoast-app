// TriCoast OS - Database Recovery Testing (dry-run only).
//
// An administrator selects a verified backup and this function reads its manifest and
// part files from AWS S3 (read-only), validates JSON integrity, per-entity record counts,
// record id validity and uniqueness, cross-entity relationship references and manifest
// completeness, then writes a dry-run report of what could be restored into a RecoveryTest
// audit record. Nothing in production is ever restored or modified.
//
// Broken relationship references are grouped and classified:
//   - historical: references from audit-log/activity/view/cache/version tables to records
//     that have since been deleted. These are expected and are NOT recovery failures.
//   - critical: references from active operational entities (Leads, Quotes, Customers,
//     Material Orders, etc.) to active operational targets - genuine data-integrity
//     findings affecting live business data. These are surfaced but, per the recovery
//     policy, do not by themselves fail the backup (the backup faithfully captured a
//     production data issue); only hard integrity failures fail it.
//   - optional: other non-historical sources (optional or unclassified relationships).
//
// A backup is NEVER marked fully recoverable by this function.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { BACKUP_ENTITY_NAMES, manifestKeyFor, entityPartKey } from '../../shared/backupPlan.ts';
import { readAwsConfig, createS3Client, getObjectAsString } from '../../shared/s3BackupClient.ts';
import { writeBackupAudit } from '../../shared/backupAutomation.ts';

const nowIso = () => new Date().toISOString();

const MAX_PARTS_PER_ENTITY = 80;
const MAX_TOTAL_PARTS = 800;
const MAX_TOTAL_BYTES = 110 * 1024 * 1024;
const MAX_REFS = 200000;
const BROKEN_REF_SAMPLE = 25;
const AFFECTED_SET_CAP = 2000;

// Hard stop well inside the platform request cap.
const DEADLINE_MS = 85000;

const EXPLICIT_FK: Record<string, string> = {
  parent_quote_id: 'Quote',
  parent_lead_id: 'Lead',
  linked_lead_id: 'Lead',
  linked_quote_id: 'Quote',
  linked_customer_id: 'Customer',
  created_by_id: 'User',
  updated_by_id: 'User',
};

// Source entities that are inherently historical: a reference in them to a deleted record
// is expected (audit trails persist after the referenced record is removed) and is not a
// recovery failure. Matched by explicit set or by name suffix.
const HISTORICAL_SOURCE_EXPLICIT = new Set([
  'AICallAssignmentAudit', 'AICallLog', 'AgentLearningNote', 'BackupAuditLog',
  'CustomerSignatureLog', 'EmailLog', 'GeocodeCache', 'HDIntegrationLog',
  'HDLeadIntakeLog', 'HDSurveyQuestion', 'LeadActivity', 'MaterialLineItemLog',
  'MaterialPriceCache', 'Notification', 'POAuditLog', 'QuoteActivityLog',
  'QuoteComparisonLog', 'QuoteVersion', 'QuoteView', 'ScopeAuditLog',
  'SecurityAuditLog', 'ServiceCatalogAuditLog', 'SignedContractUploadLog',
  'SystemUpdateLog', 'WorkLog',
]);
const HISTORICAL_SOURCE_SUFFIXES = ['Audit', 'Log', 'Activity', 'Cache', 'View', 'Version', 'History'];

// Source entities whose broken references affect active business data (Leads, Quotes,
// Contracts, Jobs, Customers, Payments, Material Orders and their direct children).
const CRITICAL_SOURCE_ENTITIES = new Set([
  'Lead', 'Customer', 'Quote', 'QuoteReport', 'ContractValueLock',
  'ServiceLineItem', 'MaterialLineItem', 'ScopeLineItem',
  'MaterialOrder', 'MaterialRequest', 'MaterialReturn', 'Receipt', 'ContractorInvoice',
  'JobChecklist', 'JobIssue', 'JobMessage', 'ScheduleTask', 'SchedulingTemplate',
  'Warranty', 'Escalation', 'SupportTicket',
  'RoughMaterialList', 'RoughMaterialItem', 'RoughMaterialRun',
  'Material', 'PersonalMaterial',
  'QuoteAttachment', 'QuoteComment', 'ScopeReview',
  'CustomerCardVault', 'CommissionDeduction',
  'Subcontractor', 'Contractor', 'Installer', 'Vendor', 'VendorCredential', 'Employee',
  'StoreAssignment', 'StoreCatalog', 'AfsConfiguratorDraft',
]);

const RESTORE_REQUIREMENTS = [
  'Provision a separate Base44 test app (or an independent database instance) in an isolated environment. Never restore into the production app.',
  'Install the same entity schemas (base44/entities/*.jsonc) in the target so every imported record validates against the target schema.',
  'Load entity part files in dependency order: User, Customer, Lead, StoreCatalog, Quote, then their line items and child records, so relationship references resolve as records arrive.',
  'If the target already holds data, map original record ids to fresh target ids and rewrite every _id reference field accordingly; otherwise import into an empty target to preserve original ids.',
  'Run this same validation (JSON integrity, counts, ids, relationships) against the restored target, not just the source manifest.',
  'Compare restored record counts and a sample of records against the source manifest to confirm parity.',
  'Only after the isolated restore validates end-to-end, mark the backup as fully recoverable. This dry-run module never does that.',
  'Keep the credentials used for the test environment scoped read-only or to the isolated target, so a test can never write back to production.',
];

// References a complete production investigation has verified as historical, even though
// the source entity is otherwise operational. Each entry is `from_entity|field|to_entity`.
// These are reclassified from critical to historical so the recovery report separates
// genuine active-business findings from verified-dead artifacts. The underlying records are
// never modified by this module.
const VERIFIED_HISTORICAL_REFS = new Set([
  // investigateMaterialLineItemRefs (complete production audit) confirmed every
  // MaterialLineItem.material_order_id pointing to a deleted MaterialOrder is a dead
  // historical artifact: 123 line items have no quote at all, 31 sit on a single Cancelled
  // quote, 0 were sent on a PO, 0 are required, 0 touch an active job. No quotation,
  // contract, PO total, purchasing or job-costing value depends on them. Treated as
  // historical, not critical.
  'MaterialLineItem|material_order_id|MaterialOrder',
]);

function isHistoricalSource(name: string): boolean {
  if (HISTORICAL_SOURCE_EXPLICIT.has(name)) return true;
  return HISTORICAL_SOURCE_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

function classifyRef(fromEntity: string, toEntity: string, field: string): 'critical' | 'optional' | 'historical' {
  if (VERIFIED_HISTORICAL_REFS.has(fromEntity + '|' + field + '|' + toEntity)) return 'historical';
  if (isHistoricalSource(fromEntity)) return 'historical';
  if (CRITICAL_SOURCE_ENTITIES.has(fromEntity) && !isHistoricalSource(toEntity)) return 'critical';
  return 'optional';
}

function targetEntityForField(field: string): string | null {
  if (EXPLICIT_FK[field]) return EXPLICIT_FK[field];
  if (!field.endsWith('_id') || field === 'id') return null;
  const base = field.slice(0, -3);
  if (!base) return null;
  const pascal = base.replace(/(^|_)(.)/g, (_m, _a, c) => c.toUpperCase());
  const candidates = [pascal, pascal.replace(/s$/, '')];
  for (const candidate of candidates) if (BACKUP_ENTITY_NAMES.includes(candidate)) return candidate;
  return null;
}

interface PerEntity {
  name: string;
  parts: number;
  parts_read: number;
  records: number;
  manifest_count: number;
  count_ok: boolean;
  ids_valid: boolean;
  ids_unique: boolean;
  duplicate_ids: number;
  broken_refs: number;
  complete_id_set: boolean;
  fully_validated: boolean;
  verified_in_manifest: boolean;
  sampled: boolean;
  errors: string[];
  status: 'passed' | 'warning' | 'failed' | 'not_validated';
}

interface Ref {
  from_entity: string;
  field: string;
  value: string;
  to_entity: string;
  source_id: string;
}

function emptyPerEntity(name: string, manifestCount: number, verified: boolean, parts: number): PerEntity {
  return {
    name, parts, parts_read: 0, records: 0, manifest_count: manifestCount,
    count_ok: manifestCount === 0, ids_valid: true, ids_unique: true, duplicate_ids: 0,
    broken_refs: 0, complete_id_set: false, fully_validated: false,
    verified_in_manifest: verified, sampled: false, errors: [], status: 'not_validated',
  };
}

async function readManifest(s3: any, config: any, manifestKey: string) {
  const got = await getObjectAsString(s3, config, manifestKey);
  if (!got.ok) return { ok: false, status: 'not_found', error: got.error || 'manifest read failed' };
  let parsed: any;
  try {
    parsed = JSON.parse(got.text);
  } catch (error: any) {
    return { ok: false, status: 'invalid_json', error: String((error && error.message) || error) };
  }
  if (!parsed || !parsed.backup || !Array.isArray(parsed.entities) || !parsed.totals || !parsed.verification_status) {
    return { ok: false, status: 'missing_fields', error: 'manifest is missing required fields (backup/totals/entities/verification_status)' };
  }
  return { ok: true, status: 'ok', manifest: parsed };
}

async function validateBackup(base44: any, config: any, prefix: string, manifest: any) {
  const s3 = createS3Client(config);
  const deadline = Date.now() + DEADLINE_MS;
  const manifestEntities: any[] = manifest.entities || [];
  const manifestByName = new Map(manifestEntities.map((entry: any) => [entry.name, entry]));

  const missingEntities = BACKUP_ENTITY_NAMES.filter((name) => !manifestByName.has(name));
  const idSets: Record<string, Set<string>> = {};
  const idSetComplete: Record<string, boolean> = {};
  const perEntityByName: Record<string, PerEntity> = {};
  const refs: Ref[] = [];
  const groups = new Map<string, {
    from_entity: string; field: string; to_entity: string; count: number;
    classification: 'critical' | 'optional' | 'historical';
    affected_ids: Set<string> | null; sample_values: string[];
  }>();
  let partReadCount = 0;
  let partTotalCount = 0;
  let totalBytes = 0;
  let recordTotal = 0;
  let duplicateIdCount = 0;
  let idsValid = true;
  let corruptJson = false;
  const validationErrors: string[] = [];

  const readableEntities = manifestEntities.filter((entry: any) => entry.status === 'completed' && entry.verified !== false);
  for (const entry of readableEntities) partTotalCount += Number(entry.parts || 0);

  let sampled = false;

  for (const entry of readableEntities) {
    const per = emptyPerEntity(entry.name, Number(entry.records ?? 0), !!entry.verified, Number(entry.parts || 0));
    perEntityByName[entry.name] = per;
    idSets[entry.name] = new Set();

    const partCount = Number(entry.parts || 0);
    const capped = Math.min(partCount, MAX_PARTS_PER_ENTITY);
    if (capped < partCount) per.sampled = true;

    for (let index = 0; index < capped; index++) {
      if (partReadCount >= MAX_TOTAL_PARTS || totalBytes >= MAX_TOTAL_BYTES || Date.now() > deadline) {
        per.sampled = true;
        sampled = true;
        break;
      }
      const key = entityPartKey(prefix, entry.name, index + 1);
      const got = await getObjectAsString(s3, config, key);
      if (!got.ok) {
        per.errors.push('part ' + (index + 1) + ' read failed: ' + (got.error || 'unknown'));
        per.status = 'failed';
        break;
      }
      partReadCount += 1;
      per.parts_read += 1;
      totalBytes += got.bytes;
      let part: any;
      try {
        part = JSON.parse(got.text);
      } catch (error: any) {
        per.errors.push('part ' + (index + 1) + ' is not valid JSON: ' + String((error && error.message) || error));
        per.status = 'failed';
        corruptJson = true;
        break;
      }
      if (!part || !Array.isArray(part.records) || typeof part.record_count !== 'number') {
        per.errors.push('part ' + (index + 1) + ' does not match the expected part shape {record_count, records[]}');
        per.status = 'failed';
        corruptJson = true;
        break;
      }
      if (part.record_count !== part.records.length) {
        per.errors.push('part ' + (index + 1) + ' record_count (' + part.record_count + ') != records.length (' + part.records.length + ')');
        per.status = 'failed';
      }
      per.records += part.records.length;
      for (const record of part.records) {
        const id = record && record.id;
        if (!id || typeof id !== 'string') {
          per.ids_valid = false;
          idsValid = false;
          continue;
        }
        if (idSets[entry.name].has(id)) {
          per.duplicate_ids += 1;
          per.ids_unique = false;
          duplicateIdCount += 1;
        } else {
          idSets[entry.name].add(id);
        }
        if (refs.length < MAX_REFS) {
          for (const field of Object.keys(record)) {
            if (field === 'id') continue;
            const value = record[field];
            if (typeof value !== 'string' || !value) continue;
            const target = targetEntityForField(field);
            if (target) refs.push({ from_entity: entry.name, field, value, to_entity: target, source_id: id });
          }
        }
      }
    }
    recordTotal += per.records;
    per.fully_validated =
      per.parts_read === partCount && !per.sampled && per.errors.length === 0 && entry.completeness !== 'single_capped_read';
    per.complete_id_set = per.fully_validated;
    idSetComplete[entry.name] = per.complete_id_set;
  }

  // Relationship validation + grouping.
  let brokenReferenceCount = 0;
  let unvalidatedReferenceCount = 0;
  let validatedReferenceCount = 0;
  let criticalCount = 0;
  let optionalCount = 0;
  let historicalCount = 0;
  let verifiedHistoricalCount = 0;
  const verifiedHistoricalGroups: string[] = [];
  const brokenReferencesSample: any[] = [];
  const criticalAffectedSet = new Set<string>();

  for (const ref of refs) {
    const targetSet = idSets[ref.to_entity];
    if (targetSet === undefined || idSetComplete[ref.to_entity] === false) {
      unvalidatedReferenceCount += 1;
      continue;
    }
    validatedReferenceCount += 1;
    if (targetSet.has(ref.value)) continue;

    brokenReferenceCount += 1;
    const classification = classifyRef(ref.from_entity, ref.to_entity, ref.field);
    const verifiedHistorical = VERIFIED_HISTORICAL_REFS.has(ref.from_entity + '|' + ref.field + '|' + ref.to_entity);
    if (classification === 'critical') criticalCount += 1;
    else if (classification === 'optional') optionalCount += 1;
    else {
      historicalCount += 1;
      if (verifiedHistorical) verifiedHistoricalCount += 1;
    }

    const gkey = ref.from_entity + '|' + ref.field + '|' + ref.to_entity;
    let g = groups.get(gkey);
    if (!g) {
      g = {
        from_entity: ref.from_entity, field: ref.field, to_entity: ref.to_entity, count: 0,
        classification, affected_ids: classification === 'critical' ? new Set() : null, sample_values: [],
      };
      groups.set(gkey, g);
    }
    g.count += 1;
    if (g.affected_ids && g.affected_ids.size < AFFECTED_SET_CAP) g.affected_ids.add(ref.source_id);
    if (g.sample_values.length < 3) g.sample_values.push(ref.value);
    if (classification === 'critical' && criticalAffectedSet.size < 50000) criticalAffectedSet.add(ref.source_id);
    if (verifiedHistorical && !verifiedHistoricalGroups.includes(gkey)) {
      verifiedHistoricalGroups.push(gkey);
    }

    if (brokenReferencesSample.length < BROKEN_REF_SAMPLE) {
      brokenReferencesSample.push({ from_entity: ref.from_entity, field: ref.field, value: ref.value, to_entity: ref.to_entity, classification });
    }
  }

  // Count mismatches.
  const countMismatches: any[] = [];
  for (const entry of readableEntities) {
    const per = perEntityByName[entry.name];
    if (!per) continue;
    per.count_ok = per.records === Number(entry.records ?? 0);
    if (!per.count_ok && !per.sampled) {
      countMismatches.push({ entity: entry.name, manifest_count: Number(entry.records ?? 0), part_count: per.records });
    }
    per.broken_refs = 0;
    if (per.status !== 'failed') {
      const issues = (!per.count_ok && !per.sampled) || !per.ids_valid || !per.ids_unique || per.errors.length > 0;
      if (issues) per.status = 'failed';
      else if (per.sampled) per.status = 'warning';
      else per.status = 'passed';
    }
  }
  // Per-entity broken ref tallies.
  for (const g of groups.values()) {
    const per = perEntityByName[g.from_entity];
    if (per) per.broken_refs += g.count;
  }

  const manifestIncomplete = manifest.verification_status !== 'verified';
  const entitiesValidated = Object.values(perEntityByName).filter((p) => p.status !== 'not_validated').length;
  const entitiesFullyValidated = Object.values(perEntityByName).filter((p) => p.fully_validated).length;
  const entitiesPassed = Object.values(perEntityByName).filter((p) => p.status === 'passed').length;
  const entitiesWithIssues = Object.values(perEntityByName).filter((p) => p.status === 'failed' || p.status === 'warning').length;

  // A backup fails only on hard integrity failures. Historical audit-log references to
  // deleted records are expected and never fail it; critical broken refs are surfaced as
  // findings but do not by themselves fail the backup (it faithfully captured the issue).
  const hardFail =
    missingEntities.length > 0 ||
    manifestIncomplete ||
    !idsValid ||
    corruptJson ||
    countMismatches.length > 0;
  const hasFindings = criticalCount > 0 || optionalCount > 0 || historicalCount > 0;
  const hasCaveat = sampled || unvalidatedReferenceCount > 0;
  const status: 'passed' | 'warning' | 'failed' = hardFail ? 'failed' : (hasFindings || hasCaveat) ? 'warning' : 'passed';

  if (missingEntities.length) validationErrors.push('Missing required entities: ' + missingEntities.join(', '));
  if (manifestIncomplete) validationErrors.push('Manifest is not fully verified (verification_status = ' + manifest.verification_status + ')');
  if (!idsValid) validationErrors.push('One or more records had an empty or non-string id');
  if (duplicateIdCount > 0) validationErrors.push(duplicateIdCount + ' duplicate id(s) found within entities');
  if (countMismatches.length) validationErrors.push(countMismatches.length + ' entity count mismatch(es) between parts and manifest');
  if (corruptJson) validationErrors.push('One or more part files could not be parsed as JSON or did not match the expected shape');
  if (sampled) validationErrors.push('Part reading was sampled: ' + partReadCount + ' of ' + partTotalCount + ' parts read (' + Math.round(totalBytes / 1024 / 1024) + ' MB)');

  const referenceGroups = Array.from(groups.values())
    .map((g) => ({
      from_entity: g.from_entity,
      field: g.field,
      to_entity: g.to_entity,
      count: g.count,
      classification: g.classification,
      affected_count: g.affected_ids ? g.affected_ids.size : 0,
      sample_values: g.sample_values,
    }))
    .sort((a, b) => b.count - a.count);

  const topCritical = referenceGroups.filter((g) => g.classification === 'critical').slice(0, 3);

  const integritySummary =
    (hardFail
      ? 'BACKUP INTEGRITY FAILED: ' + validationErrors.join('; ') + '. '
      : 'Backup integrity OK (no missing entities, corrupt JSON, count mismatches or invalid ids). ') +
    'Critical findings: ' + criticalCount + ' broken active reference(s) across ' +
    referenceGroups.filter((g) => g.classification === 'critical').length + ' group(s) affecting ' +
    criticalAffectedSet.size + ' source record(s)' +
    (topCritical.length ? ' (top: ' + topCritical.map((g) => g.from_entity + '.' + g.field + ' \u2192 ' + g.to_entity + ' (' + g.count + ')').join('; ') + ')' : '') +
    '. Warning findings: ' + optionalCount + ' optional/other broken reference(s). ' +
    'Informational: ' + historicalCount + ' historical reference(s) to deleted records (not failures), of which ' +
    verifiedHistoricalCount + ' are verified-historical (' + (verifiedHistoricalGroups.length ? verifiedHistoricalGroups.join(', ') : 'none') +
    ' — confirmed by a complete production investigation as dead artifacts with no active business dependency). ' +
    'Validated ' + validatedReferenceCount + ' reference(s); ' + unvalidatedReferenceCount + ' could not be validated (incomplete target id sets). ' +
    entitiesFullyValidated + ' of ' + entitiesValidated + ' validated entities were fully read (' + (sampled ? 'sampled' : 'complete') + '). ' +
    'No production data was modified. Recoverable: No (isolated restore not tested).';

  const dryRunSummary =
    'Dry-run only: no production data was modified. This backup contains ' + recordTotal.toLocaleString('en-CA') +
    ' records across ' + entitiesValidated + ' validated entities (' + entitiesFullyValidated + ' fully validated, ' +
    entitiesPassed + ' passed, ' + entitiesWithIssues + ' with issues)' +
    (missingEntities.length ? ', and is missing ' + missingEntities.length + ' required entit' + (missingEntities.length === 1 ? 'y' : 'ies') : '') +
    '. ' + criticalCount + ' critical, ' + optionalCount + ' optional and ' + historicalCount + ' historical broken references found' +
    (sampled ? '. Parts were sampled, so counts and references are partial' : '') +
    '. An isolated restore has NOT been performed, so this backup is NOT marked fully recoverable.';

  const perEntity = Object.values(perEntityByName);

  return {
    status,
    manifest_verification_status: manifest.verification_status,
    manifest_incomplete: manifestIncomplete,
    corrupt_json: corruptJson,
    entities_total: BACKUP_ENTITY_NAMES.length,
    entities_present: manifestEntities.length,
    entities_verified_in_manifest: manifestEntities.filter((e: any) => e.verified).length,
    entities_validated: entitiesValidated,
    entities_fully_validated: entitiesFullyValidated,
    entities_passed: entitiesPassed,
    entities_with_issues: entitiesWithIssues,
    missing_entities: missingEntities,
    record_total: recordTotal,
    ids_valid: idsValid,
    ids_unique: duplicateIdCount === 0,
    duplicate_id_count: duplicateIdCount,
    broken_reference_count: brokenReferenceCount,
    unvalidated_reference_count: unvalidatedReferenceCount,
    validated_reference_count: validatedReferenceCount,
    critical_count: criticalCount,
    optional_count: optionalCount,
    historical_count: historicalCount,
    verified_historical_count: verifiedHistoricalCount,
    verified_historical_groups: verifiedHistoricalGroups,
    critical_affected_records: criticalAffectedSet.size,
    reference_groups: referenceGroups,
    broken_references_sample: brokenReferencesSample,
    count_mismatches: countMismatches,
    part_read_count: partReadCount,
    part_total_count: partTotalCount,
    sampled,
    validation_errors: validationErrors,
    integrity_summary: integritySummary,
    dry_run_summary: dryRunSummary,
    per_entity: perEntity,
  };
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const runId = String(body.run_id || '');
    const prefixArg = String(body.prefix || '');

    const { config, missing } = readAwsConfig((name) => secrets.get(name));
    if (missing.length) return Response.json({ error: 'Missing AWS configuration secret(s): ' + missing.join(', ') }, { status: 500 });

    let prefix = prefixArg;
    let manifestKey = prefixArg ? manifestKeyFor(prefixArg) : '';
    let run: any = null;
    let runDate = '';
    let source: 'daily_run' | 'prefix' = 'prefix';

    if (runId) {
      source = 'daily_run';
      try {
        run = await base44.asServiceRole.entities.BackupRun.get(runId);
      } catch (e) {
        return Response.json({ error: 'Backup run not found' }, { status: 404 });
      }
      if (!run) return Response.json({ error: 'Backup run not found' }, { status: 404 });
      if (run.status !== 'completed' || !run.verified) {
        return Response.json({ error: 'Only verified completed backups can be recovery-tested' }, { status: 409 });
      }
      prefix = run.prefix;
      manifestKey = run.manifest_key || manifestKeyFor(prefix);
      runDate = run.run_date || '';
    } else if (!prefixArg) {
      return Response.json({ error: 'Provide a run_id or a prefix to test' }, { status: 400 });
    }

    const s3 = createS3Client(config);
    const manifestResult = await readManifest(s3, config, manifestKey);
    if (!manifestResult.ok) {
      const record = await base44.asServiceRole.entities.RecoveryTest.create({
        run_id: runId, run_date: runDate, prefix, manifest_key: manifestKey, source,
        tested_by_email: user.email, tested_by_name: user.full_name || user.email, tested_at: nowIso(),
        status: 'failed', manifest_valid: false, manifest_status: manifestResult.status,
        manifest_verification_status: '', manifest_incomplete: true, corrupt_json: false,
        entities_total: BACKUP_ENTITY_NAMES.length, entities_present: 0, entities_verified_in_manifest: 0,
        entities_validated: 0, entities_fully_validated: 0, entities_passed: 0, entities_with_issues: 0,
        missing_entities: BACKUP_ENTITY_NAMES.slice(), record_total: 0, ids_valid: false, ids_unique: false,
        duplicate_id_count: 0, broken_reference_count: 0, unvalidated_reference_count: 0,
        validated_reference_count: 0, critical_count: 0, optional_count: 0, historical_count: 0,
        critical_affected_records: 0, reference_groups: [], broken_references_sample: [],
        count_mismatches: [], part_read_count: 0, part_total_count: 0, sampled: false,
        validation_errors: [manifestResult.error || 'manifest read failed'],
        integrity_summary: 'The manifest could not be read or parsed, so no integrity analysis was possible.',
        dry_run_summary: 'The manifest could not be read or parsed, so no dry-run could be produced.',
        recoverable: false, isolated_restore_tested: false, restore_requirements: RESTORE_REQUIREMENTS, per_entity: [],
      });
      await writeBackupAudit(base44, 'recovery_test_failed', {
        severity: 'error',
        message: 'Recovery test failed: the manifest could not be read (' + manifestResult.status + ')',
        run_id: runId, actor_email: user.email,
        detail: { recovery_test_id: record.id, prefix, manifest_key: manifestKey, error: manifestResult.error },
      });
      return Response.json({ ok: false, status: 'failed', recovery_test_id: record.id, error: manifestResult.error, manifest_status: manifestResult.status });
    }

    const report = await validateBackup(base44, config, prefix, manifestResult.manifest);

    const record = await base44.asServiceRole.entities.RecoveryTest.create({
      run_id: runId, run_date: runDate, prefix, manifest_key: manifestKey, source,
      tested_by_email: user.email, tested_by_name: user.full_name || user.email, tested_at: nowIso(),
      status: report.status, manifest_valid: true, manifest_status: 'ok',
      manifest_verification_status: report.manifest_verification_status,
      manifest_incomplete: report.manifest_incomplete, corrupt_json: report.corrupt_json,
      entities_total: report.entities_total, entities_present: report.entities_present,
      entities_verified_in_manifest: report.entities_verified_in_manifest,
      entities_validated: report.entities_validated, entities_fully_validated: report.entities_fully_validated,
      entities_passed: report.entities_passed, entities_with_issues: report.entities_with_issues,
      missing_entities: report.missing_entities, record_total: report.record_total,
      ids_valid: report.ids_valid, ids_unique: report.ids_unique, duplicate_id_count: report.duplicate_id_count,
      broken_reference_count: report.broken_reference_count,
      unvalidated_reference_count: report.unvalidated_reference_count,
      validated_reference_count: report.validated_reference_count,
      critical_count: report.critical_count, optional_count: report.optional_count,
      historical_count: report.historical_count, critical_affected_records: report.critical_affected_records,
      reference_groups: report.reference_groups, broken_references_sample: report.broken_references_sample,
      count_mismatches: report.count_mismatches, part_read_count: report.part_read_count,
      part_total_count: report.part_total_count, sampled: report.sampled,
      validation_errors: report.validation_errors, integrity_summary: report.integrity_summary,
      dry_run_summary: report.dry_run_summary, recoverable: false, isolated_restore_tested: false,
      restore_requirements: RESTORE_REQUIREMENTS, per_entity: report.per_entity,
    });

    await writeBackupAudit(base44, 'recovery_test_' + report.status, {
      severity: report.status === 'failed' ? 'error' : report.status === 'warning' ? 'warning' : 'info',
      message:
        'Recovery dry-run ' + report.status + ' for ' + (runDate || prefix) +
        ': ' + report.entities_passed + '/' + report.entities_validated + ' entities passed' +
        (report.missing_entities.length ? ', ' + report.missing_entities.length + ' missing' : '') +
        ' | critical ' + report.critical_count + ' / optional ' + report.optional_count + ' / historical ' + report.historical_count + ' broken refs' +
        (report.sampled ? ' (sampled)' : ''),
      run_id: runId, actor_email: user.email,
      detail: { recovery_test_id: record.id, prefix, record_total: report.record_total, sampled: report.sampled },
    });

    return Response.json({ ok: true, status: report.status, recovery_test_id: record.id, report });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}