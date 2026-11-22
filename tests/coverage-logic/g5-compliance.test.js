/**
 * Modules covered: src/lib/complianceMetrics.js, src/lib/complianceStatus.js,
 * src/lib/inactiveOwners.js, src/lib/scopeReviewAcks.js, src/lib/scopeAuditLog.js,
 * src/lib/regionUtils.js, src/lib/tradeColors.js
 * Findings: D6 (expiry dates parsed as UTC), M2 context (sub-region -> parent
 * pricing region), NEW-G5-6 (archived subcontractor's credentials still counted).
 *
 * Plain English: the contractor-compliance percentage counts dated documents
 * that are valid or expiring within 30 days. Expiry dates are parsed as UTC
 * midnight (D6), so a document that expires today flips from "expiring" to
 * "expired" at 7 pm Toronto time on its own expiry day. Renewed vendor
 * credentials override stale built-in WSIB / liability dates. Scope reviews
 * need Scheduling, PM and Subcontractor acknowledgements. Sub-regions map to
 * their parent pricing region (Victoria -> British Columbia) and Quebec falls
 * back to the Ontario catalog.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';

const ack = { filter: vi.fn(), update: vi.fn(), create: vi.fn() };
const audit = { create: vi.fn() };
vi.mock('@/api/base44Client', () => ({
  base44: { entities: { ScopeReviewAck: { filter: (...a) => ack.filter(...a), update: (...a) => ack.update(...a), create: (...a) => ack.create(...a) }, ScopeAuditLog: { create: (...a) => audit.create(...a) } } },
}));

import { getComplianceStatus, computeComplianceMetrics } from '@/lib/complianceMetrics';
import { getLatestCredentialExpiry, effectiveWsib, effectiveLiability, isMergedCredentialType } from '@/lib/complianceStatus';
import { inactiveOwnerKeys, isCredentialOwnedByInactive } from '@/lib/inactiveOwners';
import { ACK_ROLES, ACK_TONE, resolveAckRole, ackKey, indexAcks, ackStatusFor, fetchAcksForQuotes, fetchAcksForQuote, saveScopeAck } from '@/lib/scopeReviewAcks';
import { logScopeAudit } from '@/lib/scopeAuditLog';
import { REGION_TO_PRICING_REGION, getPricingRegion, getDisplayRegion, regionMatches, regionMatchesWithFallback } from '@/lib/regionUtils';
import { TRADE_STYLES, getTradeStyle } from '@/lib/tradeColors';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });
afterEach(() => { vi.useRealTimers(); });
const freeze = (y, mo, d, h) => { vi.useFakeTimers(); vi.setSystemTime(new Date(y, mo, d, h)); };

describe('getComplianceStatus', () => {
  it('none / expired / expiring (<=30 days) / valid', () => {
    freeze(2026, 10, 18, 10);
    expect(getComplianceStatus('')).toBe('none');
    expect(getComplianceStatus('not a date')).toBe('none');
    expect(getComplianceStatus('2026-11-16')).toBe('expired');
    expect(getComplianceStatus('2026-12-18')).toBe('expiring');
    expect(getComplianceStatus('2027-01-31')).toBe('valid');
  });
  it('a document expiring today is "expiring" in the morning', () => {
    freeze(2026, 10, 18, 10);
    expect(getComplianceStatus('2026-11-18')).toBe('expiring');
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: a document expiring today is still "expiring" at 8 pm Toronto time', () => {
    // complianceMetrics.js:12 new Date('2026-11-18') = Nov 17 7 pm local.
    freeze(2026, 10, 18, 20);
    expect(getComplianceStatus('2026-11-18')).toBe('expiring');
  });
  it('pins today: after 7 pm on the expiry day it reads "expired"', () => {
    freeze(2026, 10, 18, 20);
    expect(getComplianceStatus('2026-11-18')).toBe('expired');
  });
});

describe('computeComplianceMetrics', () => {
  it('worked example: 5 dated docs, 1 expired -> 80%', () => {
    freeze(2026, 10, 18, 10);
    const r = computeComplianceMetrics({
      subcontractors: [
        { id: 's1', liability_insurance_expiry: '2027-06-01', wsib_expiry: '2026-11-01', home_depot_badges: [{ expiry_date: '2026-12-01' }, { expiry_date: null }], installers: [{}, {}] },
        { id: 's2', is_active: false, wsib_expiry: '2020-01-01' },
        { id: 's3', archived: true, wsib_expiry: '2020-01-01' },
        null,
      ],
      credentials: [
        { owner_type: 'subcontractor', owner_id: 's1', expiry_date: '2027-03-01' },
        { owner_type: 'subcontractor', owner_id: 's2', expiry_date: '2020-01-01' }, // inactive owner: skipped
      ],
      installers: [
        { id: 'i1', license_expiry: '2027-02-01', home_depot_badges: [{ expiry_date: 'bad' }] },
        { id: 'i2', is_active: false, license_expiry: '2020-01-01' },
      ],
    });
    expect(r).toEqual({ expired: 1, expiring: 1, valid: 3, withExpiry: 5, complianceRate: 80, totalInstallers: 1 });
  });
  it('installer count falls back to installers listed on subcontractors; empty input is 0%', () => {
    const r = computeComplianceMetrics({ subcontractors: [{ id: 's', installers: [{}, {}, {}] }, { id: 't' }] });
    expect(r.totalInstallers).toBe(3);
    expect(r.complianceRate).toBe(0);
    expect(computeComplianceMetrics()).toEqual({ expired: 0, expiring: 0, valid: 0, withExpiry: 0, complianceRate: 0, totalInstallers: 0 });
  });
  it('rounding: 2 of 3 valid is 67%', () => {
    freeze(2026, 10, 18, 10);
    expect(computeComplianceMetrics({ credentials: [{ expiry_date: '2027-06-01' }, { expiry_date: '2027-06-01' }, { expiry_date: '2020-06-01' }] }).complianceRate).toBe(67);
  });
  it('CURRENT BEHAVIOUR — pending owner decision: an archived (not deactivated) subcontractor\'s credentials still count', () => {
    // NEW-G5-6: its own built-in fields are excluded, its VendorCredentials are not.
    freeze(2026, 10, 18, 10);
    const r = computeComplianceMetrics({
      subcontractors: [{ id: 's3', archived: true }],
      credentials: [{ owner_type: 'subcontractor', owner_id: 's3', expiry_date: '2020-01-01' }],
    });
    expect(r.expired).toBe(1);
  });
});

describe('inactiveOwners', () => {
  it('collects inactive subcontractor / vendor / installer keys', () => {
    const keys = inactiveOwnerKeys({
      subcontractors: [{ id: 1, is_active: false }, { id: 2 }, null],
      vendors: [{ id: 3, is_active: false }, null],
      installers: [{ id: 4, is_active: false }, undefined],
    });
    expect([...keys]).toEqual(['subcontractor:1', 'vendor:3', 'installer:4']);
    expect(inactiveOwnerKeys().size).toBe(0);
  });
  it('owner_type defaults to vendor', () => {
    const keys = new Set(['vendor:3']);
    expect(isCredentialOwnedByInactive({ owner_id: 3 }, keys)).toBe(true);
    expect(isCredentialOwnedByInactive({ owner_id: 3, owner_type: 'installer' }, keys)).toBe(false);
    expect(isCredentialOwnedByInactive({}, keys)).toBe(false);
    expect(isCredentialOwnedByInactive({ owner_id: 3 }, null)).toBe(false);
  });
});

describe('complianceStatus — renewed credentials win', () => {
  const creds = [
    { credential_type: 'WSIB', expiry_date: '2026-05-01', document_url: 'u1' },
    { credential_type: 'Other', credential_label: 'WCB clearance', expiry_date: '2027-05-01' },
    { credential_type: 'wsib', expiry_date: 'bad' },
    { credential_type: 'WSIB' },
    { credential_type: 'General Liability Insurance', expiry_date: '2026-01-01', document_url: 'u3' },
  ];
  it('latest matching credential', () => {
    expect(getLatestCredentialExpiry(creds, ['wsib', 'wcb'])).toMatchObject({ iso: '2027-05-01', docUrl: null });
    expect(getLatestCredentialExpiry(null, ['wsib'])).toBeNull();
  });
  it('effectiveWsib: renewed credential beats an older built-in date; otherwise built-in kept', () => {
    expect(effectiveWsib({ wsib_expiry: '2026-12-01', wsib_document_url: 'b' }, creds)).toEqual({ expiry: '2027-05-01', docUrl: null });
    expect(effectiveWsib({ wsib_expiry: '2028-01-01', wsib_document_url: 'b' }, creds)).toEqual({ expiry: '2028-01-01', docUrl: 'b' });
    expect(effectiveWsib({ wsib_expiry: 'garbage' }, creds)).toEqual({ expiry: '2027-05-01', docUrl: null });
    expect(effectiveWsib(null, [])).toEqual({ expiry: null, docUrl: null });
  });
  it('effectiveLiability mirrors the WSIB rule', () => {
    expect(effectiveLiability({ liability_insurance_expiry: '2025-01-01' }, creds)).toEqual({ expiry: '2026-01-01', docUrl: 'u3' });
    expect(effectiveLiability({ liability_insurance_expiry: '2027-01-01', liability_insurance_document_url: 'L' }, creds)).toEqual({ expiry: '2027-01-01', docUrl: 'L' });
    expect(effectiveLiability({}, [])).toEqual({ expiry: null, docUrl: null });
  });
  it('isMergedCredentialType', () => {
    expect(isMergedCredentialType({ credential_type: 'WSIB' })).toBe(true);
    expect(isMergedCredentialType({ credential_label: 'Liability policy' })).toBe(true);
    expect(isMergedCredentialType({ credential_type: 'Home Depot badge' })).toBe(false);
  });
});

describe('scopeReviewAcks', () => {
  beforeEach(() => { ack.filter.mockReset(); ack.update.mockReset(); ack.create.mockReset(); });

  it('roles and tones', () => {
    expect(ACK_ROLES.map(r => r.key)).toEqual(['scheduling', 'project_manager', 'subcontractor']);
    ACK_ROLES.forEach(r => expect(ACK_TONE[r.tone]).toBeTruthy());
  });
  it('resolveAckRole', () => {
    expect(resolveAckRole({ role: 'Scheduling' })).toBe('scheduling');
    expect(resolveAckRole({ role: 'senior_project_manager' })).toBe('project_manager');
    expect(resolveAckRole({ role: 'project_manager' })).toBe('project_manager');
    expect(resolveAckRole({ role: 'subcontractor' })).toBe('subcontractor');
    expect(resolveAckRole({ role: 'admin' })).toBeNull();
    expect(resolveAckRole(null)).toBeNull();
  });
  it('indexAcks + ackStatusFor', () => {
    const map = indexAcks([
      { quote_id: 'q1', role: 'scheduling', acknowledged: true, acknowledged_by_name: 'Sam', acknowledged_at: '2026-11-01T10:00:00Z' },
      { quote_id: 'q1', role: 'project_manager', acknowledged: true, acknowledged_by_email: 'pm@example.test' },
      { quote_id: 'q1', role: 'subcontractor', acknowledged: false },
      { quote_id: 'q2' }, null,
    ]);
    expect(Object.keys(map)).toEqual([ackKey('q1', 'scheduling'), ackKey('q1', 'project_manager'), ackKey('q1', 'subcontractor')]);
    const s = ackStatusFor(map, 'q1');
    expect(s.done).toBe(2);
    expect(s.complete).toBe(false);
    expect(s.roles.map(r => [r.key, r.acked, r.by, r.at])).toEqual([
      ['scheduling', true, 'Sam', '2026-11-01T10:00:00Z'],
      ['project_manager', true, 'pm@example.test', null],
      ['subcontractor', false, '', null],
    ]);
    expect(indexAcks()).toEqual({});
  });
  it('all three acknowledged -> complete', () => {
    const map = indexAcks(ACK_ROLES.map(r => ({ quote_id: 'q', role: r.key, acknowledged: true })));
    expect(ackStatusFor(map, 'q')).toMatchObject({ done: 3, complete: true });
  });
  it('fetch helpers cap the id list at 150 and skip empty input', async () => {
    ack.filter.mockResolvedValue([]);
    expect(await fetchAcksForQuotes([])).toEqual([]);
    expect(await fetchAcksForQuote(null)).toEqual([]);
    expect(ack.filter).not.toHaveBeenCalled();
    const ids = Array.from({ length: 200 }, (_, i) => `q${i}`);
    await fetchAcksForQuotes(ids);
    expect(ack.filter.mock.calls[0][0].quote_id.$in).toHaveLength(150);
    expect(ack.filter.mock.calls[0].slice(1)).toEqual(['-created_date', 500]);
    await fetchAcksForQuote('q1');
    expect(ack.filter).toHaveBeenLastCalledWith({ quote_id: 'q1' }, '-created_date', 20);
  });
  it('saveScopeAck updates the existing record or creates one', async () => {
    freeze(2026, 10, 18, 10);
    ack.filter.mockResolvedValueOnce([{ id: 'a1' }]);
    ack.update.mockResolvedValue('updated');
    expect(await saveScopeAck({ quote: { id: 'q1' }, role: 'scheduling', user: { email: 's@example.test', full_name: 'Sam' } })).toBe('updated');
    expect(ack.update).toHaveBeenCalledWith('a1', {
      acknowledged: true, acknowledged_by_email: 's@example.test', acknowledged_by_name: 'Sam', acknowledged_at: new Date(2026, 10, 18, 10).toISOString(),
    });
    ack.filter.mockResolvedValueOnce([]);
    ack.create.mockResolvedValue('created');
    expect(await saveScopeAck({ quote: { id: 'q2', quote_number: 'Q-2' }, role: 'subcontractor' })).toBe('created');
    expect(ack.create.mock.calls[0][0]).toMatchObject({ quote_id: 'q2', quote_number: 'Q-2', customer_name: '', role: 'subcontractor', acknowledged_by_email: '' });
    await expect(saveScopeAck({ quote: {}, role: 'x' })).rejects.toThrow('Missing job or role');
    await expect(saveScopeAck({ quote: { id: 'q' } })).rejects.toThrow('Missing job or role');
  });
});

describe('logScopeAudit', () => {
  beforeEach(() => { audit.create.mockReset(); });
  it('writes an entry with defaults', async () => {
    await logScopeAudit({ quote: { id: 'q1' }, action: 'edit', actor: { email: 'a@example.test', name: 'A' } });
    expect(audit.create).toHaveBeenCalledWith({ quote_id: 'q1', quote_number: '', trade: '', action: 'edit', description: '', actor_email: 'a@example.test', actor_name: 'A' });
  });
  it('skips without quote or action, and swallows failures', async () => {
    await logScopeAudit({ quote: { id: 'q1' } });
    await logScopeAudit({ action: 'edit' });
    expect(audit.create).not.toHaveBeenCalled();
    audit.create.mockImplementation(async () => { throw new Error('down'); });
    await expect(logScopeAudit({ quote: { id: 'q1' }, action: 'x' })).resolves.toBeUndefined();
  });
});

describe('regionUtils', () => {
  it('sub-regions map to their parent pricing region', () => {
    expect(getPricingRegion(' Victoria ')).toBe('british columbia');
    expect(getPricingRegion('Red Deer')).toBe('alberta');
    expect(getPricingRegion('GTA')).toBe('ontario');
    expect(getPricingRegion('Montreal')).toBe('quebec');
    expect(getPricingRegion('Ontario')).toBe('ontario');
    expect(getPricingRegion('')).toBe('');
    expect(Object.keys(REGION_TO_PRICING_REGION)).toHaveLength(10);
  });
  it('getDisplayRegion title-cases the parent', () => {
    expect(getDisplayRegion('vancouver - mainland')).toBe('British Columbia');
    expect(getDisplayRegion('Edmonton')).toBe('Alberta');
    expect(getDisplayRegion(null)).toBe('');
  });
  it('regionMatches: all / exact / parent / blanks', () => {
    expect(regionMatches('All', 'Victoria')).toBe(true);
    expect(regionMatches('Victoria', 'victoria')).toBe(true);
    expect(regionMatches('British Columbia', 'Kelowna')).toBe(true);
    expect(regionMatches('Ontario', 'Kelowna')).toBe(false);
    expect(regionMatches('', 'Ontario')).toBe(true);
    expect(regionMatches('Ontario', '')).toBe(true);
    expect(regionMatches('Kelowna', 'British Columbia')).toBe(false);
  });
  it('Quebec quotes fall back to the Ontario catalog; others do not', () => {
    expect(regionMatchesWithFallback('Ontario', 'Montréal')).toBe(true);
    expect(regionMatchesWithFallback('Ontario', 'QC')).toBe(true);
    expect(regionMatchesWithFallback('Ontario', 'Alberta')).toBe(false);
    expect(regionMatchesWithFallback('Quebec', 'Quebec City')).toBe(true);
    expect(regionMatchesWithFallback('Alberta', null)).toBe(true);
  });
});

describe('tradeColors', () => {
  it('known trades have a style, unknown -> null', () => {
    expect(getTradeStyle('Plumbing')).toEqual({ dot: 'bg-violet-500', chip: 'bg-violet-50 text-violet-700' });
    expect(getTradeStyle('Roofing')).toBeNull();
    expect(Object.keys(TRADE_STYLES)).toContain('Multiple');
  });
});
