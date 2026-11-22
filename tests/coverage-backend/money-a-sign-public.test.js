// Customer-facing quote links and e-signing.
//
// Functions covered: submitCustomerSignature, getPublicQuoteData,
//   createQuoteSendSnapshot (with base44/shared/quoteSnapshot.ts and
//   contractLock.ts through them).
// Finding IDs: S3 (anyone with the id signs; full record returned), S11 (live
//   quote by id without a token; deny-list leaks new fields; any user can mint
//   a link), D7 (the customer signs the live quote, not the sent version).
//
// Plain English: every send freezes the quote into a versioned snapshot with
// its own token, so a link shows exactly what the customer was sent even after
// later edits. Signing marks the quote Sold, freezes the contract value and
// keeps a backup copy of the signature. These tests check the frozen version
// really is frozen, internal cost fields never reach the customer, merged
// quotes redirect signing to the active quote, and pin the known gaps.
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { loadFunction, setup, staff, useHarness } from './_helpers.js';

useHarness();

const SIG = 'data:image/png;base64,AAAA';
const quote = (o = {}) => ({
  id: 'q1', quote_number: 'TC-9001', status: 'Sent', customer_name: 'Test Customer', sales_rep_email: 'rep@example.test',
  subtotal: 10000, tax_amount: 1300, total: 11300, service_total: 10000, tax_rate: 13,
  commission_amount: 900, commission_percent: 9, materials_markup_pct: 55, approval_notes: 'internal', ...o,
});

// ------------------------------------------------------------------ signing
describe('submitCustomerSignature', () => {
  it('marks the quote Sold, stores the signature, locks the value and writes a signature backup', async () => {
    const { env, fn } = await setup('submitCustomerSignature', {
      data: { Quote: [quote()], ServiceLineItem: [{ quote_id: 'q1', line_item_name: 'Demolition', unit_price: 10000, total_price: 10000 }] },
    });
    const res = await fn.call(
      { quote_id: 'q1', customer_signature: SIG, customer_signature_date: '2026-11-21T15:00:00.000Z', customer_printed_name: 'Test Customer' },
      { anonymous: true, headers: { 'x-forwarded-for': '203.0.113.7' } },
    );
    expect(res.status).toBe(200);
    const q = env.records('Quote')[0];
    expect(q).toMatchObject({ status: 'Sold', customer_signature: SIG, customer_printed_name: 'Test Customer', contract_value_locked: true, contract_value_lock_trigger: 'signed' });
    expect(env.records('ContractValueLock')).toEqual([expect.objectContaining({
      quote_id: 'q1', locked_by: 'customer-signature', locked_by_name: 'Test Customer', locked_trigger: 'signed',
      original: expect.objectContaining({ total: 11300 }),
    })]);
    expect(env.records('CustomerSignatureLog')).toEqual([expect.objectContaining({
      quote_id: 'q1', quote_number: 'TC-9001', customer_name: 'Test Customer', customer_signature: SIG, ip_address: '203.0.113.7',
    })]);
  });

  it('an already-locked quote keeps its single lock', async () => {
    const { env, fn } = await setup('submitCustomerSignature', { data: { Quote: [quote()], ContractValueLock: [{ quote_id: 'q1', original: { total: 11300 } }] } });
    await fn.call({ quote_id: 'q1', customer_signature: SIG }, { anonymous: true });
    expect(env.records('ContractValueLock')).toHaveLength(1);
    expect(env.records('CustomerSignatureLog')[0].ip_address).toBe('unknown');
  });

  it('a Sold, Paid in Full or Cancelled quote cannot be signed again', async () => {
    for (const status of ['Sold', 'Sold Paid in Full', 'Cancelled']) {
      const { env, fn } = await setup('submitCustomerSignature', { data: { Quote: [quote({ status, customer_signature: 'data:image/png;base64,ORIGINAL' })] } });
      const res = await fn.call({ quote_id: 'q1', customer_signature: SIG }, { anonymous: true });
      expect(res.status).toBe(403);
      expect(env.writes()).toEqual([]);
      expect(env.records('Quote')[0].customer_signature).toBe('data:image/png;base64,ORIGINAL');
    }
  });

  it('signing an old link of a merged quote signs the active merged quote instead', async () => {
    const { env, fn } = await setup('submitCustomerSignature', {
      data: { Quote: [quote({ id: 'src', status: 'Merged' }), quote({ id: 'merged', quote_number: 'Q261121-1234', status: 'New', merged_from_quote_ids: ['src', 'other'] })] },
    });
    const res = await fn.call({ quote_id: 'src', customer_signature: SIG }, { anonymous: true });
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(env.records('Quote').map((q) => [q.id, q]));
    expect(byId.src.status).toBe('Merged');
    expect(byId.merged).toMatchObject({ status: 'Sold', customer_signature: SIG });
    expect(env.records('CustomerSignatureLog')[0].quote_id).toBe('merged');
  });

  it('a merged quote with no active parent, or a missing signature, is refused', async () => {
    const { env, fn } = await setup('submitCustomerSignature', { data: { Quote: [quote({ status: 'Merged' })] } });
    expect((await fn.call({ quote_id: 'q1', customer_signature: SIG }, { anonymous: true })).status).toBe(403);
    expect((await fn.call({ quote_id: 'q1' }, { anonymous: true })).status).toBe(400);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S3: the signing response does not hand back internal fields (commission, markup)', async () => {
    const { fn } = await setup('submitCustomerSignature', { data: { Quote: [quote()] } });
    const res = await fn.call({ quote_id: 'q1', customer_signature: SIG }, { anonymous: true });
    expect(res.json.quote ?? {}).not.toHaveProperty('commission_amount');
    expect(res.json.quote ?? {}).not.toHaveProperty('materials_markup_pct');
  });
});

