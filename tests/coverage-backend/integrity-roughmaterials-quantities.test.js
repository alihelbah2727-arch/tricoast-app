// Rough-materials quantity review (Nov 23, 2026): doubled, lost and wrong quantities.
//
// Functions covered:
//   saveRoughMaterials, generateRoughMaterialsOnP1, generateRoughMaterialDelta,
//   shared/roughMaterialsAfs.ts (buildAfsScopeBlock)
// Finding IDs: NEW-RMQ-1 (duplicate rows are saved and ordered twice, unflagged),
//   NEW-RMQ-2 (a quantity sent as text becomes 0 on the list and 1 on the order; 0 becomes 1),
//   NEW-RMQ-3 (store and shop quantities are added together on the order line),
//   NEW-RMQ-4 (a second scope change can't see the first change's materials),
//   NEW-RMQ-5 (the documentation trigger starts a list for merged or cancelled quotes),
//   NEW-RMQ-6 (unsigned change orders are added to the job's materials).
//
// Plain English: the AI's rough-materials list becomes the job's material order and
// then the Home Depot PO. These tests feed the real code the kinds of list the AI can
// produce (the same item twice, a quantity written as text, a zero) and check what
// would be ordered. A known bug is written as `it.fails('KNOWN BUG ...')` asserting the
// correct behaviour. Synthetic data only.
import { describe, expect, it } from 'vitest';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';
import { buildAfsScopeBlock } from '../../base44/shared/roughMaterialsAfs.ts';

useHarness();

const quote = (o = {}) => ({ id: 'q1', quote_number: 'TC-700', customer_name: 'Pat Example', renovation_type: '3PC Bathroom', status: 'Sold', project_manager_email: 'pm@example.test', ...o });
const saveOpts = () => ({ user: staff.pm(), secrets: { RESEND_API_KEY: 're_test_key' }, data: { Quote: [quote()] } });
const saveBody = (materials) => ({ customer_name: 'Pat Example', quote_id: 'q1', quote_number: 'TC-700', materials });
const drywall = (o = {}) => ({ description: '1/2"x4\'x8\' Drywall', sku: '1000686028', store_qty: 6, shop_qty: 0, unit: 'EA', unit_price: 18.5, notes: '', ...o });

describe('saveRoughMaterials: what reaches the material order', () => {
  // Two photos of the same bathroom, each read alone, can make the AI list the same
  // item twice. Nothing merges or flags it: both rows are ordered (12 sheets, not 6).
  it('CURRENT: the same SKU twice is saved as two order lines, neither flagged for review', async () => {
    const { env, fn } = await setup('saveRoughMaterials', saveOpts());
    // (Notes left plain: any note containing "photo" or "assumed" grades the row low.)
    const res = await fn.call(saveBody([drywall({ notes: 'Bathroom walls' }), drywall({ notes: 'Bathroom walls' })]));
    expect(res.status).toBe(200);
    const lines = env.records('MaterialLineItem').filter((l) => l.sku === '1000686028');
    expect(lines.map((l) => [l.quantity, l.needs_review])).toEqual([[6, false], [6, false]]);
    expect(res.json.validation?.rules?.some((r) => /duplicate/i.test(`${r.label} ${r.detail}`)) ?? false).toBe(false);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-RMQ-1: a duplicate SKU is merged, or every copy is flagged for review, before it reaches the order', async () => {
    const { env, fn } = await setup('saveRoughMaterials', saveOpts());
    await fn.call(saveBody([drywall(), drywall()]));
    const lines = env.records('MaterialLineItem').filter((l) => l.sku === '1000686028');
    const merged = lines.length === 1 && lines[0].quantity === 12;
    const flagged = lines.length > 1 && lines.every((l) => l.needs_review === true);
    expect(merged || flagged).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-RMQ-2: a quantity sent as text ("6") is saved as 6 on the list and the order', async () => {
    const { env, fn } = await setup('saveRoughMaterials', saveOpts());
    await fn.call(saveBody([drywall({ store_qty: '6' })]));
    expect(env.records('RoughMaterialItem')[0].store_qty).toBe(6);
    expect(env.records('MaterialLineItem')[0].quantity).toBe(6);
  });

  it('CURRENT: a quantity sent as text becomes 0 on the list and 1 on the order', async () => {
    const { env, fn } = await setup('saveRoughMaterials', saveOpts());
    await fn.call(saveBody([drywall({ store_qty: '6' })]));
    expect(env.records('RoughMaterialItem')[0].store_qty).toBe(0);
    expect(env.records('MaterialLineItem')[0].quantity).toBe(1);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-RMQ-2: an item with zero quantity is not ordered as 1 without a review flag', async () => {
    const { env, fn } = await setup('saveRoughMaterials', saveOpts());
    await fn.call(saveBody([drywall({ store_qty: 0, shop_qty: 0 })]));
    const [line] = env.records('MaterialLineItem');
    expect(line.quantity === 0 || line.needs_review === true).toBe(true);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: store and shop quantities on the order line (NEW-RMQ-3)', () => {
    it('adds store and shop together, so the order line asks for both', async () => {
      const { env, fn } = await setup('saveRoughMaterials', saveOpts());
      await fn.call(saveBody([drywall({ store_qty: 4, shop_qty: 2 })]));
      expect(env.records('RoughMaterialItem')[0]).toMatchObject({ store_qty: 4, shop_qty: 2 });
      expect(env.records('MaterialLineItem')[0].quantity).toBe(6);
    });
  });
});

