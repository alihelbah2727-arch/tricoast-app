// Smoke tests for the backend test harness ("fake Base44"): the query semantics
// of the store and the ability to load and call real backend functions.
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createFakeBase44, createMemoryStore, deactivate, loadFunction, matchesQuery, FUNCTIONS_DIR } from './index.js';

afterEach(() => deactivate());

describe('memory store query semantics', () => {
  const seed = {
    Quote: [
      { id: 'q1', status: 'Sold', total: 100, lead_id: 'L1', tags: ['afs', 'urgent'], created_date: '2026-01-01T00:00:00.000Z' },
      { id: 'q2', status: 'Draft', total: 250, lead_id: 'L2', tags: [], created_date: '2026-02-01T00:00:00.000Z' },
      { id: 'q3', status: 'Cancelled', total: 50, lead_id: 'L1', created_date: '2026-03-01T00:00:00.000Z', meta: { region: 'ON' } },
      { id: 'q4', status: 'Sold Paid in Full', total: 900, lead_id: null, created_date: '2026-04-01T00:00:00.000Z' },
    ],
  };
  const ids = (rows) => rows.map((r) => r.id).sort();
  const store = createMemoryStore(seed);
  const find = (query, extra = {}) => store.find('Quote', { query, ...extra });

  it('equality, null and array containment', async () => {
    expect(ids(await find({ status: 'Sold' }))).toEqual(['q1']);
    expect(ids(await find({ lead_id: null }))).toEqual(['q4']);
    expect(ids(await find({ tags: 'afs' }))).toEqual(['q1']);
    expect(ids(await find({ 'meta.region': 'ON' }))).toEqual(['q3']);
    expect(ids(await find({}))).toEqual(['q1', 'q2', 'q3', 'q4']);
  });

  it('$in / $nin / array shorthand', async () => {
    expect(ids(await find({ lead_id: { $in: ['L1'] } }))).toEqual(['q1', 'q3']);
    expect(ids(await find({ status: { $in: ['Sold', 'Sold Paid in Full'] } }))).toEqual(['q1', 'q4']);
    expect(ids(await find({ id: { $in: [] } }))).toEqual([]);
    expect(ids(await find({ status: { $nin: ['Sold', 'Draft'] } }))).toEqual(['q3', 'q4']);
    expect(ids(await find({ status: ['Draft', 'Cancelled'] }))).toEqual(['q2', 'q3']);
    expect(() => matchesQuery({}, { a: { $in: 'x' } })).toThrow(/\$in needs an array/);
  });

  it('$ne, comparisons, $exists', async () => {
    expect(ids(await find({ status: { $ne: 'Sold' } }))).toEqual(['q2', 'q3', 'q4']);
    expect(ids(await find({ total: { $gt: 100 } }))).toEqual(['q2', 'q4']);
    expect(ids(await find({ total: { $gte: 100, $lte: 250 } }))).toEqual(['q1', 'q2']);
    expect(ids(await find({ total: { $lt: 100 } }))).toEqual(['q3']);
    expect(ids(await find({ created_date: { $gte: '2026-03-01' } }))).toEqual(['q3', 'q4']);
    expect(ids(await find({ tags: { $exists: true } }))).toEqual(['q1', 'q2']);
    expect(ids(await find({ tags: { $exists: false } }))).toEqual(['q3', 'q4']);
  });

  it('$or / $and / $nor', async () => {
    expect(ids(await find({ $or: [{ status: 'Draft' }, { total: { $gt: 500 } }] }))).toEqual(['q2', 'q4']);
    expect(ids(await find({ $and: [{ lead_id: 'L1' }, { status: { $ne: 'Cancelled' } }] }))).toEqual(['q1']);
    expect(ids(await find({ $nor: [{ lead_id: 'L1' }] }))).toEqual(['q2', 'q4']);
  });

  it('sort, limit, skip', async () => {
    expect((await find({}, { sort: '-created_date' })).map((r) => r.id)).toEqual(['q4', 'q3', 'q2', 'q1']);
    expect((await find({}, { sort: 'total' })).map((r) => r.id)).toEqual(['q3', 'q1', 'q2', 'q4']);
    expect((await find({}, { sort: '-total', limit: 2 })).map((r) => r.id)).toEqual(['q4', 'q2']);
    expect((await find({}, { sort: 'total', skip: 1, limit: 2 })).map((r) => r.id)).toEqual(['q1', 'q2']);
  });

  it('hands out copies, never live records', async () => {
    const [q] = await find({ id: 'q1' });
    q.status = 'mutated';
    expect((await store.get('Quote', 'q1')).status).toBe('Sold');
  });
});

