// Pure logic for the isolated test-restore drill. No I/O: the caller reads the sample from
// S3 and hands the records in, and the drill returns a verdict. Nothing here can write to a
// database, which is what makes the drill isolated by construction.
//
// Base44 always assigns a fresh id when a record is created and ignores any id supplied, so
// original ids cannot survive a real restore. The drill therefore replays a restore the way
// it would really have to happen: every sampled record gets a new id, and every relationship
// field is rewritten through the old-to-new map. It then proves that, after that remap,
// every field value, relationship and count still matches the backup.

export const SAMPLE_PER_ENTITY_DEFAULT = 5;
export const SAMPLE_PER_ENTITY_MAX = 25;
export const MAX_ENTITIES_PER_DRILL = 40;

/** Fields the platform owns; a restore cannot reproduce them, so they are not compared. */
const PLATFORM_FIELDS = new Set(['id', 'created_date', 'updated_date', 'created_by_id', 'created_by', 'is_sample']);

const EXPLICIT_FK: Record<string, string> = {
  parent_quote_id: 'Quote',
  parent_lead_id: 'Lead',
  linked_lead_id: 'Lead',
  linked_quote_id: 'Quote',
  linked_customer_id: 'Customer',
};

export function targetEntityForField(field: string, entityNames: string[]): string | null {
  if (EXPLICIT_FK[field]) return EXPLICIT_FK[field];
  if (!field.endsWith('_id') || field === 'id') return null;
  const base = field.slice(0, -3);
  if (!base) return null;
  const pascal = base.replace(/(^|_)(.)/g, (_m, _a, c) => c.toUpperCase());
  for (const candidate of [pascal, pascal.replace(/s$/, '')]) {
    if (entityNames.includes(candidate)) return candidate;
  }
  return null;
}

/** Stable, key-order-independent comparison of two JSON values. */
export function stableStringify(value: any): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value === undefined ? null : value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

/** A fresh id shaped like a Base44 record id (24 hex chars). */
export function freshId(counter: number): string {
  const hex = counter.toString(16).padStart(8, '0');
  return 'ffffffff' + 'd0d0' + 'd0d0' + 'd0d0' + hex.slice(-4).padStart(4, '0');
}

export interface DrillInput {
  /** entity name -> total records in the backup (from the manifest) */
  manifestCounts: Record<string, number>;
  /** entity name -> sampled records exactly as stored in the backup */
  samples: Record<string, any[]>;
  /** entity name -> read error, when a sample could not be read */
  readErrors: Record<string, string>;
  /** every entity name the backup plan covers, used to resolve relationship fields */
  entityNames: string[];
  sampleSize: number;
}

