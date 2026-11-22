/**
 * Findings covered: D1, D2, D27 (Quote Builder save overwrites fields it does
 * not own).
 *
 * Plain English: when the Quote Builder saves, buildLinePayloads turns every
 * on-screen row into the payload sent to saveQuoteLineItems. Its own comment
 * says "only the fields the save owns are sent", but it only strips `_key` and
 * the audit fields — every other field on the row goes back to the database
 * as the editor last saw it. Material rows carry purchasing state written by
 * the Purchasing screens (po_sent_date, po_sent_to, received_on_site,
 * online_order_status, eta); a quote left open while Purchasing sends a PO
 * would write the stale (empty) values back. The quote-level equivalent was
 * already fixed for payment milestones (PAYMENT_MILESTONE_FIELDS), and the
 * backend saveQuoteLineItems has no preservation for these fields, so excluding
 * purchasing fields is treated as KNOWN BUG. Scheduling fields on service rows
 * (assigned_contractor_name/trade) are also passed through; whether the quote
 * builder may write those is less clear-cut, so they are pinned as CURRENT
 * BEHAVIOUR.
 */
import { describe, it, expect, test } from 'vitest';
import { buildLinePayloads, applySavedLineIds } from '@/lib/quoteSaveLines';
import { PAYMENT_MILESTONE_FIELDS } from '@/lib/quoteBuilderConstants';

const PURCHASING_FIELDS = ['po_sent_date', 'po_sent_to', 'received_on_site', 'online_order_status', 'online_order_date', 'eta', 'eta_change_reason'];

const materialRow = (over = {}) => ({
  _key: 'k-mat-1',
  id: 'mat-1',
  material: 'Test Tile',
  quantity: 2,
  unit_price: 10,
  created_date: '2026-01-01', updated_date: '2026-01-02', created_by: 'test@example.com',
  po_sent_date: null, po_sent_to: null, received_on_site: false, online_order_status: null,
  online_order_date: null, eta: null, eta_change_reason: null,
  ...over,
});

const serviceRow = (over = {}) => ({
  _key: 'k-svc-1',
  id: 'svc-1',
  line_item_name: 'Test Demolition',
  total_price: 500,
  assigned_contractor_name: 'Test Sub Co',
  assigned_contractor_trade: 'Labour',
  created_date: '2026-01-01',
  ...over,
});

describe('buildLinePayloads (passing checks)', () => {
  it('drops blank service rows and material rows with no material', () => {
    const { validServices, validMaterials } = buildLinePayloads(
      [serviceRow(), { line_item_name: '   ' }, null, { line_item_name: '' }],
      [materialRow(), { material: '' }, null],
    );
    expect(validServices).toHaveLength(1);
    expect(validMaterials).toHaveLength(1);
  });

  it('strips _key and audit fields and stamps client_row_id from _key', () => {
    const { validServices, validMaterials } = buildLinePayloads([serviceRow()], [materialRow()]);
    for (const p of [...validServices, ...validMaterials]) {
      ['_key', 'created_date', 'updated_date', 'created_by'].forEach((f) => expect(p).not.toHaveProperty(f));
    }
    expect(validServices[0].client_row_id).toBe('k-svc-1');
    expect(validMaterials[0]).toMatchObject({ id: 'mat-1', client_row_id: 'k-mat-1', material: 'Test Tile', quantity: 2 });
  });

  it('an existing client_row_id wins over _key; a numeric _key is stringified; no identity -> none added', () => {
    expect(buildLinePayloads([serviceRow({ client_row_id: 'cid-9' })]).validServices[0].client_row_id).toBe('cid-9');
    expect(buildLinePayloads([serviceRow({ _key: 7 })]).validServices[0].client_row_id).toBe('7');
    const noId = buildLinePayloads([{ line_item_name: 'x' }]).validServices[0];
    expect(noId).not.toHaveProperty('client_row_id');
    expect(buildLinePayloads()).toEqual({ validServices: [], validMaterials: [] });
    expect(buildLinePayloads(null, null)).toEqual({ validServices: [], validMaterials: [] });
  });

  it('payment milestone fields are a quote-level concern and never appear on line payloads', () => {
    const { validServices } = buildLinePayloads([serviceRow()]);
    PAYMENT_MILESTONE_FIELDS.forEach((f) => expect(validServices[0]).not.toHaveProperty(f));
  });
});

describe('D1/D2 purchasing fields in the material save payload', () => {
  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG D1: material payloads do not carry purchasing-owned fields back to the database', () => {
    const { validMaterials } = buildLinePayloads([], [materialRow()]);
    PURCHASING_FIELDS.forEach((f) => expect(validMaterials[0], f).not.toHaveProperty(f));
  });

  it('pins today: a stale empty purchasing state is sent back verbatim', () => {
    const { validMaterials } = buildLinePayloads([], [materialRow()]);
    expect(validMaterials[0]).toMatchObject({ po_sent_date: null, po_sent_to: null, received_on_site: false, eta: null });
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision (D27): may the Quote Builder save write scheduling fields (assigned contractor) on service lines?', () => {
  it('assigned_contractor_name / trade pass straight through', () => {
    const { validServices } = buildLinePayloads([serviceRow()]);
    expect(validServices[0]).toMatchObject({ assigned_contractor_name: 'Test Sub Co', assigned_contractor_trade: 'Labour' });
  });
});

describe('applySavedLineIds (passing checks)', () => {
  it('writes saved ids back by client row identity without touching other fields', () => {
    const rows = [{ _key: 'a', material: 'Edited while saving' }, { _key: 'b', material: 'Unsaved' }];
    const out = applySavedLineIds(rows, [{ id: 'rec-a', client_row_id: 'a', material: 'Old' }]);
    expect(out[0]).toEqual({ _key: 'a', material: 'Edited while saving', id: 'rec-a', client_row_id: 'a' });
    expect(out[1]).toBe(rows[1]);
  });

  it('returns the same array when nothing usable came back, and keeps unchanged rows by reference', () => {
    const rows = [{ _key: 'a', id: 'rec-a', client_row_id: 'a' }];
    expect(applySavedLineIds(rows, [])).toBe(rows);
    expect(applySavedLineIds(rows, [{ client_row_id: 'a' }])).toBe(rows);
    expect(applySavedLineIds(rows, [{ id: 'rec-a', client_row_id: 'a' }])[0]).toBe(rows[0]);
  });

  it('collapses two on-screen rows that resolve to the same record id', () => {
    const rows = [{ _key: 'a' }, { _key: 'dup', id: 'rec-a' }, { _key: 'c' }];
    const out = applySavedLineIds(rows, [{ id: 'rec-a', client_row_id: 'a' }]);
    expect(out.map((r) => r._key)).toEqual(['a', 'c']);
  });
});

test.todo('D1/D2 needs harness: base44/functions/saveQuoteLineItems/entry.ts writes the payload as-is (no preservation of po_sent_* / received_on_site / eta) — confirm end-to-end overwrite');