// ------------------------------------------------------- send snapshots
// Harness shim: keep the files UploadPrivateFile receives, and serve them back
// through the signed URL CreateFileSignedUrl hands out.
function withPrivateFiles(env) {
  const files = new Map();
  let n = 0;
  env.onIntegration('UploadPrivateFile', async ({ file }) => {
    const uri = `private://fake/snapshot-${++n}`;
    files.set(uri, await file.text());
    return { file_uri: uri };
  });
  env.onFetch(/fake-files\.test\/signed\//, (req) => {
    const uri = decodeURIComponent(req.url.split('/signed/')[1]);
    return files.has(uri) ? { body: files.get(uri), headers: { 'content-type': 'application/json' } } : { status: 404, json: {} };
  });
  return files;
}

const snapData = () => ({
  Quote: [quote()],
  ServiceLineItem: [{ quote_id: 'q1', line_item_name: 'Demolition', total_price: 10000, scope_labour_prices: { Labour: 4000 }, is_hidden_from_subcontractor: true }],
  MaterialLineItem: [{ quote_id: 'q1', material: 'Tile', unit_price: 10, quantity: 5 }],
});

describe('createQuoteSendSnapshot + getPublicQuoteData', () => {
  it('a sent version stays frozen after the quote is edited, and versions count up', async () => {
    const { env, fn } = await setup('createQuoteSendSnapshot', { user: staff.rep(), data: snapData() });
    withPrivateFiles(env);
    const r1 = await fn.call({ quote_id: 'q1', channel: 'sms', recipients: ['customer@example.test'] });
    expect(r1.json).toMatchObject({ version_number: 1, total: 11300, token: expect.stringMatching(/^[0-9a-f]{32}$/) });
    expect(env.records('QuoteSendSnapshot')[0]).toMatchObject({
      quote_id: 'q1', quote_number: 'TC-9001', version_number: 1, channel: 'sms', recipients: ['customer@example.test'],
      total: 11300, sent_by_email: 'rep@example.test', sent_by_name: 'Test Rep', token: r1.json.token,
    });

    // The rep edits the quote after sending.
    await env.client.asServiceRole.entities.Quote.update('q1', { total: 15000 });
    const r2 = await fn.call({ quote_id: 'q1', hide_material_pricing: true });
    expect(r2.json).toMatchObject({ version_number: 2, total: 15000 });
    expect(r2.json.token).not.toBe(r1.json.token);

    const getPublic = await loadFunction('getPublicQuoteData', env);
    const v1 = await getPublic.call({ quote_id: 'q1', token: r1.json.token }, { anonymous: true });
    expect(v1.json.quote.total).toBe(11300);
    expect(v1.json.version).toMatchObject({ token: r1.json.token, version_number: 1 });
    expect(v1.json.quote).not.toHaveProperty('commission_amount');
    expect(v1.json.quote).not.toHaveProperty('hide_material_pricing');
    expect(v1.json.services[0]).not.toHaveProperty('scope_labour_prices');
    expect(v1.json.services[0]).not.toHaveProperty('is_hidden_from_subcontractor');
    expect(v1.json.materials[0]).toMatchObject({ material: 'Tile', unit_price: 10 });

    const v2 = await getPublic.call({ token: r2.json.token }, { anonymous: true });
    expect(v2.json.quote).toMatchObject({ total: 15000, hide_material_pricing: true });
    // the quote's own saved value is never touched by the send-time choice
    expect(env.records('Quote')[0]).not.toHaveProperty('hide_material_pricing');
  });

  it('a token used with a different quote id, an unknown token, or an unreadable file gives 404', async () => {
    const { env, fn } = await setup('createQuoteSendSnapshot', { user: staff.rep(), data: { ...snapData(), Quote: [quote(), quote({ id: 'q2' })] } });
    const files = withPrivateFiles(env);
    const { json } = await fn.call({ quote_id: 'q1' });
    const getPublic = await loadFunction('getPublicQuoteData', env);
    expect((await getPublic.call({ quote_id: 'q2', token: json.token }, { anonymous: true })).status).toBe(404);
    expect((await getPublic.call({ token: 'deadbeef' }, { anonymous: true })).status).toBe(404);
    files.clear();
    expect((await getPublic.call({ token: json.token }, { anonymous: true })).status).toBe(404);
  });

  it('snapshot creation needs a login and a quote id; an unknown quote is an error, not an empty link', async () => {
    const { env, fn } = await setup('createQuoteSendSnapshot', { user: staff.rep(), data: snapData() });
    withPrivateFiles(env);
    expect((await fn.call({ quote_id: 'q1' }, { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    expect((await fn.call({})).status).toBe(400);
    const res = await fn.call({ quote_id: 'nope' });
    expect(res.status).toBe(500);
    expect(res.json.error).toBe('Quote not found');
    expect(env.records('QuoteSendSnapshot')).toEqual([]);
  });

  it('live (token-less) public data strips internal fields and lists merged source quotes', async () => {
    const { fn } = await setup('getPublicQuoteData', {
      data: {
        Quote: [quote({ merged_from_quote_ids: ['qa', 'missing'] }), { id: 'qa', quote_number: 'TC-A', renovation_type: 'Tile Install', total: 2000, commission_amount: 5 }],
        ServiceLineItem: snapData().ServiceLineItem,
      },
    });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.json.quote).toMatchObject({ id: 'q1', total: 11300 });
    for (const f of ['commission_amount', 'commission_percent', 'materials_markup_pct', 'approval_notes']) expect(res.json.quote).not.toHaveProperty(f);
    expect(res.json.sourceQuotes).toEqual([{ id: 'qa', quote_number: 'TC-A', renovation_type: 'Tile Install', total: 2000 }]);
    expect(res.json.services[0]).not.toHaveProperty('scope_labour_prices');
  });

  it('an unknown quote returns an empty payload; no id and no token is a 400', async () => {
    const { fn } = await setup('getPublicQuoteData', {});
    expect((await fn.call({ quote_id: 'nope' }, { anonymous: true })).json).toEqual({ quote: null, services: [], materials: [], sourceQuotes: [] });
    expect((await fn.call({}, { anonymous: true })).status).toBe(400);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S11: without a send token the live quote is not returned by id', async () => {
    const { fn } = await setup('getPublicQuoteData', { data: { Quote: [quote()] } });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.json?.quote ?? null).toBeNull();
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S11: the deny-list leaks building access codes (buzz code, lockbox) on the public quote', async () => {
    const { fn } = await setup('getPublicQuoteData', { data: { Quote: [quote({ buzz_code: '#4321', lockbox_code: '9876' })] } });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.json.quote).not.toHaveProperty('buzz_code');
    expect(res.json.quote).not.toHaveProperty('lockbox_code');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S11: a subcontractor cannot mint a public link for a quote that is not theirs', async () => {
    const { env, fn } = await setup('createQuoteSendSnapshot', { user: staff.subcontractor(), data: snapData() });
    withPrivateFiles(env);
    const res = await fn.call({ quote_id: 'q1' });
    expect(res.status).toBe(403);
    expect(env.records('QuoteSendSnapshot')).toEqual([]);
  });
});
