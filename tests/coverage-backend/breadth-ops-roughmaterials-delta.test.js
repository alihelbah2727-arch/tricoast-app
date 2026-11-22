// Breadth coverage: rough-materials advisor helpers and the Home Depot product search.
//
// Functions covered:
//   generateRoughMaterialDelta, captureRoughMaterialLearnings, searchHomeDepotProduct
//
// Finding IDs: S10 (no caller check on the workflow-triggered delta generator),
//   NEW-OPS-1 (delta generator never sees the photo interpretations).
//
// Plain English: after a sold job's scope changes, the delta generator asks the
// AI for ONLY the extra rough materials, prices them from the Home Depot price
// cache, writes a new "delta" list, appends the lines to the job's material order
// (never removing the originals) and emails the project manager. These tests pin
// what gets written and who is told, plus the duplicate guard. The learnings
// function now only approves lists (learnings are switched off) and refuses roles
// that may not approve. The product search keeps only homedepot.ca links.
import { describe, expect, it } from 'vitest';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';

useHarness();

const baseData = (over = {}) => ({
  Quote: [{
    id: 'q1', quote_number: 'TC-5001', customer_name: 'Test Customer', renovation_type: '3PC Bathroom',
    status: 'Sold', project_manager_email: 'pm@example.test', project_manager_name: 'Test PM',
    scope_change_for_scheduling_at: daysAgo(1), scope_change_for_scheduling_note: 'Added a shower niche',
  }],
  RoughMaterialList: [{ id: 'rl-base', quote_id: 'q1', is_delta: false, status: 'approved', created_date: daysAgo(10) }],
  RoughMaterialItem: [{ id: 'ri-1', list_id: 'rl-base', description: 'Sand mix', sku: '1000111', store_qty: 2, shop_qty: 0, unit_price: 9 }],
  MaterialOrder: [{ id: 'mo1', quote_id: 'q1' }],
  MaterialPriceCache: [{ sku: 'DENS-1', unit_price: 25.5, fetched_at: new Date().toISOString(), product_name: 'DensShield' }],
  ...over,
});

const llmDelta = {
  delta_summary: '+1 DensShield sheet, +2 mesh tape',
  materials: [
    { description: 'DensShield sheet', sku: 'DENS-1', store_qty: 1, shop_qty: 0, unit: 'sheet' },
    { description: 'Mesh tape', sku: '', store_qty: 2, shop_qty: 0, unit_price: 4, unit: 'roll' },
  ],
};

