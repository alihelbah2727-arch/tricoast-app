import test from 'node:test';
import assert from 'node:assert/strict';
import { importMetaLead } from '../base44/shared/importMetaLead.js';
function fixture() {
 const leads = []; const notifications = [];
 const service = { entities: {
 Lead: { filter: async q => leads.filter(l => l.booking_id === q.booking_id), create: async data => { const l = { ...data, id: 'lead-1' }; leads.push(l); return l; } },
 Notification: { create: async n => notifications.push(n) }
 }, functions: { invoke: async () => ({ data: { lead_number: '1001' } }) } };
 let reads = 0;
 const deps = { key: 'test-key', client: () => { reads++; return { asServiceRole: service }; }, assign: async () => ({ rep_email: 'rep@example.com', rep_name: 'Rep' }) };
 const send = (data, key = 'test-key') => importMetaLead(new Request('https://example.test', { method: 'POST', headers: { 'x-integration-key': key }, body: JSON.stringify(data) }), deps);
 return { leads, notifications, send, deps, reads: () => reads };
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
test('notification failure preserves accepted lead and retry remains duplicate', async () => {
 const f = fixture(); f.deps.client = () => ({ asServiceRole: { entities: {
 Lead: { filter: async () => f.leads, create: async data => { const l = { ...data, id: 'x' }; f.leads.push(l); return l; } },
 Notification: { create: async () => { throw Error('down'); } }
 }, functions: { invoke: async () => ({ data: { lead_number: '1002' } }) } } });
 const res = await f.send(valid); assert.equal(res.status, 201);
 assert.equal((await res.json()).notification, 'failed'); assert.equal((await (await f.send(valid)).json()).duplicate, true);
});