// Endpoint tests for the Stage 1 local server: the server runs in-process on a
// random port against an isolated Postgres schema (tests/server/pgTestDb.js),
// seeded with server/seed.js, and is driven through the real @base44/sdk client
// where the app uses it, so the REST shapes are the SDK's own.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@base44/sdk';
import { createLocalServer } from '../../server/app.js';
import { createPostgresStore } from '../../server/store/postgresStore.js';
import { createDevAuth } from '../../server/auth.js';
import { seedStore } from '../../server/seed.js';
import { openTestDb, testDatabaseUrl } from './pgTestDb.js';

const pgUrl = await testDatabaseUrl();
const PASSWORD = 'test-password-not-a-secret';

describe.skipIf(!pgUrl)('local server API (Postgres)', () => {
  let db;
  let app;
  let base;
  let seed;
  let uploadsDir;
  let adminToken;
  let repToken;
  const sdk = (token) => createClient({ appId: 'local', serverUrl: base, token, requiresAuth: false });
  const raw = (p, init = {}) => fetch(`${base}${p}`, init);
  const outbox = async (kind) => (await db.pool.query(`SELECT * FROM "${db.schema}".dev_outbox WHERE kind = $1 ORDER BY id`, [kind])).rows;

  beforeAll(async () => {
    db = await openTestDb('api');
    const store = createPostgresStore({ pool: db.pool, schema: db.schema });
    seed = await seedStore(store);
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tricoast-uploads-'));
    app = createLocalServer({
      store,
      pool: db.pool,
      schema: db.schema,
      auth: createDevAuth({ password: PASSWORD, secret: 'test-session-secret' }),
      uploadsDir,
      logRequests: false,
    });
    const { port } = await app.listen(0);
    base = `http://127.0.0.1:${port}`;
    adminToken = (await sdk().auth.loginViaEmailPassword('admin@example.com', PASSWORD)).access_token;
    repToken = (await sdk().auth.loginViaEmailPassword('rep1@example.com', PASSWORD)).access_token;
  }, 60000);

  afterAll(async () => {
    await app?.close();
    await db?.cleanup();
    if (uploadsDir) fs.rmSync(uploadsDir, { recursive: true, force: true });
  });

  describe('startup and auth', () => {
    it('serves public settings for any app id (the app boots to its login page)', async () => {
      const r = await raw('/api/apps/public/prod/public-settings/by-id/local');
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ id: 'local', public_settings: expect.any(Object) });
    });

    it('accepts analytics and app-log beacons without storing anything', async () => {
      expect((await raw('/api/apps/local/analytics/track/batch', { method: 'POST', body: '{"events":[]}' })).status).toBe(200);
      expect((await raw('/api/app-logs/local/log-user-in-app/Dashboard', { method: 'POST' })).status).toBe(200);
    });

    it('logs in a seeded user with the dev password and returns the user', async () => {
      const res = await sdk().auth.loginViaEmailPassword('Rep1@Example.com', PASSWORD);
      expect(res.access_token).toMatch(/^tcdev\./);
      expect(res.user).toMatchObject({ email: 'rep1@example.com', role: 'user' });
    });

    it('refuses a wrong password and an unknown email with 401', async () => {
      await expect(sdk().auth.loginViaEmailPassword('admin@example.com', 'wrong')).rejects.toMatchObject({ status: 401 });
      await expect(sdk().auth.loginViaEmailPassword('nobody@example.com', PASSWORD)).rejects.toMatchObject({ status: 401 });
    });

    it('me returns the caller; a bad or tampered token is 401', async () => {
      expect(await sdk(adminToken).auth.me()).toMatchObject({ email: 'admin@example.com', role: 'admin' });
      await expect(sdk('tcdev.bogus.token').auth.me()).rejects.toMatchObject({ status: 401 });
      const tampered = `${repToken.slice(0, -2)}xx`;
      await expect(sdk(tampered).auth.me()).rejects.toMatchObject({ status: 401 });
    });

    it('accepts harness-style fake-user-token:<id> tokens', async () => {
      const me = await sdk(`fake-user-token:${seed.users.finance.id}`).auth.me();
      expect(me.email).toBe('finance@example.com');
    });

    it('updateMe changes only the caller', async () => {
      await sdk(repToken).auth.updateMe({ language: 'fr' });
      expect((await sdk(repToken).auth.me()).language).toBe('fr');
      expect((await sdk(adminToken).auth.me()).language).toBe('en');
    });

    it('logout and login redirects only go back to loopback addresses', async () => {
      const ok = await raw(`/api/apps/auth/logout?from_url=${encodeURIComponent('http://127.0.0.1:5173/leads')}`, { redirect: 'manual' });
      expect(ok.status).toBe(302);
      expect(ok.headers.get('location')).toBe('http://127.0.0.1:5173/leads');
      const evil = await raw(`/api/apps/auth/logout?from_url=${encodeURIComponent('https://evil.example.com/')}`, { redirect: 'manual' });
      expect(new URL(evil.headers.get('location')).hostname).toBe('127.0.0.1');
      const login = await raw(`/login?from_url=${encodeURIComponent('http://localhost:5173/quote/x')}`, { redirect: 'manual' });
      expect(login.headers.get('location')).toBe('http://localhost:5173/login');
    });

    it('anonymous entity requests are refused (no RLS yet, so no anonymous access at all)', async () => {
      await expect(sdk().entities.Quote.list()).rejects.toMatchObject({ status: 401 });
    });

    it('register / password reset are not available locally', async () => {
      await expect(sdk().auth.register({ email: 'x@example.com', password: 'x' })).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('entities', () => {
    it('list and filter with sort, limit, skip and fields as the SDK encodes them', async () => {
      const c = sdk(adminToken);
      const all = await c.entities.Lead.list('lead_number');
      expect(all.map((l) => l.lead_number)).toEqual([...all.map((l) => l.lead_number)].sort());
      expect(all).toHaveLength(10);
      const page = await c.entities.Lead.list('lead_number', 3, 2);
      expect(page.map((l) => l.lead_number)).toEqual(all.slice(2, 5).map((l) => l.lead_number));
      const sold = await c.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-total');
      expect(sold.map((q) => q.status).sort()).toEqual(['Sold', 'Sold Paid in Full']);
      expect(sold[0].total).toBeGreaterThanOrEqual(sold[1].total);
      const slim = await c.entities.Lead.filter({ status: 'New' }, 'lead_number', 1, 0, ['lead_number']);
      expect(Object.keys(slim[0]).sort()).toEqual(['id', 'lead_number']);
    });

    it('v2 paged list returns items + cursor, and distinct values', async () => {
      const c = sdk(adminToken);
      const p1 = await c.entities.Lead.list({ limit: 4, sort: 'lead_number' });
      expect(p1.items).toHaveLength(4);
      expect(p1.has_more).toBe(true);
      const p2 = await c.entities.Lead.list({ limit: 4, sort: 'lead_number', cursor: p1.next_cursor });
      expect(p2.items[0].lead_number > p1.items[3].lead_number).toBe(true);
      const d = await c.entities.Quote.filter({}, { distinct: 'status' });
      expect(d.items).toEqual(expect.arrayContaining(['New', 'Sold', 'Cancelled']));
    });

    it('count and aggregate', async () => {
      const c = sdk(adminToken);
      expect(await c.entities.Lead.count({ status: 'New' })).toBe(2);
      const { rows } = await c.entities.QuoteReport.aggregate({ query: { payment_1_amount: { $gt: 0 } }, groupBy: 'payment_1_verified', sum: 'payment_1_amount' });
      expect(rows).toEqual([expect.objectContaining({ payment_1_verified: true, count: 2, sum_payment_1_amount: expect.any(Number) })]);
    });

    it('create sets server fields + schema defaults and ignores client-supplied server fields', async () => {
      const c = sdk(repToken);
      const q = await c.entities.Quote.create({ customer_name: 'Test Customer API', id: 'forged', created_by: 'someone@else.example.com' });
      expect(q.id).not.toBe('forged');
      expect(q.created_by).toBe('rep1@example.com');
      expect(q.status).toBe('New'); // Quote.status default in base44/entities/Quote.jsonc
      expect(q.created_date).toMatch(/^\d{4}-\d\d-\d\dT/);
      const row = (await db.pool.query(`SELECT data FROM "${db.schema}".records WHERE entity = 'Quote' AND id = $1`, [q.id])).rows[0];
      expect(row.data.customer_name).toBe('Test Customer API');
    });

    it('get / update / delete, with 404 for a missing id', async () => {
      const c = sdk(adminToken);
      const created = await c.entities.Lead.create({ customer_name: 'Test Customer Temp' });
      expect((await c.entities.Lead.get(created.id)).customer_name).toBe('Test Customer Temp');
      const updated = await c.entities.Lead.update(created.id, { status: 'Lost', id: 'ignored' });
      expect(updated).toMatchObject({ id: created.id, status: 'Lost', customer_name: 'Test Customer Temp' });
      expect(updated.updated_date >= created.updated_date).toBe(true);
      await c.entities.Lead.delete(created.id);
      await expect(c.entities.Lead.get(created.id)).rejects.toMatchObject({ status: 404 });
      await expect(c.entities.Lead.update('no-such-id', { status: 'x' })).rejects.toMatchObject({ status: 404 });
    });

    it('bulkCreate, bulkUpdate, updateMany, deleteMany', async () => {
      const c = sdk(adminToken);
      const rows = await c.entities.Notification.bulkCreate([{ title: 'Test A', type: 'mention', message: 'Test A', user_email: 'rep1@example.com' }, { title: 'Test B', type: 'mention', message: 'Test B', user_email: 'rep1@example.com' }]);
      expect(rows).toHaveLength(2);
      await c.entities.Notification.bulkUpdate(rows.map((r) => ({ id: r.id, title: `${r.title}!` })));
      expect((await c.entities.Notification.get(rows[0].id)).title).toBe('Test A!');
      const um = await c.entities.Notification.updateMany({ user_email: 'rep1@example.com' }, { $set: { read: true } });
      expect(um.updated).toBe(2);
      expect((await c.entities.Notification.filter({ read: true })).length).toBe(2);
      const dm = await c.entities.Notification.deleteMany({ user_email: 'rep1@example.com' });
      expect(dm.deleted).toBe(2);
    });

    it('unknown entity names are 404', async () => {
      await expect(sdk(adminToken).entities.NoSuchEntity.list()).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('functions', () => {
    it('runs the real function with the caller identity and writes to Postgres', async () => {
      const res = await sdk(repToken).functions.invoke('recordFirstSignIn', {});
      expect(res.status).toBe(200);
      const me = await sdk(repToken).auth.me();
      expect(me.first_sign_in_date).toBeTruthy();
      expect((await sdk(adminToken).auth.me()).first_sign_in_date).toBeFalsy();
    });

    it('saveQuoteLineItems: a changed line is saved in place and visible through the entity API', async () => {
      const c = sdk(repToken);
      const quote = seed.quotes.find((q) => q.status === 'New'); // rep1's quote (rep2's are refused with 403)
      const services = await c.entities.ServiceLineItem.filter({ quote_id: quote.id }, 'sort_order');
      const materials = await c.entities.MaterialLineItem.filter({ quote_id: quote.id });
      const changed = services.map((s, i) => (i === 0 ? { ...s, quantity: s.quantity + 2, total_price: (s.quantity + 2) * s.unit_price } : s));
      const res = await c.functions.invoke('saveQuoteLineItems', {
        quoteId: quote.id,
        services: changed,
        materials,
        manageLineIds: { services: services.map((s) => s.id), materials: materials.map((m) => m.id) },
      });
      expect(res.status).toBe(200);
      const after = await c.entities.ServiceLineItem.get(services[0].id);
      expect(after.quantity).toBe(services[0].quantity + 2);
      expect((await c.entities.ServiceLineItem.filter({ quote_id: quote.id })).length).toBe(services.length);
    });

    it('an unknown function is 404; a function error is passed through', async () => {
      await expect(sdk(adminToken).functions.invoke('noSuchFunction', {})).rejects.toMatchObject({ response: { status: 404 } });
      await expect(sdk(adminToken).functions.invoke('saveQuoteLineItems', {})).rejects.toMatchObject({ response: { status: 400 } });
    });
  });

  describe('realtime', () => {
    it('entities.X.subscribe receives create / update / delete pushed over the socket', async () => {
      const client = sdk(adminToken);
      const events = [];
      const unsubscribe = client.entities.Escalation.subscribe((e) => events.push(e));
      try {
        // The SDK joins the room once connected; wait for the socket to be up.
        const until = Date.now() + 10000;
        while (app.realtime.size === 0 && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
        await new Promise((r) => setTimeout(r, 300));
        const row = await sdk(repToken).entities.Escalation.create({ title: 'Test escalation' });
        await sdk(repToken).entities.Escalation.update(row.id, { title: 'Test escalation 2' });
        await sdk(repToken).entities.Escalation.delete(row.id);
        const wait = Date.now() + 5000;
        while (events.length < 3 && Date.now() < wait) await new Promise((r) => setTimeout(r, 50));
        expect(events.map((e) => [e.type, e.id])).toEqual([['create', row.id], ['update', row.id], ['delete', row.id]]);
        expect(events[1].data.title).toBe('Test escalation 2');
      } finally {
        unsubscribe();
        client.cleanup();
      }
    });

    it('refuses a socket with an invalid token', async () => {
      const r = await new Promise((resolve) => {
        const req = http.request({ host: '127.0.0.1', port: new URL(base).port, path: '/ws-user-apps/socket.io/?EIO=4&transport=websocket&token=bad', headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13' } });
        req.on('response', (res) => { res.resume(); resolve(res.statusCode); });
        req.on('upgrade', () => resolve(101));
        req.on('error', () => resolve('error'));
        req.end();
      });
      expect(r).toBe(401);
    });
  });

  describe('integrations and the network guard', () => {
    it('SendEmail is recorded in dev_outbox and not delivered', async () => {
      const r = await sdk(adminToken).integrations.Core.SendEmail({ to: 'test.customer1@example.com', subject: 'Test subject', body: 'Test body' });
      expect(r).toMatchObject({ success: true, delivered: false });
      const rows = await outbox('integration');
      expect(rows.at(-1)).toMatchObject({ name: 'Core.SendEmail', payload: expect.objectContaining({ subject: 'Test subject' }) });
    });

    it('InvokeLLM answers locally with a placeholder (JSON schema -> {})', async () => {
      const c = sdk(adminToken);
      expect(await c.integrations.Core.InvokeLLM({ prompt: 'hi' })).toMatch(/AI is turned off/);
      expect(await c.integrations.Core.InvokeLLM({ prompt: 'hi', response_json_schema: { type: 'object' } })).toEqual({});
    });

    it('UploadFile (multipart) stores the file locally and serves it back', async () => {
      const r = await sdk(adminToken).integrations.Core.UploadFile({ file: new File(['synthetic bytes'], 'test note.txt', { type: 'text/plain' }) });
      expect(r.file_url).toMatch(new RegExp(`^${base}/api/apps/local/files/[0-9a-f]{32}/test_note.txt$`));
      const got = await fetch(r.file_url);
      expect(got.headers.get('content-type')).toBe('text/plain');
      expect(await got.text()).toBe('synthetic bytes');
      expect((await raw('/api/apps/local/files/../../package.json')).status).toBe(404);
    });

    it('private upload + signed URL round trip', async () => {
      const c = sdk(adminToken);
      const { file_uri } = await c.integrations.Core.UploadPrivateFile({ file: new File(['p'], 'p.txt') });
      expect(file_uri).toMatch(/^local-private:\/\//);
      const { signed_url } = await c.integrations.Core.CreateFileSignedUrl({ file_uri });
      expect(await (await fetch(signed_url)).text()).toBe('p');
    });

    it('outbound HTTP to the internet is blocked, recorded and answered with a fake', async () => {
      const res = await globalThis.fetch('https://api.resend.com/emails', { method: 'POST', body: JSON.stringify({ to: 'x@example.com' }) });
      expect(res.status).toBe(200);
      expect((await outbox('fetch')).at(-1)).toMatchObject({ name: 'POST api.resend.com' });
    });
  });
});