describe('generateRoughMaterialDelta', () => {
  it('writes a delta list priced from the cache, appends lines to the order, keeps the baseline and emails the PM', async () => {
    const { env, fn } = await setup('generateRoughMaterialDelta', { data: baseData(), integrations: { InvokeLLM: llmDelta } });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ success: true, baseline_list_id: 'rl-base', materials_added: 2, order_linked: true, pm_notified: true });

    const delta = env.records('RoughMaterialList').find((l) => l.is_delta);
    expect(delta).toMatchObject({ quote_id: 'q1', quote_number: 'TC-5001', delta_of_list_id: 'rl-base', item_count: 2, status: 'final', delta_summary: llmDelta.delta_summary });

    const items = env.records('RoughMaterialItem').filter((i) => i.list_id === delta.id);
    const dens = items.find((i) => i.description === 'DensShield sheet');
    const tape = items.find((i) => i.description === 'Mesh tape');
    expect(dens).toMatchObject({ unit_price: 25.5, sku: 'DENS-1', confidence: 'high', sort_order: 0 });
    expect(tape).toMatchObject({ unit_price: 4, confidence: 'low' });
    // Baseline list item untouched.
    expect(env.records('RoughMaterialItem').find((i) => i.id === 'ri-1')).toMatchObject({ list_id: 'rl-base', store_qty: 2 });
    expect(env.writes('RoughMaterialItem').filter((w) => w.op === 'update' || w.op === 'delete')).toEqual([]);

    const lines = env.records('MaterialLineItem');
    expect(lines).toHaveLength(2);
    expect(lines.find((l) => l.material === 'DensShield sheet')).toMatchObject({ material_order_id: 'mo1', material_type: 'Rough', quantity: 1, unit_price: 25.5, total_allowance: 25.5, needs_review: false, rough_material_list_id: delta.id });
    expect(lines.find((l) => l.material === 'Mesh tape')).toMatchObject({ quantity: 2, total_allowance: 8, needs_review: true });

    const mails = env.emails();
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toEqual(['pm@example.test']);
    expect(mails[0].subject).toBe('Scope Change — Rough Materials Delta Ready: TC-5001 (Test Customer)');
    expect(mails[0].body).toContain('Items added: 2');
    expect(env.records('EmailLog')[0]).toMatchObject({ recipient_email: 'pm@example.test', quote_id: 'q1', status: 'success' });
  });

  it('puts the existing baseline list and the scope-change note in the AI prompt', async () => {
    const { env, fn } = await setup('generateRoughMaterialDelta', { data: baseData(), integrations: { InvokeLLM: llmDelta } });
    await fn.call({ quote_id: 'q1' }, { anonymous: true });
    const prompt = env.integrationCalls('InvokeLLM')[0].args.prompt;
    expect(prompt).toContain('Sand mix | SKU 1000111 | store 2 shop 0');
    expect(prompt).toContain('Added a shower niche');
    expect(prompt).toContain('DELTA MODE');
  });

  it('skips (no AI call, no writes) when a delta was already generated after this scope change', async () => {
    const data = baseData();
    data.RoughMaterialList.push({ id: 'rl-delta', quote_id: 'q1', is_delta: true, created_date: new Date().toISOString() });
    const { env, fn } = await setup('generateRoughMaterialDelta', { data, integrations: { InvokeLLM: llmDelta } });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.json.skipped).toMatch(/already generated/);
    expect(env.integrationCalls('InvokeLLM')).toEqual([]);
    expect(env.writes()).toEqual([]);
  });

  it('skips when there is no baseline list to compare against', async () => {
    const { env, fn } = await setup('generateRoughMaterialDelta', { data: baseData({ RoughMaterialList: [] }) });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.json.skipped).toMatch(/No existing rough materials list/);
    expect(env.writes()).toEqual([]);
  });

  it('when the AI finds nothing new: tells the PM, writes no list and no order lines', async () => {
    const { env, fn } = await setup('generateRoughMaterialDelta', {
      data: baseData(), integrations: { InvokeLLM: { delta_summary: '', materials: [] } },
    });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.json).toMatchObject({ success: true, materials_added: 0, delta_summary: 'No additional materials required' });
    expect(env.records('RoughMaterialList')).toHaveLength(1);
    expect(env.records('MaterialLineItem')).toEqual([]);
    expect(env.emails().map((e) => e.subject)).toEqual(['Scope Change Review — No New Materials: TC-5001 (Test Customer)']);
  });

  it('refuses requests without quote_id, unknown quotes and quotes without a number', async () => {
    const { fn } = await setup('generateRoughMaterialDelta', { data: { Quote: [{ id: 'q-nonum' }] }, missingGet: 'null' });
    expect((await fn.call({}, { anonymous: true })).status).toBe(400);
    expect((await fn.call({ quote_id: 'nope' }, { anonymous: true })).status).toBe(404);
    expect((await fn.call({ quote_id: 'q-nonum' }, { anonymous: true })).status).toBe(400);
  });

  // functions.invoke returns an axios-style { data } object; the code reads
  // interp.interpretations instead of interp.data.interpretations
  // (generateRoughMaterialDelta/entry.ts:76-77), so photo/drawing context is
  // always "(none)". When fixed, change it.fails to it.
  it.fails('KNOWN BUG NEW-OPS-1: photo interpretations returned by interpretQuoteAttachments reach the AI prompt', async () => {
    const { env, fn } = await setup('generateRoughMaterialDelta', {
      data: baseData(),
      integrations: { InvokeLLM: llmDelta },
      functions: { interpretQuoteAttachments: { interpretations: [{ attachment_type: 'photo', interpretation: 'Exterior wall opened behind tub' }] } },
    });
    await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(env.integrationCalls('InvokeLLM')[0].args.prompt).toContain('Exterior wall opened behind tub');
  });

  // Workflow-triggered, but reachable by anyone: an anonymous call spends AI
  // budget, writes material order lines on a sold job and emails the PM.
  // When fixed, change it.fails to it.
  it.fails('KNOWN BUG S10: an anonymous caller is refused and nothing is written', async () => {
    const { env, fn } = await setup('generateRoughMaterialDelta', { data: baseData(), integrations: { InvokeLLM: llmDelta } });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.records('MaterialLineItem')).toEqual([]);
  });
});