describe('generateRoughMaterialDelta: a second scope change', () => {
  const data = () => ({
    Quote: [quote({ scope_change_for_scheduling_at: daysAgo(1), scope_change_for_scheduling_note: 'Added a second niche' })],
    RoughMaterialList: [
      { id: 'rl-base', quote_id: 'q1', is_delta: false, status: 'approved', created_date: daysAgo(10) },
      { id: 'rl-delta1', quote_id: 'q1', is_delta: true, delta_of_list_id: 'rl-base', status: 'final', created_date: daysAgo(5) },
    ],
    RoughMaterialItem: [
      { id: 'ri-1', list_id: 'rl-base', description: 'Sand mix', sku: '1000109081', store_qty: 2, shop_qty: 0, unit_price: 9 },
      { id: 'ri-2', list_id: 'rl-delta1', description: 'Schluter Kerdi Band', sku: '1001716258', store_qty: 1, shop_qty: 0, unit_price: 40 },
    ],
    MaterialOrder: [{ id: 'mo1', quote_id: 'q1' }],
  });
  const llm = { delta_summary: '+1 Kerdi Band', materials: [{ description: 'Schluter Kerdi Band', sku: '1001716258', store_qty: 1, shop_qty: 0, unit: 'ROLL' }] };

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-RMQ-4: the AI is shown the materials added by earlier scope changes, not only the original list', async () => {
    const { env, fn } = await setup('generateRoughMaterialDelta', { data: data(), integrations: { InvokeLLM: llm } });
    await fn.call({ quote_id: 'q1' }, { anonymous: true });
    const prompt = env.integrationCalls('InvokeLLM')[0].args.prompt;
    expect(prompt).toContain('Schluter Kerdi Band');
  });
});

describe('generateRoughMaterialsOnP1: which quotes get a list', () => {
  const docEvent = { event: { type: 'update', entity_name: 'Quote' }, data: { id: 'q1' } };

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-RMQ-5: the documentation trigger does not start a list for a merged quote', async () => {
    const { env, fn } = await setup('generateRoughMaterialsOnP1', { data: { Quote: [quote({ status: 'Merged', documentation_status: 'complete' })] } });
    await fn.call(docEvent, { anonymous: true });
    expect(env.records('RoughMaterialRun')).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-RMQ-5: the documentation trigger does not start a list for a cancelled quote', async () => {
    const { env, fn } = await setup('generateRoughMaterialsOnP1', { data: { Quote: [quote({ status: 'Cancelled', documentation_status: 'complete' })] } });
    await fn.call(docEvent, { anonymous: true });
    expect(env.records('RoughMaterialRun')).toEqual([]);
  });
});

describe('buildAfsScopeBlock: change orders folded into the job', () => {
  const client = (children, linesByQuote) => ({
    asServiceRole: { entities: {
      Quote: { filter: async () => children },
      ServiceLineItem: { filter: async (q) => linesByQuote[q.quote_id] || [] },
    } },
  });
  const child = (o = {}) => ({ id: 'afs-1', parent_quote_id: 'q1', renovation_type: 'AFS Add-on', status: 'Sold', quote_number: 'Q-AFS-1', ...o });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-RMQ-6: a change order the customer has not signed (Sent) is not added to the materials', async () => {
    const block = await buildAfsScopeBlock(client([child({ status: 'Sent' })], { 'afs-1': [{ line_item_name: 'Add second niche', quantity: 1, total_price: 450 }] }), { id: 'q1' });
    expect(block.count).toBe(0);
    expect(block.text).not.toContain('Add second niche');
  });
});

describe('Re-check Scheduling Readiness automation on rough-material lines (NEW-WF-1)', () => {
  // The automation "Re-check Scheduling Readiness on Material ETA Change" fires on every
  // MaterialLineItem create/update/delete with no condition. Rough lines carry no quote_id
  // (by design), so the function falls back to the event's entity id, which is the line's own
  // id, finds no quote and answers 404. A rough list of 80 lines gives 80 failed runs.
  const data = () => ({
    Quote: [quote({ customer_signature_date: '2026-11-01' })],
    MaterialOrder: [{ id: 'mo1', quote_id: 'q1', order_number: 'TC-700' }],
    MaterialLineItem: [{ id: 'mli-1', material_order_id: 'mo1', material_type: 'Rough', material: 'Drywall', quantity: 6 }],
  });
  const event = { event: { type: 'create', entity_name: 'MaterialLineItem', entity_id: 'mli-1' }, data: { id: 'mli-1', material_order_id: 'mo1', material_type: 'Rough' } };

  it('CURRENT: the run fails with "Quote not found" for a rough line', async () => {
    const { fn } = await setup('checkSchedulingReadiness', { data: data() });
    const res = await fn.call(event, { anonymous: true });
    expect(res.status).toBe(404);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-WF-1: a rough-material line event finds its job through the material order (or is skipped) instead of failing', async () => {
    const { fn } = await setup('checkSchedulingReadiness', { data: data() });
    const res = await fn.call(event, { anonymous: true });
    expect(res.status).toBeLessThan(400);
  });
});
