// @vitest-environment jsdom
/**
 * Coverage (G6): small src/lib helpers.
 *   publishedBuild, releaseGate, readOnlyModeState, invokeError,
 *   refreshQuoteCaches, userQueryKeys, roleLabels, utils (cn), appVersion,
 *   cacheVersion, backupFormat, qaConfig, applyHdProductToRow, invoiceFile,
 *   reportingScope, emailDraft, realtime/entityKeyMap.
 *
 * Findings: none from the review. reportingScope's region list has no Quebec
 * and splits Alberta into Calgary/Edmonton — pinned as CURRENT BEHAVIOUR
 * pending the owner.
 *
 * Plain English: these are the little rules behind badges, labels, file sizes,
 * who may approve a release, which regions a sales manager may report on, and
 * which caches are refreshed after a job-level change. Each test uses a worked
 * example so a change in the rule shows up as a failing line.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/api/base44Client', () => ({
  base44: { integrations: { Core: { CreateFileSignedUrl: vi.fn() } } },
}));

import { base44 } from '@/api/base44Client';
import { PUBLISHED_HOSTS, isPublishedHost } from '@/lib/publishedBuild';
import {
  RELEASE_STATUS_STYLE, isItManagerClient, canApproveRelease, canManageRelease,
  formatDateTime, shortSha, errorMessage,
} from '@/lib/releaseGate';
import { setReadOnlyState, isReadOnly } from '@/lib/readOnlyModeState';
import { invokeErrorMessage } from '@/lib/invokeError';
import { refreshQuoteCaches } from '@/lib/refreshQuoteCaches';
import { USER_LIST_QUERY_KEYS, invalidateAllUserLists } from '@/lib/userQueryKeys';
import { ROLE_LABELS } from '@/lib/roleLabels';
import { cn, isIframe } from '@/lib/utils';
import { APP_VERSION } from '@/lib/appVersion';
import { CACHE_VERSION } from '@/lib/cacheVersion';
import { backupStatusMeta, formatBytes, formatDuration as backupDuration } from '@/lib/backupFormat';
import {
  DEFAULT_MODULES, OPEN_BUG_STATUSES, BUG_STATUSES, PRIORITY_STYLE, SEVERITY_STYLE,
  moduleFromPath, pageLabelFromPath, percent, formatDuration as qaDuration, readinessVerdict,
} from '@/lib/qaConfig';
import { withHdProduct } from '@/lib/applyHdProductToRow';
import { openInvoiceFile } from '@/lib/invoiceFile';
import {
  REPORTING_REGION_OPTIONS, resolveReportingAccess, regionQuery, regionScopeList,
} from '@/lib/reportingScope';
import { saveEmailDraft, readEmailDraft, clearEmailDraft } from '@/lib/emailDraft';
import { ENTITY_KEY_MAP, SUBSCRIBED_ENTITIES, getKeysForEntity } from '@/lib/realtime/entityKeyMap';

describe('publishedBuild.isPublishedHost', () => {
  it('accepts the three published hosts, case-insensitively', () => {
    expect(PUBLISHED_HOSTS).toEqual(['tricoast-os.base44.app', 'tricoast-os.com', 'www.tricoast-os.com']);
    expect(isPublishedHost('TriCoast-OS.com')).toBe(true);
    expect(isPublishedHost('www.tricoast-os.com')).toBe(true);
  });
  it('rejects the EC2 mirror, localhost, sub-domains and empty values', () => {
    expect(isPublishedHost('mirror.tricoast-os.com')).toBe(false);
    expect(isPublishedHost('localhost:5173')).toBe(false);
    expect(isPublishedHost('evil.tricoast-os.base44.app')).toBe(false);
    expect(isPublishedHost(undefined)).toBe(false);
    expect(isPublishedHost('')).toBe(false);
  });
});

describe('releaseGate client permissions', () => {
  const admin = { role: 'admin', email: 'a@x.test' };
  const dataAdmin = { role: 'data_admin', email: 'd@x.test' };
  const itMgr = { role: 'user', email: '  IT.Lead@X.test ' };
  const rep = { role: 'user', email: 'rep@x.test' };

  it('admins are always IT managers; nobody else when the list is empty', () => {
    expect(isItManagerClient(admin, [])).toBe(true);
    expect(isItManagerClient(rep, [])).toBe(false);
    expect(isItManagerClient(rep, undefined)).toBe(false);
    expect(isItManagerClient(null, ['rep@x.test'])).toBe(false);
  });
  it('matches the IT-manager list after trimming and lower-casing both sides', () => {
    expect(isItManagerClient(itMgr, ['it.lead@x.test'])).toBe(true);
    expect(isItManagerClient(rep, [' REP@X.TEST ', null, ''])).toBe(true);
    expect(isItManagerClient({ role: 'user' }, ['rep@x.test'])).toBe(false);
  });
  it('approve = IT manager; manage = IT manager OR admin OR data_admin', () => {
    expect(canApproveRelease(dataAdmin, ['it.lead@x.test'])).toBe(false);
    expect(canManageRelease(dataAdmin, ['it.lead@x.test'])).toBe(true);
    expect(canManageRelease(itMgr, ['it.lead@x.test'])).toBe(true);
    expect(canManageRelease(rep, ['it.lead@x.test'])).toBe(false);
    expect(canManageRelease(null, [])).toBe(false);
    expect(canApproveRelease(admin, [])).toBe(true);
  });
  it('status styles, short SHA, date formatting and error text', () => {
    expect(RELEASE_STATUS_STYLE.Blocked).toContain('red');
    expect(shortSha({ commit_short: 'abc1234', commit_sha: 'ffffffffff' })).toBe('abc1234');
    expect(shortSha({ commit_sha: '0123456789abcdef' })).toBe('0123456');
    expect(shortSha({})).toBe('');
    expect(shortSha(null)).toBe('');
    expect(formatDateTime(null)).toBe('');
    expect(formatDateTime('not a date')).toBe('');
    expect(formatDateTime('2026-11-21T15:00:00Z')).toBe(new Date('2026-11-21T15:00:00Z').toLocaleString());
    expect(errorMessage({ response: { data: { error: 'Gate blocked' } } }, 'fallback')).toBe('Gate blocked');
    expect(errorMessage({ response: { data: {} } }, 'fallback')).toBe('fallback');
    expect(errorMessage(null, 'fallback')).toBe('fallback');
  });
});

describe('readOnlyModeState', () => {
  it('coerces any value to a boolean flag', () => {
    setReadOnlyState('yes');
    expect(isReadOnly()).toBe(true);
    setReadOnlyState(0);
    expect(isReadOnly()).toBe(false);
  });
});

describe('invokeErrorMessage', () => {
  it('prefers data.error, then message, then detail, then nested error.message, then err.message', () => {
    expect(invokeErrorMessage({ response: { data: { error: '  Quote not found ', message: 'm' } } })).toBe('Quote not found');
    expect(invokeErrorMessage({ response: { data: { message: 'No valid recipient' } } })).toBe('No valid recipient');
    expect(invokeErrorMessage({ response: { data: { detail: 'Unauthorized' } } })).toBe('Unauthorized');
    expect(invokeErrorMessage({ response: { data: { error: { message: 'Resend rejected' } } } })).toBe('Resend rejected');
    expect(invokeErrorMessage(new Error('Network Error'))).toBe('Network Error');
  });
  it('skips blank strings and falls back', () => {
    expect(invokeErrorMessage({ message: '   ', response: { data: { error: '' } } })).toBe('unknown error');
    expect(invokeErrorMessage(undefined, 'Send failed')).toBe('Send failed');
  });
});

describe('refreshQuoteCaches', () => {
  it('invalidates every key containing quote/job/sold plus scope-panel-data, nothing else', () => {
    const calls = [];
    refreshQuoteCaches({ invalidateQueries: (o) => calls.push(o) });
    expect(calls).toHaveLength(1);
    const p = calls[0].predicate;
    const keyOf = (k) => ({ queryKey: k });
    expect(p(keyOf(['scheduling-quotes']))).toBe(true);
    expect(p(keyOf(['pm-job-list']))).toBe(true);
    expect(p(keyOf(['kpi-rep-sold-quotes']))).toBe(true);
    expect(p(keyOf(['scope-panel-data', 'q1']))).toBe(true);
    expect(p(keyOf(['leads']))).toBe(false);
    expect(p(keyOf([42]))).toBe(false);
    expect(p({})).toBe(false);
  });
  // NEW-G6-1: the match is case-sensitive, so camelCase quote/job keys are missed.
  // TradeScheduleDialog / ScheduleAllTradesDialog call refreshQuoteCaches after a
  // trade date change, but the subcontractor job list (['contractorAllQuotes', …],
  // src/lib/useSubcontractorWork.js:67) and Approvals (['allQuotes']) keep the old
  // dates until their staleTime expires.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G6-1: camelCase quote keys (contractorAllQuotes, allQuotes, allSoldQuotes) are refreshed too', () => {
    const calls = [];
    refreshQuoteCaches({ invalidateQueries: (o) => calls.push(o) });
    const p = calls[0].predicate;
    expect(p({ queryKey: ['contractorAllQuotes', 'Acme Tile'] })).toBe(true);
    expect(p({ queryKey: ['allQuotes'] })).toBe(true);
    expect(p({ queryKey: ['allSoldQuotes'] })).toBe(true);
  });
  it('does nothing without a query client', () => {
    expect(() => refreshQuoteCaches(null)).not.toThrow();
  });
});

describe('userQueryKeys.invalidateAllUserLists', () => {
  it('invalidates all 10 user-directory keys in order', () => {
    const seen = [];
    invalidateAllUserLists({ invalidateQueries: ({ queryKey }) => seen.push(queryKey[0]) });
    expect(seen).toEqual(USER_LIST_QUERY_KEYS.map((k) => k[0]));
    expect(seen).toHaveLength(10);
    expect(seen[0]).toBe('all-users-server');
  });
});

describe('roleLabels', () => {
  it('maps "user" to Consultant and covers every role in the brief', () => {
    expect(ROLE_LABELS.user).toBe('Consultant');
    for (const r of ['admin', 'sales_manager', 'data_admin', 'finance', 'contract_admin', 'scheduling',
      'project_manager', 'senior_project_manager', 'po_orderer', 'subcontractor', 'contractor', 'user']) {
      expect(ROLE_LABELS[r], r).toBeTruthy();
    }
    // operations_manager has a label but is not in the User.role list of the brief; hr/purchasing have none.
    expect(ROLE_LABELS.operations_manager).toBe('Operations Manager');
    expect(ROLE_LABELS.hr).toBeUndefined();
  });
});

describe('utils.cn / isIframe / version markers', () => {
  it('merges tailwind classes, later wins, falsy dropped', () => {
    expect(cn('p-2', false && 'hidden', 'p-4', ['text-sm', { 'font-bold': true, italic: false }])).toBe('p-4 text-sm font-bold');
  });
  it('isIframe is false in a top-level window', () => {
    expect(isIframe).toBe(false);
  });
  it('version markers are non-empty strings', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(CACHE_VERSION).toMatch(/^\d+$/);
  });
});

describe('backupFormat', () => {
  it('status meta: known, unknown and missing', () => {
    expect(backupStatusMeta('exported').label).toBe('Ready to verify');
    expect(backupStatusMeta('weird')).toEqual({ label: 'weird', className: 'bg-muted text-muted-foreground' });
    expect(backupStatusMeta(undefined).label).toBe('Unknown');
  });
  it('bytes: B / KB / MB / GB boundaries', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes('abc')).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(3.5 * 1024 ** 3)).toBe('3.50 GB');
  });
  it('duration: seconds then minutes + seconds, rounded', () => {
    expect(backupDuration(0)).toBe('0s');
    expect(backupDuration(59_400)).toBe('59s');
    expect(backupDuration(59_600)).toBe('1m 0s');
    expect(backupDuration(125_000)).toBe('2m 5s');
    expect(backupDuration(null)).toBe('0s');
  });
});

describe('qaConfig', () => {
  it('maps routes to QA modules; first match wins', () => {
    expect(moduleFromPath('/quote/abc')).toBe('Quote Builder');
    expect(moduleFromPath('/quote-preview/abc')).toBe('Quote Builder');
    expect(moduleFromPath('/quotes')).toBe('Quotes');
    expect(moduleFromPath('/lead-performance')).toBe('Lead Automation');
    expect(moduleFromPath('/scheduling-templates')).toBe('Scheduling');
    expect(moduleFromPath('/tax-rates')).toBe('Settings');
    expect(moduleFromPath('/hr/employees')).toBe('HR Portal');
    expect(moduleFromPath('/payment-summary')).toBe('Finance');
    expect(moduleFromPath('/sales')).toBe('Dashboard');
    expect(moduleFromPath('/nowhere')).toBe('Other');
    expect(moduleFromPath('')).toBe('Other');
    expect(DEFAULT_MODULES).toContain('AI Calling');
  });
  it('page label from the last path segment, title-cased', () => {
    expect(pageLabelFromPath('/')).toBe('Dashboard');
    expect(pageLabelFromPath(null)).toBe('Dashboard');
    expect(pageLabelFromPath('/finance/overdue-payments/')).toBe('Overdue Payments');
    expect(pageLabelFromPath('///')).toBe('Dashboard');
  });
  it('percent rounds to one decimal; zero total is 0', () => {
    expect(percent(1, 3)).toBe(33.3);
    expect(percent(2, 3)).toBe(66.7);
    expect(percent(5, 0)).toBe(0);
  });
  it('duration: ms, seconds with 1 decimal, minutes', () => {
    expect(qaDuration(0)).toBe('0s');
    expect(qaDuration(250.4)).toBe('250ms');
    expect(qaDuration(1500)).toBe('1.5s');
    expect(qaDuration(61_000)).toBe('1m 1s');
    expect(qaDuration(119_600)).toBe('1m 60s'); // rounding quirk: 59.6s rounds up to "60s" instead of "2m 0s"
  });
  it('open bug statuses are BUG_STATUSES minus Resolved/Closed', () => {
    expect(BUG_STATUSES.filter((s) => !OPEN_BUG_STATUSES.includes(s))).toEqual(['Resolved', 'Closed']);
    expect(PRIORITY_STYLE).toBe(SEVERITY_STYLE);
  });
  it('readiness verdict precedence: critical > failing > blocked > high/pass<90 > ready >=95 > watch', () => {
    const base = { passRate: 100, openCritical: 0, openHigh: 0, blocked: 0, failed: 0 };
    expect(readinessVerdict({ ...base, openCritical: 2, failed: 3 })).toMatchObject({ label: 'Not ready', reason: '2 critical bug(s) open' });
    expect(readinessVerdict({ ...base, failed: 3, blocked: 1 })).toMatchObject({ label: 'At risk', reason: '3 test(s) failing' });
    expect(readinessVerdict({ ...base, blocked: 1 })).toMatchObject({ label: 'At risk', reason: '1 test(s) blocked' });
    expect(readinessVerdict({ ...base, openHigh: 1 })).toMatchObject({ label: 'Watch', reason: '1 high bug(s) open' });
    expect(readinessVerdict({ ...base, passRate: 89.9 })).toMatchObject({ label: 'Watch', reason: 'Pass rate 89.9%' });
    expect(readinessVerdict({ ...base, passRate: 95 })).toMatchObject({ label: 'Ready' });
    expect(readinessVerdict({ ...base, passRate: 92 })).toMatchObject({ label: 'Watch', reason: 'Pass rate 92%' });
  });
});

describe('applyHdProductToRow.withHdProduct', () => {
  const row = { id: 'r1', material: 'Old', sku: 'OLD', unit_price: 10, quantity: 3 };
  it('copies name, SKU and a positive numeric price; keeps everything else', () => {
    expect(withHdProduct(row, { name: 'Tile 12x24', sku: '1000123', unit_price: 4.98 }))
      .toEqual({ id: 'r1', material: 'Tile 12x24', sku: '1000123', unit_price: 4.98, quantity: 3 });
  });
  it('keeps the old price for zero, negative or string prices and the old name/SKU when missing', () => {
    expect(withHdProduct(row, { unit_price: 0 })).toEqual(row);
    expect(withHdProduct(row, { unit_price: -2 }).unit_price).toBe(10);
    expect(withHdProduct(row, { unit_price: '4.98' }).unit_price).toBe(10);
    expect(row.material).toBe('Old'); // input not mutated
  });
});

describe('invoiceFile.openInvoiceFile', () => {
  beforeEach(() => {
    vi.spyOn(window, 'open').mockImplementation(() => null);
    base44.integrations.Core.CreateFileSignedUrl.mockReset();
  });
  it('opens a legacy public URL directly without signing', async () => {
    await openInvoiceFile('HTTPS://files.test/inv.pdf');
    expect(window.open).toHaveBeenCalledWith('HTTPS://files.test/inv.pdf', '_blank', 'noopener');
    expect(base44.integrations.Core.CreateFileSignedUrl).not.toHaveBeenCalled();
  });
  it('signs a private file uri for 5 minutes and opens the signed URL', async () => {
    base44.integrations.Core.CreateFileSignedUrl.mockResolvedValue({ signed_url: 'https://signed.test/x' });
    await openInvoiceFile('private/inv-1.pdf');
    expect(base44.integrations.Core.CreateFileSignedUrl).toHaveBeenCalledWith({ file_uri: 'private/inv-1.pdf', expires_in: 300 });
    expect(window.open).toHaveBeenCalledWith('https://signed.test/x', '_blank', 'noopener');
  });
  it('opens nothing for an empty ref or a missing signed URL', async () => {
    await openInvoiceFile('');
    base44.integrations.Core.CreateFileSignedUrl.mockResolvedValue({});
    await openInvoiceFile('private/x.pdf');
    expect(window.open).not.toHaveBeenCalled();
  });
});

describe('reportingScope', () => {
  it('admin and finance see all regions; no restriction clause', () => {
    const a = resolveReportingAccess({ role: 'admin' });
    expect(a).toMatchObject({ isAdmin: true, restricted: false, hasAccess: true, regionOptions: REPORTING_REGION_OPTIONS });
    expect(regionQuery(a, 'all')).toBeNull();
    expect(regionQuery(a, 'Ontario')).toBe('Ontario');
    expect(regionScopeList(a, '')).toEqual([]);
    expect(regionScopeList(a, 'Calgary')).toEqual(['Calgary']);
    expect(resolveReportingAccess({ role: 'finance' }).hasAccess).toBe(true);
  });
  it('sales manager is limited to managed regions; a region outside them falls back to the whole managed set', () => {
    const sm = resolveReportingAccess({ role: 'sales_manager', managed_regions: ['Ontario', '', null, 'Calgary'] });
    expect(sm).toMatchObject({ restricted: true, hasAccess: true, managedRegions: ['Ontario', 'Calgary'], regionOptions: ['Ontario', 'Calgary'] });
    expect(regionQuery(sm, 'Ontario')).toBe('Ontario');
    expect(regionQuery(sm, 'British Columbia')).toEqual({ $in: ['Ontario', 'Calgary'] });
    expect(regionScopeList(sm, 'all')).toEqual(['Ontario', 'Calgary']);
    expect(regionScopeList(sm, 'Calgary')).toEqual(['Calgary']);
  });
  it('sales manager with no managed regions has no access and an impossible region clause', () => {
    const sm = resolveReportingAccess({ role: 'sales_manager', managed_regions: 'Ontario' });
    expect(sm).toMatchObject({ noManagedRegions: true, hasAccess: false, managedRegions: [] });
    expect(regionQuery(sm, 'Ontario')).toEqual({ $in: [''] });
    expect(regionScopeList(sm, 'Ontario')).toEqual([]); // [] here means "no regions", but for admins [] means "all"
  });
  it('other roles (consultant, data_admin) have no Reporting access', () => {
    expect(resolveReportingAccess({ role: 'user' }).hasAccess).toBe(false);
    expect(resolveReportingAccess({ role: 'data_admin' }).hasAccess).toBe(false);
    expect(resolveReportingAccess(null).hasAccess).toBe(false);
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: reporting region list', () => {
    it('offers Ontario, BC, Calgary, Edmonton — no "Alberta" and no "Quebec"', () => {
      expect(REPORTING_REGION_OPTIONS).toEqual(['Ontario', 'British Columbia', 'Calgary', 'Edmonton']);
    });
  });
});

describe('emailDraft (localStorage)', () => {
  beforeEach(() => localStorage.clear());
  it('round-trips a draft with a saved_at stamp under a namespaced key', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-21T12:00:00Z'));
    saveEmailDraft('q-1', { to: 'cust@x.test', body: 'Hi' });
    vi.useRealTimers();
    expect(JSON.parse(localStorage.getItem('tricoast:email-draft:q-1')).saved_at).toBe('2026-11-21T12:00:00.000Z');
    expect(readEmailDraft('q-1')).toMatchObject({ to: 'cust@x.test', body: 'Hi' });
    clearEmailDraft('q-1');
    expect(readEmailDraft('q-1')).toBeNull();
  });
  it('ignores a missing key and tolerates corrupt JSON or blocked storage', () => {
    saveEmailDraft('', { body: 'x' });
    expect(localStorage.length).toBe(0);
    expect(readEmailDraft(null)).toBeNull();
    expect(() => clearEmailDraft(undefined)).not.toThrow();
    localStorage.setItem('tricoast:email-draft:bad', '{not json');
    expect(readEmailDraft('bad')).toBeNull();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    const spy2 = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(() => saveEmailDraft('k', { body: 'x' })).not.toThrow();
    expect(() => clearEmailDraft('k')).not.toThrow();
    spy.mockRestore();
    spy2.mockRestore();
  });
});

describe('realtime/entityKeyMap', () => {
  it('every subscribed entity has a key map entry', () => {
    for (const e of SUBSCRIBED_ENTITIES) expect(getKeysForEntity(e), e).toBeTruthy();
  });
  it('returns null for an unmapped entity; prefixes are arrays', () => {
    expect(getKeysForEntity('NoSuchEntity')).toBeNull();
    expect(getKeysForEntity('AppSettings')).toEqual([['appSettings'], ['readOnlyMode'], ['emergencyKillSwitch'], ['tax-rates']]);
    for (const keys of Object.values(ENTITY_KEY_MAP)) for (const k of keys) expect(Array.isArray(k)).toBe(true);
  });
  it('a QuoteReport (payment schedule) change refreshes the finance and scheduling views', () => {
    const flat = getKeysForEntity('QuoteReport').map((k) => k[0]);
    expect(flat).toEqual(expect.arrayContaining(['quoteReport', 'fin-ops-reports', 'scheduling-quote-reports']));
  });
});

describe('authReturnTo.safeReturnTo (gap: unparseable value)', () => {
  it('an unparseable returnTo falls back to "/"', async () => {
    const { safeReturnTo } = await import('@/lib/authReturnTo');
    window.history.replaceState({}, '', '/login?returnTo=' + encodeURIComponent('http://['));
    expect(safeReturnTo()).toBe('/');
    window.history.replaceState({}, '', '/login?returnTo=' + encodeURIComponent('/quotes?access_token=x&tab=1'));
    expect(safeReturnTo()).toBe('/quotes?tab=1');
    window.history.replaceState({}, '', '/');
  });
});
