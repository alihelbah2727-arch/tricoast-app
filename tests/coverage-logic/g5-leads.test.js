/**
 * Modules covered: src/lib/leadAssignment.js, src/lib/leadWorkflow.js,
 * src/lib/leadSourceGroups.js, src/lib/leadFormConfig.js, src/lib/leadIntakeScope.js,
 * src/lib/leadPreQualification.js, src/lib/leadTypeMap.js, src/lib/metaLead.js,
 * src/lib/leadBulkImport.js (gaps not covered by tests/leadBulkImport.test.js),
 * src/lib/briefingData.js
 * Findings: D6 (local "today"), none new.
 *
 * Plain English: who may reassign a lead (admin / sales manager / data admin
 * only), the five lead milestones and the "next best action" shown to reps,
 * the source groups on the Sales page, which leads count as automated intake,
 * the pre-qualifying date stamped when a call is logged (local day, not UTC),
 * Meta form answers parsed for display, the bulk CSV import (delimiters,
 * escaped quotes, email/phone matching, batch writes with per-row fallback)
 * and the server filters behind the Daily Briefing (local Monday-Monday week).
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({
  invoke: vi.fn(), invalidate: vi.fn(), leadUpdate: vi.fn(), leadFilter: vi.fn(), leadCreate: vi.fn(),
  bulkCreate: vi.fn(), bulkUpdate: vi.fn(), quoteCount: vi.fn(), quoteAgg: vi.fn(), leadCount: vi.fn(),
  orderCount: vi.fn(), fetchAll: vi.fn(),
}));
vi.mock('@/api/base44Client', () => ({
  base44: {
    functions: { invoke: (...a) => h.invoke(...a) },
    entities: {
      Lead: {
        update: (...a) => h.leadUpdate(...a), filter: (...a) => h.leadFilter(...a), create: (...a) => h.leadCreate(...a),
        bulkCreate: (...a) => h.bulkCreate(...a), bulkUpdate: (...a) => h.bulkUpdate(...a), count: (...a) => h.leadCount(...a),
      },
      Quote: { count: (...a) => h.quoteCount(...a), aggregate: (...a) => h.quoteAgg(...a) },
      MaterialOrder: { count: (...a) => h.orderCount(...a) },
    },
  },
}));
vi.mock('@/lib/query-client', () => ({ queryClientInstance: { invalidateQueries: (...a) => h.invalidate(...a) } }));
vi.mock('@/lib/kpiFetch', () => ({ fetchAllRecords: (...a) => h.fetchAll(...a) }));

import { canWriteLeadAssignment, isSalesConsultant, canAssignLeads, claimLeadForSelf, withoutLeadAssignment } from '@/lib/leadAssignment';
import { deriveLeadWorkflow } from '@/lib/leadWorkflow';
import { LEAD_SOURCE_GROUPS, leadSourceGroupKey, matchesLeadSourceGroup } from '@/lib/leadSourceGroups';
import { DEFAULT_RENOVATION_TYPES, SOURCES, LEAD_STATUSES as FORM_STATUSES, CANADIAN_REGIONS, EMPTY_FORM, generatePrivateLeadNumber } from '@/lib/leadFormConfig';
import { INTAKE_SOURCES, isIntakeLead, filterIntakeLeads } from '@/lib/leadIntakeScope';
import { markCallPreQualified } from '@/lib/leadPreQualification';
import { LEAD_TYPES, RENOVATION_TYPES, renovationTypesForLeadType, leadTypeForRenovationType, resolveLeadType } from '@/lib/leadTypeMap';
import { META_LEAD_TYPE, isMetaLead, metaLeadType, parseMetaLead } from '@/lib/metaLead';
import { parseCsv, mapRow, buildMatchIndex, planRows, executePlan, MAX_FILE_BYTES } from '@/lib/leadBulkImport';
import { SOLD_STATUSES, EMPTY_BRIEFING_STATS, EMPTY_BRIEFING_LISTS, briefingBounds, loadBriefingTotals, loadBriefingLists } from '@/lib/briefingData';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });
beforeEach(() => { Object.values(h).forEach(fn => fn.mockReset()); });
afterEach(() => { vi.useRealTimers(); });

describe('leadAssignment', () => {
  it('only admin, sales_manager and data_admin may write the assignment', () => {
    expect(canWriteLeadAssignment({ role: ' Admin ' })).toBe(true);
    expect(canWriteLeadAssignment({ role: 'sales_manager' })).toBe(true);
    expect(canWriteLeadAssignment({ role: 'data_admin' })).toBe(true);
    expect(canWriteLeadAssignment({ role: 'finance' })).toBe(false);
    expect(canWriteLeadAssignment(null)).toBe(false);
  });
  it('consultants (role user / consultant) cannot assign; others "can" in the UI', () => {
    expect(isSalesConsultant({ role: 'user' })).toBe(true);
    expect(isSalesConsultant({ role: 'Consultant' })).toBe(true);
    expect(canAssignLeads({ role: 'user' })).toBe(false);
    expect(canAssignLeads({ role: 'finance' })).toBe(true);
  });
  it('CURRENT BEHAVIOUR — pending owner decision: canAssignLeads is true for roles the entity will refuse (finance)', () => {
    expect(canAssignLeads({ role: 'finance' }) && !canWriteLeadAssignment({ role: 'finance' })).toBe(true);
  });
  it('withoutLeadAssignment strips only the two assignment fields', () => {
    expect(withoutLeadAssignment({ a: 1, assigned_to_email: 'x', assigned_to_name: 'y' })).toEqual({ a: 1 });
    expect(withoutLeadAssignment(null)).toBeNull();
  });
  it('claimLeadForSelf: success refreshes the 7 dashboard queries', async () => {
    h.invoke.mockResolvedValue({});
    expect(await claimLeadForSelf('L1')).toBe(true);
    expect(h.invoke).toHaveBeenCalledWith('claimLeadAssignment', { lead_id: 'L1' });
    expect(h.invalidate).toHaveBeenCalledTimes(7);
    expect(h.invalidate).toHaveBeenCalledWith({ queryKey: ['kpi-rep-leads'] });
  });
  it('claimLeadForSelf: retries once, then gives up', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.invoke.mockImplementationOnce(async () => { throw new Error('blip'); }).mockResolvedValueOnce({});
    expect(await claimLeadForSelf('L1')).toBe(true);
    expect(h.invoke).toHaveBeenCalledTimes(2);
    h.invoke.mockReset();
    h.invoke.mockImplementation(async () => { throw new Error('down'); });
    expect(await claimLeadForSelf('L1')).toBe(false);
    expect(h.invoke).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith('claimLeadAssignment failed:', 'down');
    expect(await claimLeadForSelf('')).toBe(false);
    warn.mockRestore();
  });
});

describe('deriveLeadWorkflow', () => {
  const names = (w) => w.milestones.map(m => `${m.key}:${m.done ? 'Y' : 'n'}${m.current ? '*' : ''}`).join(' ');
  it('null lead -> null; brand new lead -> first contact', () => {
    expect(deriveLeadWorkflow(null)).toBeNull();
    const w = deriveLeadWorkflow({ status: 'New' }, 'not-array', null);
    expect(names(w)).toBe('contacted:n* qualified:n site_visit:n quote:n outcome:n');
    expect(w.next).toEqual({ label: 'Make first contact', hint: expect.any(String), cta: { label: 'Log a call', kind: 'log' } });
  });
  it('contacted via earliest call; next is pre-qualify', () => {
    const w = deriveLeadWorkflow({ status: 'New' }, [
      { type: 'note', created_date: '2026-11-01T10:00:00Z' },
      { type: 'email', created_date: '2026-11-05T15:00:00Z' },
      { type: 'phone_call', created_date: '2026-11-03T15:00:00Z' },
    ]);
    expect(w.milestones[0]).toMatchObject({ done: true, dateLabel: 'Nov 3' });
    expect(w.next.label).toBe('Pre-qualify the lead');
  });
  it('date-only values are read at local noon (no D6 shift)', () => {
    const w = deriveLeadWorkflow({ status: 'In Progress', pre_qualifying_date: '2026-11-03', site_visit_date: '2026-11-10' });
    expect(w.milestones[1].dateLabel).toBe('Nov 3');
    expect(w.milestones[2].dateLabel).toBe('Nov 10');
    expect(w.next.label).toBe('Build the quote');
    expect(w.next.cta.kind).toBe('quote');
  });
  it('qualified but no site visit -> book the site visit; bad dates give null labels', () => {
    const w = deriveLeadWorkflow({ status: 'In Progress', ai_qualified_at: 'garbage' });
    expect(w.milestones[1]).toMatchObject({ done: true, dateLabel: null });
    expect(w.next.label).toBe('Book the site visit');
  });
  it('a sent quote not signed -> follow up; signed -> keep moving', () => {
    const quotes = [
      { status: 'Draft', created_date: '2026-11-12T12:00:00Z' },
      { status: 'Sent', quote_number: 'Q-1001', quote_date: '2026-11-11', site_visit_date: '2026-11-09', created_date: '2026-11-11T12:00:00Z' },
    ];
    const w = deriveLeadWorkflow({ status: 'In Progress', ai_last_contacted_at: '2026-11-02T12:00:00Z' }, [], quotes);
    expect(w.milestones[3]).toMatchObject({ label: 'Quote · 2', dateLabel: 'Nov 11', done: true });
    expect(w.milestones[2].dateLabel).toBe('Nov 9');
    expect(w.milestones[4].current).toBe(true);
    expect(w.next).toMatchObject({ label: 'Follow up on the quote', hint: 'Q-1001 is with the customer.' });
    quotes[1].customer_signature = 'data:sig';
    expect(deriveLeadWorkflow({ status: 'In Progress' }, [], quotes).next.label).toBe('Keep the lead moving');
  });
  it('sold via a quote: outcome current even with skipped steps', () => {
    const w = deriveLeadWorkflow({ status: 'In Progress' }, [], [{ status: 'Sold', sold_date: '2026-11-15' }]);
    expect(w.milestones[4]).toMatchObject({ label: 'Sold', done: true, current: true, dateLabel: 'Nov 15' });
    expect(w.next.label).toBe('Quote sold');
  });
  it('closed lead with and without a reason; on hold', () => {
    const c = deriveLeadWorkflow({ status: 'Lost', updated_date: '2026-11-16T15:00:00Z', closing_reason_category: 'Price' });
    expect(c.milestones[4]).toMatchObject({ label: 'Closed', current: true, dateLabel: 'Nov 16' });
    expect(c.next.hint).toBe('Reason recorded: Price');
    expect(deriveLeadWorkflow({ status: 'No Opportunity' }).next.hint).toBe('Record the closing reason on this tab.');
    expect(deriveLeadWorkflow({ status: 'On Hold' }).next.label).toBe('Lead on hold');
  });
});

describe('leadSourceGroups', () => {
  it.each([
    [{ booking_id: 'META:123', source: '' }, 'meta'],
    [{ source: 'Facebook' }, 'meta'],
    [{ source: 'FB' }, 'meta'],
    [{ source: 'Home Depot' }, 'home_depot'],
    [{ source: 'HD store' }, 'home_depot'],
    [{ source: 'Website form' }, 'online'],
    [{ source: 'Walk-in' }, 'walkin_phone'],
    [{ source: 'Phone' }, 'walkin_phone'],
    [{ source: 'Referral' }, 'referral'],
    [{ source: 'Repeat customer' }, 'referral'],
    [{ source: 'Private Lead' }, 'manual'],
    [{ source: '' }, 'manual'],
    [null, 'manual'],
  ])('%j -> %s', (lead, key) => {
    expect(leadSourceGroupKey(lead)).toBe(key);
  });
  it('matchesLeadSourceGroup', () => {
    expect(LEAD_SOURCE_GROUPS).toHaveLength(6);
    expect(matchesLeadSourceGroup({ source: 'Meta' }, 'all')).toBe(true);
    expect(matchesLeadSourceGroup({ source: 'Meta' }, '')).toBe(true);
    expect(matchesLeadSourceGroup({ source: 'Meta' }, 'meta')).toBe(true);
    expect(matchesLeadSourceGroup({ source: 'Meta' }, 'online')).toBe(false);
  });
  it('pins today: free-text matching puts "Information session" in Online (matches "form")', () => {
    expect(leadSourceGroupKey({ source: 'Information session' })).toBe('online');
  });
});

describe('leadFormConfig and leadIntakeScope', () => {
  it('form defaults', () => {
    expect(EMPTY_FORM.status).toBe('New');
    expect(SOURCES).toContain('Meta');
    expect(FORM_STATUSES).toContain('Cancelled');
    expect(CANADIAN_REGIONS).toContain('Red Deer');
    expect(DEFAULT_RENOVATION_TYPES).not.toContain('Home Renos');
  });
  it('generatePrivateLeadNumber is PL- plus 6 digits', () => {
    const spy = vi.spyOn(Math, 'random');
    spy.mockReturnValueOnce(0).mockReturnValueOnce(0.9999999);
    expect(generatePrivateLeadNumber()).toBe('PL-100000');
    expect(generatePrivateLeadNumber()).toBe('PL-999999');
    spy.mockRestore();
    expect(generatePrivateLeadNumber()).toMatch(/^PL-\d{6}$/);
  });
  it('intake = intake source AND (service account OR HD lead with booking id)', () => {
    expect(INTAKE_SOURCES).toContain('Facebook');
    expect(isIntakeLead({ source: 'Meta', created_by: 'service+abc' })).toBe(true);
    expect(isIntakeLead({ source: 'Meta', created_by: 'rep@example.test' })).toBe(false);
    expect(isIntakeLead({ source: 'Home Depot', created_by: 'mgr@example.test', booking_id: 'B1' })).toBe(true);
    expect(isIntakeLead({ source: 'Home Depot', created_by: 'rep@example.test' })).toBe(false);
    expect(isIntakeLead({ source: 'Walk-in', created_by: 'service+x' })).toBe(false);
    expect(isIntakeLead(null)).toBe(false);
    expect(filterIntakeLeads([{ source: 'Outlook Email', created_by: 'service+1' }, { source: 'Online' }])).toHaveLength(1);
    expect(filterIntakeLeads(null)).toEqual([]);
  });
});

describe('markCallPreQualified (local day)', () => {
  it('stamps the LOCAL date: 9 pm Toronto on Nov 18 is still Nov 18 (UTC is already Nov 19)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-19T02:00:00Z'));
    expect(await markCallPreQualified({ id: 'L1' })).toBe(true);
    expect(h.leadUpdate).toHaveBeenCalledWith('L1', { pre_qualifying_date: '2026-11-18' });
  });
  it('never overwrites an existing date; needs an id', async () => {
    expect(await markCallPreQualified({ id: 'L1', pre_qualifying_date: '2026-01-01' })).toBe(false);
    expect(await markCallPreQualified({})).toBe(false);
    expect(await markCallPreQualified(null)).toBe(false);
    expect(h.leadUpdate).not.toHaveBeenCalled();
  });
});

describe('leadTypeMap', () => {
  it('renovation types per lead type, falling back to the full list', () => {
    expect(renovationTypesForLeadType('Bathroom')).toEqual(['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build']);
    expect(renovationTypesForLeadType('Measure')).toBe(RENOVATION_TYPES);
    expect(renovationTypesForLeadType('Renos for Realtors')).toBe(RENOVATION_TYPES);
    expect(renovationTypesForLeadType('')).toBe(RENOVATION_TYPES);
    expect(LEAD_TYPES).toHaveLength(12);
  });
  it('reverse map and resolveLeadType priority', () => {
    expect(leadTypeForRenovationType('Basement Bath New Build')).toBe('Basement');
    expect(leadTypeForRenovationType('Unknown')).toBeNull();
    expect(leadTypeForRenovationType(null)).toBeNull();
    expect(resolveLeadType({ lead_type: 'Kitchen', renovation_type: 'Tile Install' })).toBe('Kitchen');
    expect(resolveLeadType({ renovation_type: 'Tile Install' })).toBe('Tiles');
    expect(resolveLeadType({}, [{ renovation_type: 'Powder Room' }])).toBe('Bathroom');
    expect(resolveLeadType(null)).toBe('');
  });
});

describe('metaLead', () => {
  it('recognises Meta leads by booking id or source', () => {
    expect(isMetaLead({ booking_id: 'meta:9' })).toBe(true);
    expect(isMetaLead({ source: 'Instagram' })).toBe(true);
    expect(isMetaLead({ source: 'Home Depot' })).toBe(false);
    expect(isMetaLead(null)).toBe(false);
    expect(metaLeadType({ source: 'Meta' })).toBe(META_LEAD_TYPE);
    expect(metaLeadType({ source: 'Online' })).toBe('');
    expect(parseMetaLead({ source: 'Online' })).toBeNull();
    expect(parseMetaLead(null)).toBeNull();
  });
  it('parses JSON form answers, metadata and lead id from notes', () => {
    const notes = [
      'Form answers: {"email":"x@example.test","budget_range":"10k_to_20k","own_home":true,"when_are_you_looking_to_start":"within_3-6_months","property_type":"condo","sq_ft":"1,200","empty":""}',
      'Meta lead id: 98765',
      '{"submitted_at":"2026-11-01T14:00:00Z","campaign_name":"Fall Tubs","form_id":111,"ad_id":222}',
      '',
    ].join('\n');
    const r = parseMetaLead({ booking_id: 'META:123', notes });
    expect(r.metaId).toBe('98765');
    expect(r.campaign).toBe('Fall Tubs');
    expect(r.answers).toEqual([
      { label: 'Homeowner', value: 'Yes' },
      { label: 'Property type', value: 'Condo' },
      { label: 'Start timeline', value: 'Within 3-6 months' },
      { label: 'Budget', value: '10k to 20k' },
      { label: 'Sq ft', value: '1,200' },
    ]);
    expect(r.details.map(d => d.label)).toEqual(['Submitted', 'Campaign', 'Form', 'Ad']);
    expect(r.details[2].value).toBe('111');
  });
  it('legacy run-together answers are split into homeowner / property / timeline', () => {
    const r = parseMetaLead({ source: 'Facebook', booking_id: 'META:55', notes: 'yes home within_3–6_months' });
    expect(r.metaId).toBe('55');
    expect(r.answers).toEqual([
      { label: 'Homeowner', value: 'Yes' },
      { label: 'Property type', value: 'Home' },
      { label: 'Start timeline', value: 'Within 3–6 months' },
    ]);
  });
  it('unrecognised prose becomes a form response; bad JSON lines are prose', () => {
    expect(parseMetaLead({ source: 'Meta', notes: 'call after five' }).answers).toEqual([{ label: 'Form response', value: 'Call after five' }]);
    const r = parseMetaLead({ source: 'Meta', notes: 'Form answers: {broken\nasap condo extra words' });
    expect(r.answers).toEqual([
      { label: 'Property type', value: 'Condo' },
      { label: 'Start timeline', value: 'Asap' },
      { label: 'Other answer', value: 'Extra words' },
    ]);
    expect(r.details).toEqual([]);
    expect(parseMetaLead({ source: 'Meta', notes: '{"submitted_at":"nope"}\nMeta lead id:' }).details).toEqual([]);
  });
  it('false and null answers', () => {
    const r = parseMetaLead({ source: 'Meta', notes: 'Form answers: {"is_homeowner":false,"budget":null,"Phone":"555"}' });
    expect(r.answers).toEqual([{ label: 'Homeowner', value: 'No' }]);
  });
});

describe('leadBulkImport — gaps', () => {
  it('detects ; and tab delimiters, BOM, escaped quotes and quoted newlines', () => {
    const semi = parseCsv('﻿Name;Email\n"Doe ""JD"" Jane";J@EXAMPLE.test\r\n');
    expect(semi.headers).toEqual(['name', 'email']);
    expect(semi.rows).toEqual([{ name: 'Doe "JD" Jane', email: 'J@EXAMPLE.test' }]);
    const tab = parseCsv('name\tnotes\nA\t"line1\nline2"\n\n\t\n');
    expect(tab.rows).toEqual([{ name: 'A', notes: 'line1\nline2' }]);
    expect(parseCsv('')).toEqual({ headers: [], rows: [] });
    expect(parseCsv('a,b\n1').rows).toEqual([{ a: '1', b: '' }]);
    expect(MAX_FILE_BYTES).toBe(10485760);
  });
  it('mapRow: aliases, canonical case, upper-case postal code, date normalisation', () => {
    const { fields, issues } = mapRow({ 'full name': 'Ann', 'e-mail': 'ANN@Example.test', zip: 'm5v 3a8', category: 'bathroom', type: '3pc bathroom', 'lead status': 'in progress', date: 'Jan 15, 2026', province: 'Ontario' });
    expect(issues).toEqual([]);
    expect(fields).toMatchObject({ customer_name: 'Ann', email: 'ann@example.test', postal_code: 'M5V 3A8', lead_type: 'Bathroom', renovation_type: '3PC Bathroom', status: 'In Progress', date_lead_captured: '2026-01-15', region: 'Ontario' });
    expect(mapRow({ name: 'B', 'lead_type': 'Weird' }).issues[0].message).toBe('Unknown lead type "Weird" — ignored');
  });
  it('buildMatchIndex: chunks of 40, prefers a root lead, phone variants', async () => {
    h.leadFilter.mockImplementation(async (q) => {
      if (q.email) return { items: [
        { id: 'child', email: 'a@example.test', parent_lead_id: 'root' },
        { id: 'root', email: ' A@example.test ' },
        { id: 'blank', email: '' },
      ] };
      return { items: [{ id: 'p1', phone: '(416) 555-1234' }, { id: 'p2', phone: '416.555.1234' }, { id: 'short', phone: '555' }] };
    });
    const emails = Array.from({ length: 41 }, (_, i) => ({ email: i === 0 ? 'a@example.test' : `u${i}@example.test`, phone: '' }));
    const idx = await buildMatchIndex([...emails, { email: '', phone: '+1 416-555-1234' }, { phone: '123' }]);
    expect(h.leadFilter.mock.calls.filter(c => c[0].email)).toHaveLength(2);
    expect(h.leadFilter.mock.calls[0][0].email.$in).toHaveLength(40);
    const phoneCall = h.leadFilter.mock.calls.find(c => c[0].phone);
    expect(phoneCall[0].phone.$in).toEqual(['4165551234', '416-555-1234', '(416) 555-1234', '416.555.1234', '416 555 1234', '14165551234', '+14165551234', '+1 (416) 555-1234']);
    expect(idx.byEmail.get('a@example.test').id).toBe('root');
    expect(idx.byPhone.get('4165551234').id).toBe('p1');
    expect(idx.byPhone.size).toBe(1);
  });
  it('planRows: phone match, carried errors and warnings', () => {
    const rows = [
      { rowNumber: 2, fields: { customer_name: 'A', email: '', phone: '416-555-1234' }, issues: [{ level: 'warning', message: 'w' }] },
      { rowNumber: 3, fields: { customer_name: 'B', email: '', phone: '4165551234' }, issues: [] },
      { rowNumber: 4, fields: { customer_name: 'C', email: '', phone: '' }, issues: [{ level: 'error', message: 'bad' }] },
    ];
    const plan = planRows(rows, { byEmail: new Map(), byPhone: new Map([['4165551234', { id: 'p1' }]]) });
    expect(plan.map(p => [p.action, p.matchedOn, p.warnings, p.errors])).toEqual([
      ['update', 'phone', ['w'], []],
      ['skip', 'phone', [], ['Duplicate of an earlier row in this file']],
      ['skip', null, [], ['bad']],
    ]);
  });
  it('executePlan: lead numbers, blank cells never overwrite, per-row fallback on batch failure', async () => {
    h.invoke.mockResolvedValue({ data: { lead_number: '1500' } });
    h.bulkCreate.mockImplementation(async () => { throw new Error('batch failed'); });
    h.leadCreate.mockImplementation(async (p) => { if (p.customer_name === 'Bad') throw new Error('Invalid email'); return p; });
    h.bulkUpdate.mockResolvedValue([]);
    const progress = vi.fn();
    const plan = [
      { action: 'create', rowNumber: 2, fields: { customer_name: 'Ann', email: 'a@example.test', phone: '', status: '' } },
      { action: 'create', rowNumber: 3, fields: { customer_name: 'Bad', email: 'x' } },
      { action: 'update', rowNumber: 4, match: { id: 'L9' }, fields: { customer_name: 'Cy', notes: '', status: 'Lost' } },
      { action: 'skip', rowNumber: 5, fields: {} },
    ];
    const r = await executePlan(plan, progress);
    expect(h.leadCreate).toHaveBeenCalledWith({ status: 'New', customer_name: 'Ann', email: 'a@example.test', lead_number: '1500' });
    expect(h.leadCreate).toHaveBeenCalledWith({ status: 'New', customer_name: 'Bad', email: 'x', lead_number: '1501' });
    expect(h.bulkUpdate).toHaveBeenCalledWith([{ id: 'L9', customer_name: 'Cy', status: 'Lost' }]);
    expect(r).toEqual({ created: 1, updated: 1, skipped: 2, failures: [{ rowNumber: 3, customerName: 'Bad', action: 'create', message: 'Invalid email' }] });
    expect(progress).toHaveBeenLastCalledWith(2, 3);
  });
  it('executePlan: update fallback, lead number failure, no creates -> no number request', async () => {
    h.invoke.mockImplementation(async () => { throw new Error('x'); });
    h.bulkCreate.mockResolvedValue([]);
    h.bulkUpdate.mockImplementation(async () => { throw new Error('batch'); });
    h.leadUpdate.mockImplementation(async (id) => { if (id === 'bad') throw {}; return {}; });
    const r = await executePlan([
      { action: 'create', rowNumber: 2, fields: { customer_name: 'N' } },
      { action: 'update', rowNumber: 3, match: { id: 'ok' }, fields: { customer_name: 'O', city: 'Toronto' } },
      { action: 'update', rowNumber: 4, match: { id: 'bad' }, fields: { customer_name: 'P' } },
    ]);
    expect(h.bulkCreate).toHaveBeenCalledWith([{ status: 'New', customer_name: 'N' }]); // no lead_number
    expect(h.leadUpdate).toHaveBeenCalledWith('ok', { customer_name: 'O', city: 'Toronto' });
    expect(r).toEqual({ created: 1, updated: 1, skipped: 1, failures: [{ rowNumber: 4, customerName: 'P', action: 'update', message: 'Save failed' }] });
    h.invoke.mockReset();
    await executePlan([{ action: 'skip', fields: {} }]);
    expect(h.invoke).not.toHaveBeenCalled();
  });
});

describe('briefingData', () => {
  it('bounds: local Monday-to-Monday week and local day (Wed Nov 18 2026, 9 pm Toronto)', () => {
    const b = briefingBounds(new Date(2026, 10, 18, 21, 0));
    expect(b).toEqual({
      weekStartDate: '2026-11-16', nextMondayDate: '2026-11-23',
      weekStartIso: '2026-11-16T05:00:00.000Z', nextMondayIso: '2026-11-23T05:00:00.000Z',
      todayDate: '2026-11-18', todayStartIso: '2026-11-18T05:00:00.000Z', tomorrowStartIso: '2026-11-19T05:00:00.000Z',
      staleCutoffIso: '2026-11-11T02:00:00.000Z',
    });
  });
  it('bounds: a Sunday belongs to the week that started the previous Monday', () => {
    expect(briefingBounds(new Date(2026, 10, 22, 10)).weekStartDate).toBe('2026-11-16');
  });
  it('constants', () => {
    expect(SOLD_STATUSES).toEqual(['Sold', 'Sold Paid in Full']);
    expect(Object.keys(EMPTY_BRIEFING_STATS)).toHaveLength(12);
    expect(Object.keys(EMPTY_BRIEFING_LISTS)).toHaveLength(11);
  });
  it('loadBriefingTotals for a sales rep: own scope, revenue from subtotal, hidden sections are 0', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 18, 10));
    h.quoteAgg.mockImplementation(async ({ sum }) => (sum === 'subtotal'
      ? { rows: [{ status: 'Sold', count: 2, sum_subtotal: 15000.5 }, { status: 'Sold Paid in Full', count: 1, sum_subtotal: 4999.5 }] }
      : [{ count: 3, sum_total: 22600 }]));
    h.quoteCount.mockResolvedValue(4);
    const r = await loadBriefingTotals({ user: { email: 'rep@example.test' }, roles: { isSalesRep: true } });
    expect(r).toEqual({
      soldThisWeek: 3, weekRevenue: 20000, pendingQuotes: 4, newQuotes: 4, totalSold: 4, flaggedQuotes: 4,
      siteVisitsToday: 0, newLeadsToday: 0, staleLeads: 0, incompletePOs: 0, deliveriesToday: 0, pendingApprovals: 0,
    });
    const soldQuery = h.quoteAgg.mock.calls[0][0].query;
    expect(soldQuery.sales_rep_email).toBe('rep@example.test');
    expect(soldQuery.$or[0]).toEqual({ sold_date: { $gte: '2026-11-16', $lt: '2026-11-23' } });
    expect(h.quoteCount).toHaveBeenCalledWith({ sales_rep_email: 'rep@example.test', status: { $in: ['Pending', 'Sent'] } });
    expect(h.leadCount).not.toHaveBeenCalled();
  });
  it('loadBriefingTotals for a manager: revenue falls back to total when subtotals sum to 0', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 18, 10));
    h.quoteAgg.mockImplementation(async ({ sum }) => (sum === 'subtotal' ? { rows: [{ count: 1 }] } : { rows: [{ sum_total: 1130 }, {}] }));
    h.quoteCount.mockResolvedValue(1);
    h.leadCount.mockResolvedValue(2);
    h.orderCount.mockResolvedValue(5);
    const r = await loadBriefingTotals({ user: { email: 'm@example.test' }, roles: { canSeeLeads: true, canSeeOrders: true, canSeeApprovals: true } });
    expect(r).toMatchObject({ soldThisWeek: 1, weekRevenue: 1130, siteVisitsToday: 2, incompletePOs: 5, deliveriesToday: 5, pendingApprovals: 1 });
    expect(h.leadCount).toHaveBeenCalledWith({ site_visit_date: '2026-11-18' });
    expect(h.orderCount).toHaveBeenCalledWith({ delivery_date: '2026-11-18', materials_arrived_date: { $in: [null, ''] } });
  });
  it('loadBriefingLists: field lists and caps per role', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 18, 10));
    h.fetchAll.mockImplementation(async (entity) => ({ items: [{ entity }] }));
    const rep = await loadBriefingLists({ user: { email: 'rep@example.test' }, roles: { isSalesRep: true, canSeeLeads: true } });
    expect(rep.soldThisWeek).toEqual([{ entity: 'Quote' }]);
    expect(rep.staleLeads).toEqual([{ entity: 'Lead' }]);
    expect(rep.approvals).toEqual([]);
    expect(rep.incompletePOs).toEqual([]);
    const leadCall = h.fetchAll.mock.calls.find(c => c[0] === 'Lead');
    expect(leadCall[1].assigned_to_email).toBe('rep@example.test');
    expect(leadCall[2]).toMatchObject({ maxRecords: 300, sort: '-created_date' });
    const quoteCall = h.fetchAll.mock.calls.find(c => c[0] === 'Quote');
    expect(quoteCall[2].maxRecords).toBe(2000);
    expect(quoteCall[2].fields).toContain('commission_override_by_finance');

    h.fetchAll.mockClear();
    const mgr = await loadBriefingLists({ user: { email: 'm@example.test' }, roles: { canSeeOrders: true, canSeeApprovals: true, canSeeLeads: true } });
    expect(mgr.approvals).toEqual([{ entity: 'Quote' }]);
    expect(mgr.deliveriesToday).toEqual([{ entity: 'MaterialOrder' }]);
    expect(h.fetchAll.mock.calls.find(c => c[0] === 'Lead')[2].maxRecords).toBe(500);
    expect(h.fetchAll.mock.calls.find(c => c[0] === 'MaterialOrder')[2].maxRecords).toBe(300);
    const none = await loadBriefingLists({ user: {}, roles: {} });
    expect(none.siteVisitsToday).toEqual([]);
  });
});