describe('captureRoughMaterialLearnings', () => {
  const data = { RoughMaterialList: [{ id: 'rl1', quote_id: 'q1', status: 'final', original_snapshot: '[]' }] };

  it('a PO orderer approves the list: status, approver name and timestamp are written; no learning note', async () => {
    const { env, fn } = await setup('captureRoughMaterialLearnings', { user: staff.poOrderer(), data });
    const res = await fn.call({ list_id: 'rl1', approve: true });
    expect(res.json).toMatchObject({ success: true, approved: true, learnings_disabled: true });
    expect(env.records('RoughMaterialList')[0]).toMatchObject({ status: 'approved', approved_by: 'Test PO', approved_at: expect.any(String) });
    expect(env.records('AgentLearningNote')).toEqual([]);
  });

  it('a sales rep cannot approve (403) and the list is unchanged', async () => {
    const { env, fn } = await setup('captureRoughMaterialLearnings', { user: staff.rep(), data });
    const res = await fn.call({ list_id: 'rl1', approve: true });
    expect(res.status).toBe(403);
    expect(env.writes()).toEqual([]);
  });

  it('already-approved lists are not re-stamped; anonymous gets 401; missing list_id 400', async () => {
    const { env, fn } = await setup('captureRoughMaterialLearnings', {
      user: staff.rep(), data: { RoughMaterialList: [{ id: 'rl1', status: 'approved', approved_by: 'Earlier PM' }] },
    });
    expect((await fn.call({ list_id: 'rl1', approve: true })).status).toBe(200);
    expect(env.writes()).toEqual([]);
    expect((await fn.call({})).status).toBe(400);
    // auth.me rejects for anonymous; the function's catch turns that into 500.
    expect((await fn.call({ list_id: 'rl1' }, { anonymous: true })).status).toBeGreaterThanOrEqual(401);
  });
});

describe('searchHomeDepotProduct', () => {
  it('falls back to web search, keeps only homedepot.ca links, derives SKUs from the URL and maps stock status', async () => {
    const llm = (args) => (args.prompt.startsWith('Check the current stock status')
      ? { products: [{ url: 'https://www.homedepot.ca/product/grout/1001234567', stock_status: 'Out of stock' }] }
      : { products: [
        { name: 'Sanded Grout 10kg', unit_price: '$24.98', stock_status: 'Unknown', product_url: 'https://www.homedepot.ca/product/grout/1001234567' },
        { name: 'US Grout', sku: 'US-1', unit_price: 19, stock_status: 'In stock', product_url: 'https://www.homedepot.com/p/123456789' },
        { name: '   ', stock_status: 'In stock' },
      ] });
    const { env, fn } = await setup('searchHomeDepotProduct', { user: staff.rep(), integrations: { InvokeLLM: llm } });
    const res = await fn.call({ query: 'sanded grout' });
    expect(res.status).toBe(200);
    expect(res.json.source).toBe('web');
    expect(res.json.results).toEqual([
      { name: 'Sanded Grout 10kg', sku: '1001234567', unit_price: 24.98, description: '', availability: 'out_of_stock', product_url: 'https://www.homedepot.ca/product/grout/1001234567' },
      { name: 'US Grout', sku: 'US-1', unit_price: 19, description: '', availability: 'in_stock', product_url: '' },
    ]);
    expect(res.json.product.name).toBe('Sanded Grout 10kg');
    // The live store page was tried first.
    expect(env.fetchCalls('https://www.homedepot.ca/s/sanded%20grout')).toHaveLength(1);
    expect(env.integrationCalls('InvokeLLM')).toHaveLength(2);
  });

  it('requires a login and a query', async () => {
    const { env, fn } = await setup('searchHomeDepotProduct', { user: staff.rep() });
    expect((await fn.call({ query: 'x' }, { anonymous: true })).status).toBe(401);
    expect((await fn.call({ query: '  ' })).status).toBe(400);
    expect(env.integrationCalls('InvokeLLM')).toEqual([]);
  });
});