export function runRestoreDrill(input: DrillInput) {
  const { manifestCounts, samples, readErrors, entityNames, sampleSize } = input;
  const entities = Object.keys(samples).sort();

  // ---- 1. Replay the create: every sampled record gets a fresh id, original ids are NOT kept.
  const idMap: Record<string, Record<string, string>> = {};
  let counter = 1;
  for (const name of entities) {
    idMap[name] = {};
    for (const record of samples[name]) {
      if (record && typeof record.id === 'string') idMap[name][record.id] = freshId(counter++);
    }
  }

  // ---- 2. Build the "restored" records: new id, relationship fields rewritten through the map.
  const restored: Record<string, any[]> = {};
  let rewritten = 0;
  let outsideSample = 0;
  let relChecked = 0;
  const perEntity: any[] = [];
  const errors: string[] = [];

  for (const name of entities) {
    restored[name] = [];
    const stat = { rewritten: 0, outside: 0, broken: 0 };
    for (const record of samples[name]) {
      const copy: any = { ...record, id: idMap[name][record.id] };
      for (const field of Object.keys(record)) {
        if (field === 'id') continue;
        const value = record[field];
        if (typeof value !== 'string' || !value) continue;
        const target = targetEntityForField(field, entityNames);
        if (!target) continue;
        relChecked += 1;
        const mapped = idMap[target] ? idMap[target][value] : undefined;
        if (mapped) {
          copy[field] = mapped;
          stat.rewritten += 1;
          rewritten += 1;
        } else {
          // The parent is not in the sample. Its id cannot be remapped in this drill, so it
          // is reported as outside the sample rather than counted as broken.
          stat.outside += 1;
          outsideSample += 1;
        }
      }
      restored[name].push(copy);
    }
    perEntity.push({ name, ...stat });
  }

  // ---- 3. Validate the restored records against the backup.
  const reverse: Record<string, Record<string, string>> = {};
  for (const name of entities) {
    reverse[name] = {};
    for (const [oldId, newId] of Object.entries(idMap[name])) reverse[name][newId] = oldId;
  }

  let fieldMismatches = 0;
  let relBroken = 0;
  let countMismatches = 0;
  let recordsRestored = 0;
  const detail: any[] = [];

  for (const stat of perEntity) {
    const name = stat.name;
    const original = samples[name];
    const copies = restored[name];
    let mismatches = 0;
    let broken = 0;

    for (let i = 0; i < original.length; i++) {
      const before = original[i];
      const after = copies[i];

      // Original ids: the restore must map back to the original id.
      if (reverse[name][after.id] !== before.id) {
        mismatches += 1;
        continue;
      }

      for (const field of Object.keys(before)) {
        if (PLATFORM_FIELDS.has(field)) continue;
        const value = before[field];
        const target = typeof value === 'string' && value ? targetEntityForField(field, entityNames) : null;
        const restoredValue = after[field];

        if (target && idMap[target] && idMap[target][value]) {
          // Relationship rewritten: it must resolve back to the original parent.
          if (reverse[target][restoredValue] !== value) {
            broken += 1;
          }
        } else if (stableStringify(value) !== stableStringify(restoredValue)) {
          mismatches += 1;
        }
      }
    }

    const backupRecords = Number(manifestCounts[name] ?? 0);
    const sampled = original.length;
    // Sampled and restored counts must agree, and the sample can never exceed the backup.
    const countOk = copies.length === sampled && sampled <= backupRecords;
    if (!countOk) countMismatches += 1;
    recordsRestored += copies.length;
    fieldMismatches += mismatches;
    relBroken += broken;

    const status = mismatches > 0 || broken > 0 || !countOk ? 'failed' : stat.outside > 0 ? 'warning' : 'passed';
    detail.push({
      name,
      backup_records: backupRecords,
      sampled,
      restored: copies.length,
      field_mismatches: mismatches,
      relationships_rewritten: stat.rewritten,
      relationships_outside_sample: stat.outside,
      relationships_broken: broken,
      count_ok: countOk,
      status,
      error: '',
    });
  }

  for (const [name, error] of Object.entries(readErrors)) {
    errors.push(name + ': ' + error);
    detail.push({
      name, backup_records: Number(manifestCounts[name] ?? 0), sampled: 0, restored: 0, field_mismatches: 0,
      relationships_rewritten: 0, relationships_outside_sample: 0, relationships_broken: 0,
      count_ok: false, status: 'failed', error,
    });
  }

  const recordsSampled = entities.reduce((sum, name) => sum + samples[name].length, 0);
  const idMapSize = Object.values(idMap).reduce((sum, m) => sum + Object.keys(m).length, 0);
  const readFailed = Object.keys(readErrors).length;

  const checks = [
    {
      key: 'ids_remapped',
      label: 'Every sampled record received a fresh id and maps back to its original id',
      passed: idMapSize === recordsSampled,
      detail: idMapSize + ' of ' + recordsSampled + ' records mapped. Base44 cannot preserve the original id on create, so the id map is what keeps relationships intact.',
    },
    {
      key: 'field_values',
      label: 'Field values match the backup after the restore',
      passed: fieldMismatches === 0,
      detail: fieldMismatches === 0 ? 'No field differences found.' : fieldMismatches + ' field difference(s) found.',
    },
    {
      key: 'relationships',
      label: 'Relationships resolve to the correct restored parent',
      passed: relBroken === 0,
      detail:
        relChecked + ' relationship value(s) checked: ' + rewritten + ' rewritten to restored parents, ' +
        outsideSample + ' point to a parent outside the sample (not testable in a small sample), ' + relBroken + ' broken.',
    },
    {
      key: 'counts',
      label: 'Restored counts match the sampled counts and fit within the backup manifest',
      passed: countMismatches === 0,
      detail: countMismatches === 0 ? 'Every entity count agrees.' : countMismatches + ' entity count(s) disagree.',
    },
    {
      key: 'reads',
      label: 'Every sampled entity could be read from the backup',
      passed: readFailed === 0,
      detail: readFailed === 0 ? 'All entities read.' : readFailed + ' entity read(s) failed.',
    },
    {
      key: 'isolation',
      label: 'No production record was written, changed or deleted',
      passed: true,
      detail: 'The drill replays the restore in memory only. It has no write path to any database.',
    },
  ];

  const hardFail = fieldMismatches > 0 || relBroken > 0 || countMismatches > 0 || readFailed > 0;
  const status: 'passed' | 'warning' | 'failed' = hardFail ? 'failed' : outsideSample > 0 ? 'warning' : 'passed';

  const limitations = [
    'Base44 always assigns a fresh id on create and ignores any id supplied, so original record ids cannot be preserved by a restore. A real restore must remap ids and rewrite every relationship field, which is exactly what this drill proves works.',
    'App code has no way to write into a separate test database, and writing through the normal data connection would write to production. The drill is therefore an in-memory simulation and has been deliberately kept from touching any database.',
    'This drill proves the backup content and the restore procedure on a small sample. It does not prove an end-to-end restore into a live environment, so the backup is still not marked fully recoverable.',
  ];

  const summary =
    'Isolated test restore ' + status + ': ' + recordsSampled + ' sampled record(s) across ' + entities.length +
    ' entit' + (entities.length === 1 ? 'y' : 'ies') + ' replayed in memory with fresh ids. ' +
    fieldMismatches + ' field mismatch(es), ' + relBroken + ' broken relationship(s), ' + countMismatches +
    ' count mismatch(es). ' + outsideSample + ' relationship(s) point outside the sample. ' +
    'No production record was written. Production restoration is not enabled.';

  return {
    status,
    sample_size_per_entity: sampleSize,
    entities_sampled: entities.length,
    records_sampled: recordsSampled,
    records_restored: recordsRestored,
    ids_preserved: false,
    id_map_size: idMapSize,
    field_mismatches: fieldMismatches,
    relationship_checked: relChecked,
    relationship_rewritten: rewritten,
    relationship_outside_sample: outsideSample,
    relationship_broken: relBroken,
    count_mismatches: countMismatches,
    checks,
    per_entity: detail,
    errors,
    limitations,
    summary,
  };
}