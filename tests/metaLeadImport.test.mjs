import { test } from 'vitest';
import assert from 'node:assert/strict';
import { importMetaLead } from '../base44/shared/importMetaLead.js';
function fixture() {
 const leads = []; const notifications = []; const emails = [];
 const service = { entities: {
 Lead: { filter: async q => leads.filter(l => l.booking_id === q.booking_id), create: async data => { const l = { ...data, id: 'lead-1' }; leads.push(l); return l; }, update: async (id, data) => Object.assign(leads.find(l => l.id === id), data) },
 Notification: { create: async n => notifications.push(n) }
 }, functions: { invoke: async () => ({ data: { lead_number: '1001' } }) },
 integrations: { Core: { SendEmail: async m => { emails.push(m); return { success: true }; } } } };
 let reads = 0;
 const deps = { key: 'test-key', client: () => { reads++; return { asServiceRole: service }; }, assign: async () => ({ rep_email: 'rep@example.com', rep_name: 'Rep' }) };
 const send = (data, key = 'test-key') => importMetaLead(new Request('https://example.test', { method: 'POST', headers: { 'x-integration-key': key }, body: JSON.stringify(data) }), deps);
 return { leads, notifications, emails, send, deps, reads: () => reads };
}
const valid = { meta_lead_id: '1234567890123456789', full_name: 'Test Lead', email: 'test@example.com', renovation_type: 'Tub to Shower Conversion' };
test('unauthorized and missing configuration never access data', async () => {
 const f = fixture(); assert.equal((await f.send(valid, 'bad')).status, 401);
 f.deps.key = ''; assert.equal((await f.send(valid)).status, 503); assert.equal(f.reads(), 0);
});
test('valid lead is assigned, numbered and duplicate retry does not create or notify again', async () => {
 const f = fixture(); const a = await f.send(valid); assert.equal(a.status, 201);
 assert.equal(f.leads[0].lead_number, '1001'); assert.equal(f.leads[0].source, 'Meta');
 assert.equal(f.leads[0].renovation_type, 'Tub to Shower Conversion');
 assert.equal(f.leads[0].lead_type, 'Tub to Shower Conversion');
 assert.equal(f.leads[0].assigned_to_email, 'rep@example.com');
 assert.equal(f.leads[0].booking_id, 'META:' + valid.meta_lead_id);
 const b = await f.send(valid); assert.equal((await b.json()).duplicate, true);
 assert.equal(f.leads.length, 1); assert.equal(f.notifications.length, 1);
});
test('invalid contact, type, date or numeric ID is rejected before database reads', async () => {
 const f = fixture();
 for (const change of [{ email: 'invalid' }, { email: '', phone: '' }, { submitted_at: 'bad' }, { meta_lead_id: 123 }])
 assert.equal((await f.send({ ...valid, ...change })).status, 400);
 assert.equal(f.reads(), 0);
});
test('every Meta lead is recognized as tub to shower conversion whatever the form sent', async () => {
 const f = fixture();
 let n = 0;
 for (const renovation_type of ['Unknown', '', 'Full Kitchen Renovation']) {
  const res = await f.send({ ...valid, meta_lead_id: '90000000000000000' + n++, renovation_type });
  assert.equal(res.status, 201);
 }
 assert.ok(f.leads.every(l => l.lead_type === 'Tub to Shower Conversion' && l.renovation_type === 'Tub to Shower Conversion'));
});
test('assigned Meta lead emails the rep and records the send time', async () => {
 const f = fixture(); const res = await f.send(valid); assert.equal(res.status, 201);
 assert.equal(f.emails.length, 1);
 assert.equal(f.emails[0].to, 'rep@example.com');
 assert.match(f.emails[0].subject, /Meta Lead/i);
 assert.match(f.emails[0].body, /Meta/);
 assert.match(f.emails[0].body, /Test Lead/);
 assert.ok(f.leads[0].assignment_email_sent_at);
 assert.equal((await res.json()).email_status, 'sent');
});
test('failed assignment email never marks the lead as emailed or loses it', async () => {
 const f = fixture();
 f.deps.client = () => ({ asServiceRole: { entities: {
 Lead: { filter: async () => f.leads, create: async data => { const l = { ...data, id: 'y' }; f.leads.push(l); return l; }, update: async () => {} },
 Notification: { create: async () => {} }
 }, functions: { invoke: async () => ({ data: { lead_number: '1003' } }) },
 integrations: { Core: { SendEmail: async () => { throw Error('smtp down'); } } } } });
 const res = await f.send(valid); assert.equal(res.status, 201);
 const body = await res.json();
 assert.equal(body.email_status, 'failed'); assert.equal(f.leads.length, 1);
 assert.equal(f.leads[0].assignment_email_sent_at, undefined);
});
test('notification failure preserves accepted lead and retry remains duplicate', async () => {
 const f = fixture(); f.deps.client = () => ({ asServiceRole: { entities: {
 Lead: { filter: async () => f.leads, create: async data => { const l = { ...data, id: 'x' }; f.leads.push(l); return l; } },
 Notification: { create: async () => { throw Error('down'); } }
 }, functions: { invoke: async () => ({ data: { lead_number: '1002' } }) } } });
 const res = await f.send(valid); assert.equal(res.status, 201);
 assert.equal((await res.json()).notification, 'failed'); assert.equal((await (await f.send(valid)).json()).duplicate, true);
});