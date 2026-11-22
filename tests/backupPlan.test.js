import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BACKUP_ENTITY_NAMES, OPERATIONAL_ENTITY_NAMES } from '../base44/shared/backupPlan.ts';

// A newly added data set must never be silently missing from a backup: this fails the
// moment an entity schema file exists that the backup plan does not cover.
describe('backup plan coverage', () => {
  const entityDir = path.resolve(process.cwd(), 'base44/entities');
  const declared = fs
    .readdirSync(entityDir)
    .filter((name) => name.endsWith('.jsonc'))
    .map((name) => name.replace(/\.jsonc$/, ''))
    .sort();

  it('covers every entity except the backup pipeline\'s own records', () => {
    const expected = declared.filter((name) => !OPERATIONAL_ENTITY_NAMES.includes(name));
    const missing = expected.filter((name) => !BACKUP_ENTITY_NAMES.includes(name));
    expect(missing).toEqual([]);
  });

  it('lists no entity that no longer exists', () => {
    const stale = BACKUP_ENTITY_NAMES.filter((name) => !declared.includes(name));
    expect(stale).toEqual([]);
  });

  it('excludes only the pipeline\'s own records from the export', () => {
    const excluded = declared.filter((name) => !BACKUP_ENTITY_NAMES.includes(name));
    expect(excluded.sort()).toEqual([...OPERATIONAL_ENTITY_NAMES].sort());
  });
});