/**
 * Coverage: base44/shared/restoreDrill.ts (in-memory "test restore" drill).
 * Findings: D24 (no restore function) — confirmed: the drill reports ids_preserved:false
 * and says "Production restoration is not enabled"; it only replays a restore in memory.
 * NEW-G2-1: the overall verdict ignores the "ids_remapped" check — a sample with a record
 * that has no id (or a duplicated id) shows that check as failed yet the drill reports
 * status 'passed'.
 *
 * Plain English: the drill takes a few records per entity from a backup, gives each a new
 * id (as Base44 would on re-create), rewrites the links between records (lead_id ->
 * the new Lead id, etc.) and checks that values, links and counts still match. Note the
 * comparison is between the backup sample and a copy built from that same sample, so the
 * field / relationship checks can essentially never fail — it proves the remap logic, not
 * the backup data.
 */
import { describe, it, expect } from 'vitest';
import {
  SAMPLE_PER_ENTITY_DEFAULT,
  SAMPLE_PER_ENTITY_MAX,
  MAX_ENTITIES_PER_DRILL,
  targetEntityForField,
  stableStringify,
  freshId,
  runRestoreDrill,
} from '../../base44/shared/restoreDrill.ts';

const NAMES = ['Lead', 'Quote', 'Customer', 'ServiceLineItem', 'Subcontractor', 'Services'];