describe('fake Base44 client', () => {
  it('mirrors SDK entity call shapes and stamps server fields', async () => {
    const env = createFakeBase44({ user: { email: 'rep@example.test', role: 'user' } });
    const b = env.client;
    const created = await b.entities.Lead.create({ id: 'spoofed', first_name: 'A', status: 'New' });
    expect(created.id).not.toBe('spoofed');
    expect(created.created_by).toBe('rep@example.test');
    expect(created.created_date).toEqual(expect.any(String));
    await b.entities.Lead.bulkCreate([{ first_name: 'B', status: 'New' }, { first_name: 'C', status: 'Lost' }]);
    expect(await b.entities.Lead.count({ status: 'New' })).toBe(2);
    expect((await b.entities.Lead.filter({ status: 'New' }, 'first_name', 1)).map((l) => l.first_name)).toEqual(['A']);
    const page = await b.entities.Lead.list({ limit: 2, sort: 'first_name' });
    expect(page.items.map((l) => l.first_name)).toEqual(['A', 'B']);
    expect(page.has_more).toBe(true);
    const next = await b.entities.Lead.list({ limit: 2, sort: 'first_name', cursor: page.next_cursor });
    expect(next.items.map((l) => l.first_name)).toEqual(['C']);
    await b.entities.Lead.update(created.id, { status: 'Contacted' });
    expect((await b.entities.Lead.get(created.id)).status).toBe('Contacted');
    const um = await b.asServiceRole.entities.Lead.updateMany({ status: { $in: ['New', 'Lost'] } }, { $set: { archived: true } });
    expect(um).toEqual({ success: true, updated: 2, has_more: false });
    const dm = await b.asServiceRole.entities.Lead.deleteMany({ archived: true });
    expect(dm).toEqual({ success: true, deleted: 2 });
    await expect(b.entities.Lead.get('missing')).rejects.toMatchObject({ status: 404 });
    await expect(b.entities.NoSuchEntity.list()).rejects.toMatchObject({ status: 404 });
    expect(env.writes('Lead').map((w) => `${w.role}:${w.op}`)).toEqual([
      'user:create', 'user:bulkCreate', 'user:update', 'service:updateMany', 'service:deleteMany',
    ]);
  });

  it('auth.me: user, anonymous (401 by default) and authMissing: null', async () => {
    const env = createFakeBase44({ user: { email: 'a@example.test', role: 'admin' } });
    expect((await env.client.auth.me()).email).toBe('a@example.test');
    await expect(env.anonymousClient.auth.me()).rejects.toMatchObject({ status: 401 });
    const lenient = createFakeBase44({ authMissing: 'null' });
    expect(await lenient.anonymousClient.auth.me()).toBeNull();
  });

  it('records integrations and function invocations with configurable results', async () => {
    const env = createFakeBase44({
      integrations: { InvokeLLM: () => ({ answer: 42 }) },
      functions: { enqueueLeadForAICall: (payload) => ({ ok: true, queue_id: `q-${payload.lead_id}` }) },
    });
    const b = env.client;
    expect(await b.asServiceRole.integrations.Core.InvokeLLM({ prompt: 'x' })).toEqual({ answer: 42 });
    await b.integrations.Core.SendEmail({ to: 'x@example.test', subject: 'S', body: 'B' });
    const res = await b.functions.invoke('enqueueLeadForAICall', { lead_id: 'L1' });
    expect(res.data).toEqual({ ok: true, queue_id: 'q-L1' });
    expect(env.emails()).toEqual([expect.objectContaining({ via: 'Core.SendEmail', to: ['x@example.test'], subject: 'S' })]);
    expect(env.functionCalls('enqueueLeadForAICall')).toHaveLength(1);
    expect(() => b.asServiceRole.notAThing).toThrow(/not implemented by the harness/);
  });
});

describe('loadFunction', () => {
  it('Deno.serve style: adminUpdateUser', async () => {
    const env = createFakeBase44({
      user: { id: 'admin1', email: 'admin@example.test', role: 'admin' },
      users: [{ id: 'u2', email: 'rep@example.test', role: 'user', phone: '' }],
    });
    const fn = await loadFunction('adminUpdateUser', env);
    expect(fn.style).toBe('Deno.serve');
    const res = await fn.call({ userId: 'u2', data: { phone: '555-0100' } });
    expect(res.status).toBe(200);
    expect(res.json.user.phone).toBe('555-0100');
    expect(env.records('User').find((u) => u.id === 'u2').phone).toBe('555-0100');
  });

  it('export default style: deleteLeadCascade', async () => {
    const env = createFakeBase44({ user: { email: 'rep@example.test', role: 'user' } });
    const fn = await loadFunction('deleteLeadCascade', env);
    expect(fn.style).toBe('export default');
    expect((await fn.call({ lead_id: 'L1' })).status).toBe(403);
    // Anonymous: auth.me() rejects (401) and the function's catch turns it into a 500.
    expect((await fn.call({ lead_id: 'L1' }, { anonymous: true })).status).toBe(500);
  });

  it('base44:runtime secrets: importRegressionResults', async () => {
    const unset = createFakeBase44();
    const fn1 = await loadFunction('importRegressionResults', unset);
    expect((await fn1.call({}, { anonymous: true })).json.error).toMatch(/not configured/);

    const env = createFakeBase44({ secrets: { QA_REGRESSION_IMPORT_TOKEN: 'tok-123' } });
    const fn = await loadFunction('importRegressionResults', env);
    expect((await fn.call({}, { headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
    expect((await fn.call({}, { headers: { Authorization: 'Bearer tok-123' } })).status).not.toBe(401);
  });

  it('asServiceRole writes: autoPopulatePayments', async () => {
    const env = createFakeBase44({ data: { Quote: [{ id: 'q1', total: 1000, lead_id: 'L1' }] } });
    const fn = await loadFunction('autoPopulatePayments', env);
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.status).toBe(200);
    const [report] = env.records('QuoteReport');
    expect(report).toMatchObject({ quote_id: 'q1', payment_1_amount: 400, payment_2_amount: 400, payment_3_amount: 200 });
    expect(env.writes('QuoteReport')[0]).toMatchObject({ op: 'create', role: 'service' });
  });

  it('email via fetch to Resend is captured, never sent: sendEmail', async () => {
    const env = createFakeBase44({
      user: { email: 'rep@example.test', role: 'user' },
      secrets: { RESEND_API_KEY: 're_test_key' },
    });
    const fn = await loadFunction('sendEmail', env);
    const res = await fn.call({ to: 'Customer@Example.test', subject: 'Hi', body: 'Hello' });
    expect(res.status).toBe(200);
    const [sent] = env.fetchCalls('https://api.resend.com/emails');
    expect(sent.headers.authorization).toBe('Bearer re_test_key');
    expect(env.emails()).toEqual([expect.objectContaining({ via: 'resend', to: ['customer@example.test'], subject: 'Hi' })]);
    expect(env.records('EmailLog')).toHaveLength(1);
  });

  it('a configured fetch failure reaches the function: sendEmail logs the Resend error', async () => {
    const env = createFakeBase44({ user: { email: 'rep@example.test', role: 'user' }, secrets: { RESEND_API_KEY: 'k' } });
    env.onFetch('https://api.resend.com', () => ({ status: 422, json: { message: 'bad to' } }));
    const fn = await loadFunction('sendEmail', env);
    const res = await fn.call({ to: 'x@example.test', subject: 'S', body: 'B' });
    expect(res.status).toBe(500);
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'failed' });
  });
});

// Characterization: every deployed function module loads under the harness and
// returns a Response for an empty anonymous call (no import or top-level crash).
describe('all backend functions load', () => {
  const names = fs.readdirSync(FUNCTIONS_DIR).filter((n) => fs.existsSync(`${FUNCTIONS_DIR}/${n}/entry.ts`));

  it(`loads all ${names.length} functions and each answers a basic call`, async () => {
    const failures = [];
    for (const name of names) {
      const env = createFakeBase44({ user: { email: 'admin@example.test', role: 'admin' } });
      try {
        const fn = await loadFunction(name, env);
        const res = await fn.call({}, { anonymous: true });
        if (res.invalidResponse || typeof res.status !== 'number') failures.push(`${name}: no Response`);
        if (env.fetchCalls().some((c) => !c.url)) failures.push(`${name}: malformed fetch`);
      } catch (err) {
        failures.push(`${name}: ${err.message}`);
      }
    }
    expect(failures).toEqual([]);
    expect(names.length).toBeGreaterThanOrEqual(286);
  }, 300_000);
});