describe('helpers', () => {
  it('limits', () => {
    expect([SAMPLE_PER_ENTITY_DEFAULT, SAMPLE_PER_ENTITY_MAX, MAX_ENTITIES_PER_DRILL]).toEqual([5, 25, 40]);
  });

  it('targetEntityForField resolves explicit, PascalCase and plural relationship fields', () => {
    expect(targetEntityForField('parent_quote_id', NAMES)).toBe('Quote');
    expect(targetEntityForField('linked_customer_id', [])).toBe('Customer'); // explicit map wins even if not in plan
    expect(targetEntityForField('lead_id', NAMES)).toBe('Lead');
    expect(targetEntityForField('service_line_item_id', NAMES)).toBe('ServiceLineItem');
    expect(targetEntityForField('subcontractors_id', NAMES)).toBe('Subcontractor'); // plural trimmed
    expect(targetEntityForField('services_id', NAMES)).toBe('Services'); // exact plural entity found first
    expect(targetEntityForField('id', NAMES)).toBeNull();
    expect(targetEntityForField('_id', NAMES)).toBeNull();
    expect(targetEntityForField('status', NAMES)).toBeNull();
    expect(targetEntityForField('vendor_id', NAMES)).toBeNull(); // Vendor not in this plan
  });

  it('stableStringify is key-order independent and treats undefined as null', () => {
    expect(stableStringify({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe('{"a":[1,{"c":3,"d":2}],"b":1}');
    expect(stableStringify({ a: 1, b: 2 })).toBe(stableStringify({ b: 2, a: 1 }));
    expect(stableStringify(undefined)).toBe('null');
    expect(stableStringify('x')).toBe('"x"');
  });

  it('freshId is a 24-hex-character Base44-shaped id', () => {
    expect(freshId(1)).toBe('ffffffffd0d0d0d0d0d00001');
    expect(freshId(255)).toHaveLength(24);
    expect(freshId(255)).toMatch(/^[0-9a-f]{24}$/);
    expect(freshId(255).slice(-4)).toBe('00ff');
  });

  it('CURRENT BEHAVIOUR: freshId only keeps 4 hex digits, so counter 65,537 collides with 1 (drill max is 25 x 40 = 1,000)', () => {
    expect(freshId(65537)).toBe(freshId(1));
  });
});

describe('runRestoreDrill', () => {
  const lead = { id: 'L1', name: 'Test Lead', created_date: '2026-01-01', score: 80, tags: ['a'] };
  const quote = { id: 'Q1', lead_id: 'L1', customer_id: 'C-outside', total: 1130.5, status: 'Sold' };
  const quote2 = { id: 'Q2', lead_id: 'L1', parent_quote_id: 'Q1', total: 0 };

  it('passes-with-warning: links inside the sample are rewritten, links outside are counted', () => {
    const r = runRestoreDrill({
      manifestCounts: { Lead: 100, Quote: 250 },
      samples: { Quote: [quote, quote2], Lead: [lead] },
      readErrors: {},
      entityNames: NAMES,
      sampleSize: 5,
    });
    expect(r).toMatchObject({
      status: 'warning',
      entities_sampled: 2,
      records_sampled: 3,
      records_restored: 3,
      ids_preserved: false,
      id_map_size: 3,
      field_mismatches: 0,
      relationship_checked: 4,
      relationship_rewritten: 3,
      relationship_outside_sample: 1,
      relationship_broken: 0,
      count_mismatches: 0,
      errors: [],
      sample_size_per_entity: 5,
    });
    expect(r.per_entity).toEqual([
      expect.objectContaining({ name: 'Lead', backup_records: 100, sampled: 1, restored: 1, status: 'passed', count_ok: true }),
      expect.objectContaining({ name: 'Quote', relationships_rewritten: 3, relationships_outside_sample: 1, status: 'warning' }),
    ]);
    expect(r.checks.map((c) => [c.key, c.passed])).toEqual([
      ['ids_remapped', true], ['field_values', true], ['relationships', true], ['counts', true], ['reads', true], ['isolation', true],
    ]);
    expect(r.checks[2].detail).toBe('4 relationship value(s) checked: 3 rewritten to restored parents, 1 point to a parent outside the sample (not testable in a small sample), 0 broken.');
    expect(r.summary).toMatch(/^Isolated test restore warning: 3 sampled record\(s\) across 2 entities replayed/);
    expect(r.summary).toContain('Production restoration is not enabled.');
    expect(r.limitations).toHaveLength(3);
  });

  it('a fully self-contained sample passes (singular "entity" wording)', () => {
    const r = runRestoreDrill({ manifestCounts: { Lead: 1 }, samples: { Lead: [lead] }, readErrors: {}, entityNames: NAMES, sampleSize: 1 });
    expect(r.status).toBe('passed');
    expect(r.summary).toContain('across 1 entity replayed');
  });

  it('sample larger than the manifest count fails the counts check', () => {
    const r = runRestoreDrill({ manifestCounts: { Lead: 0 }, samples: { Lead: [lead] }, readErrors: {}, entityNames: NAMES, sampleSize: 5 });
    expect(r.status).toBe('failed');
    expect(r.count_mismatches).toBe(1);
    expect(r.per_entity[0]).toMatchObject({ count_ok: false, status: 'failed', backup_records: 0 });
    expect(r.checks.find((c) => c.key === 'counts')).toMatchObject({ passed: false, detail: '1 entity count(s) disagree.' });
  });

  it('a missing manifest entry counts as 0 records', () => {
    const r = runRestoreDrill({ manifestCounts: {}, samples: { Lead: [lead] }, readErrors: {}, entityNames: NAMES, sampleSize: 5 });
    expect(r.status).toBe('failed');
  });

  it('a read error fails the drill and is listed per entity', () => {
    const r = runRestoreDrill({
      manifestCounts: { Lead: 5, Quote: 9 }, samples: { Lead: [lead] }, readErrors: { Quote: 'NoSuchKey: part-0001' },
      entityNames: NAMES, sampleSize: 5,
    });
    expect(r.status).toBe('failed');
    expect(r.errors).toEqual(['Quote: NoSuchKey: part-0001']);
    expect(r.per_entity[1]).toEqual({
      name: 'Quote', backup_records: 9, sampled: 0, restored: 0, field_mismatches: 0, relationships_rewritten: 0,
      relationships_outside_sample: 0, relationships_broken: 0, count_ok: false, status: 'failed', error: 'NoSuchKey: part-0001',
    });
    expect(r.checks.find((c) => c.key === 'reads')).toMatchObject({ passed: false, detail: '1 entity read(s) failed.' });
  });

  it('empty input passes trivially (nothing sampled)', () => {
    const r = runRestoreDrill({ manifestCounts: {}, samples: {}, readErrors: {}, entityNames: NAMES, sampleSize: 5 });
    expect(r).toMatchObject({ status: 'passed', records_sampled: 0, entities_sampled: 0 });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G2-1: a record without an id fails the ids_remapped check, so the drill must not report passed', () => {
    const r = runRestoreDrill({
      manifestCounts: { Lead: 10 }, samples: { Lead: [lead, { name: 'no id' }] }, readErrors: {}, entityNames: NAMES, sampleSize: 5,
    });
    expect(r.checks.find((c) => c.key === 'ids_remapped').passed).toBe(false);
    expect(r.status).not.toBe('passed');
  });

  it('pins today (NEW-G2-1): ids_remapped false (1 of 2 mapped) but status passed', () => {
    const r = runRestoreDrill({
      manifestCounts: { Lead: 10 }, samples: { Lead: [lead, { name: 'no id' }] }, readErrors: {}, entityNames: NAMES, sampleSize: 5,
    });
    expect(r.checks[0]).toMatchObject({ key: 'ids_remapped', passed: false });
    expect(r.checks[0].detail).toMatch(/^1 of 2 records mapped\./);
    expect(r.status).toBe('passed');
  });
});
