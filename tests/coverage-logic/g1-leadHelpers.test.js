/**
 * Modules covered: base44/shared/leadAssignmentWatchers.ts,
 * consultantBillingWindow.ts, commissionLock.ts, districtRecipients.ts,
 * taskAssigneeEmail.ts, ccHelpers.ts, getNotificationCCEmails.ts, sendSms.ts,
 * nominatim.ts.
 * Findings: consultant pay-week rule (owner rule, characterised), D6 family
 * (time zones), NEW-G1-7 (expandQuery turns "St" in "St. Catharines" into
 * "street").
 *
 * Plain English: small helpers around lead notifications and billing.
 * Watchers: a second person is copied on a rep's lead only for the configured
 * city / lead type. Billing window: consultants may invoice commission any
 * day of the off week and only on the Monday of a pay week, judged in Toronto
 * time. Commission is locked once any payout is recorded. Scheduling staff are
 * only notified about their own districts. CC lists never repeat a "to"
 * address. SMS goes through Twilio with numbers normalised to +1. Address
 * search expands abbreviations; it also expands the "St" of a city name.
 *
 * Synthetic data only (the watcher and purchasing addresses are the ones
 * hard-coded in the modules under test).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import { getLeadAssignmentWatchers } from '../../base44/shared/leadAssignmentWatchers.ts';
import { getBillingWindowStatus } from '../../base44/shared/consultantBillingWindow.ts';
import { isCommissionLocked, COMMISSION_PAID_FIELDS } from '../../base44/shared/commissionLock.ts';
import { userDistricts, schedulingUserCoversDistrict, filterRecipientsByQuoteDistrict } from '../../base44/shared/districtRecipients.ts';
import { formatDateShort, dateStr, resolveAssigneeEmails } from '../../base44/shared/taskAssigneeEmail.ts';
import { buildSenderCc, getPurchasingRoleCCEmails } from '../../base44/shared/ccHelpers.ts';
import { getNotificationCCEmails } from '../../base44/shared/getNotificationCCEmails.ts';
import { sendSms, buildQuoteSmsBody, buildContractSmsBody, buildMaterialListSmsBody } from '../../base44/shared/sendSms.ts';
import { expandQuery, parseAddress, searchNominatim, normalizePostal, NOMINATIM_URL, PROVINCES } from '../../base44/shared/nominatim.ts';

afterEach(() => { deactivate(); vi.useRealTimers(); });

function env(opts = {}) {
  const e = createFakeBase44(opts);
  activate(e);
  return e;
}
const throwingClient = (entity) => ({ asServiceRole: { entities: { [entity]: {
  filter: async () => { throw new Error('boom'); }, list: async () => { throw new Error('boom'); },
} } } });

describe('getLeadAssignmentWatchers', () => {
  const RICK = 'rick.wilson@tricoastrenos.com';
  const BENNY = 'benny@tricoastrenos.com';
  const WATCHER = 'tamara@tricoastrenos.com';
  it('city rule: only Edmonton leads, Calgary mentions win, unknown location adds nobody', () => {
    expect(getLeadAssignmentWatchers(' Rick.Wilson@TriCoastRenos.com ', { city: 'Edmonton' })).toEqual([WATCHER]);
    expect(getLeadAssignmentWatchers(RICK, 'Store 7001 - Edmonton South')).toEqual([WATCHER]);
    expect(getLeadAssignmentWatchers(RICK, { address: '1 Test St, Edmonton, AB' })).toEqual([WATCHER]);
    expect(getLeadAssignmentWatchers(RICK, { city: 'Calgary' })).toEqual([]);
    expect(getLeadAssignmentWatchers(RICK, { city: 'Edmonton', store_name: 'Calgary North' })).toEqual([]);
    expect(getLeadAssignmentWatchers(RICK, { city: 'Edmontonville' })).toEqual([]);
    expect(getLeadAssignmentWatchers(RICK, null)).toEqual([]);
    expect(getLeadAssignmentWatchers(RICK, {})).toEqual([]);
  });
  it('lead-type rule: only Tile / Tiles leads', () => {
    expect(getLeadAssignmentWatchers(BENNY, { renovation_type: 'Tile Install' })).toEqual([WATCHER]);
    expect(getLeadAssignmentWatchers(BENNY, { lead_type: 'Tiles' })).toEqual([WATCHER]);
    expect(getLeadAssignmentWatchers(BENNY, { renovation_type: 'Full Kitchen Renovation' })).toEqual([]);
    expect(getLeadAssignmentWatchers(BENNY, { renovation_type: 'Tiled shower' })).toEqual([]);
    expect(getLeadAssignmentWatchers(BENNY, 'Tile Install')).toEqual([]); // a bare string carries no type
  });
  it('other reps and empty emails get no watchers', () => {
    expect(getLeadAssignmentWatchers('rep@example.test', { city: 'Edmonton', renovation_type: 'Tile' })).toEqual([]);
    expect(getLeadAssignmentWatchers('', { city: 'Edmonton' })).toEqual([]);
    expect(getLeadAssignmentWatchers('   ', { city: 'Edmonton' })).toEqual([]);
    expect(getLeadAssignmentWatchers(null)).toEqual([]);
  });
  it('a watcher is never the rep themself', () => {
    expect(getLeadAssignmentWatchers(WATCHER, { city: 'Edmonton', renovation_type: 'Tile' })).toEqual([]);
  });
});

describe('getBillingWindowStatus (consultant commission invoicing)', () => {
  const at = (iso) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(iso)); };
  const settingsClient = (value) => env({ data: value === undefined ? {} : { AppSettings: [{ key: 'consultant_billing_anchor_monday', value }] } }).client;

  describe('CURRENT BEHAVIOUR — pending owner decision: pay weeks are every other week from 7 Sep 2026', () => {
    it('Mon 23 Nov 2026 is an off week: billing open', async () => {
      at('2026-11-23T15:00:00Z');
      expect(await getBillingWindowStatus(settingsClient())).toEqual({
        allowed: true, reason: '', next_allowed_date: null, is_pay_week: false, is_monday: true,
        weekday: 'Mon', anchor: '2026-09-07', current_monday: '2026-11-23',
      });
    });
    it('Mon 30 Nov is a pay week Monday: open; Tue 1 Dec is closed until Mon 7 Dec', async () => {
      at('2026-11-30T15:00:00Z');
      expect(await getBillingWindowStatus(settingsClient())).toMatchObject({ allowed: true, is_pay_week: true, is_monday: true });
      at('2026-12-01T15:00:00Z');
      expect(await getBillingWindowStatus(settingsClient())).toEqual({
        allowed: false,
        reason: 'Commission billing is closed for this pay week (the Monday deadline has passed). Billing reopens Monday, 2026-12-07.',
        next_allowed_date: '2026-12-07', is_pay_week: true, is_monday: false, weekday: 'Tue',
        anchor: '2026-09-07', current_monday: '2026-11-30',
      });
    });
  });
  it('uses Toronto time: Sun 6 Dec 23:30 EST (Mon 04:30Z) is still the closed pay week', async () => {
    at('2026-12-07T04:30:00Z');
    expect(await getBillingWindowStatus(settingsClient())).toMatchObject({ allowed: false, weekday: 'Sun', current_monday: '2026-11-30' });
    at('2026-11-30T03:00:00Z'); // Sun 29 Nov 22:00 EST — still the open off week
    expect(await getBillingWindowStatus(settingsClient())).toMatchObject({ allowed: true, is_pay_week: false, current_monday: '2026-11-23' });
    at('2026-11-30T05:30:00Z'); // Mon 30 Nov 00:30 EST
    expect(await getBillingWindowStatus(settingsClient())).toMatchObject({ allowed: true, is_monday: true, is_pay_week: true });
  });
  it('the AppSettings anchor flips the parity (value sliced to a date)', async () => {
    at('2026-11-24T15:00:00Z');
    expect(await getBillingWindowStatus(settingsClient('2026-11-23T00:00:00'))).toMatchObject({
      allowed: false, anchor: '2026-11-23', next_allowed_date: '2026-11-30',
    });
  });
  it('a settings read failure falls back to the default anchor', async () => {
    at('2026-12-01T15:00:00Z');
    expect(await getBillingWindowStatus(throwingClient('AppSettings'))).toMatchObject({ anchor: '2026-09-07', allowed: false });
  });
});

describe('isCommissionLocked', () => {
  it('locks once any payout field is positive', () => {
    expect(COMMISSION_PAID_FIELDS).toEqual(['commission_paid_1', 'commission_paid_2', 'commission_paid_3']);
    expect(isCommissionLocked({ commission_paid_3: 0.01 })).toBe(true);
    expect(isCommissionLocked({ commission_paid_1: '250.00' })).toBe(true);
    expect(isCommissionLocked({ commission_paid_1: 0, commission_paid_2: null, commission_paid_3: '' })).toBe(false);
    expect(isCommissionLocked({ commission_paid_1: -100 })).toBe(false);
    expect(isCommissionLocked(null)).toBe(false);
  });
});

describe('districtRecipients', () => {
  const sched = { role: 'scheduling', assigned_districts: [' North ', 'East', ''] };
  it('normalises assigned districts (top-level or under data)', () => {
    expect(userDistricts(sched)).toEqual(['north', 'east']);
    expect(userDistricts({ data: { assigned_districts: ['West'] } })).toEqual(['west']);
    expect(userDistricts({ assigned_districts: 'North' })).toEqual([]);
    expect(userDistricts(null)).toEqual([]);
  });
  it('a scheduler covers only their districts; blank district covers nobody', () => {
    expect(schedulingUserCoversDistrict(sched, 'NORTH')).toBe(true);
    expect(schedulingUserCoversDistrict(sched, 'South')).toBe(false);
    expect(schedulingUserCoversDistrict(sched, '')).toBe(false);
  });
  it('filters only scheduling users for the quote district', () => {
    const admin = { role: 'admin' };
    const other = { role: 'scheduling', assigned_districts: ['South'] };
    expect(filterRecipientsByQuoteDistrict([admin, sched, other], { district: 'north' })).toEqual([admin, sched]);
    expect(filterRecipientsByQuoteDistrict([admin, sched], null)).toEqual([admin]);
    expect(filterRecipientsByQuoteDistrict(null, {})).toEqual([]);
  });
});

describe('taskAssigneeEmail', () => {
  it('formatDateShort prints the stored calendar date', () => {
    expect(formatDateShort('2026-11-24')).toBe('Nov 24, 2026');
    expect(formatDateShort('2026-01-01T23:30:00Z')).toBe('Jan 1, 2026'); // date part only, no shift
    expect(formatDateShort('')).toBe('—');
    expect(formatDateShort(null)).toBe('—');
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: bad dates', () => {
    it('an unparseable date prints "Invalid Date" (no fallback to the raw text)', () => {
      expect(formatDateShort('soon')).toBe('Invalid Date');
    });
  });
  it('dateStr gives local YYYY-MM-DD with an offset in days', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 31, 10, 0, 0)); // 31 Dec 2026 local
    expect(dateStr()).toBe('2026-12-31');
    expect(dateStr(1)).toBe('2027-01-01');
    expect(dateStr(-31)).toBe('2026-11-30');
  });
  it('resolveAssigneeEmails: subcontractor contacts (valid emails only) + matching users, de-duplicated', async () => {
    const e = env({
      users: [
        { email: 'pat@example.test', full_name: 'Test Tile Co', role: 'subcontractor' },
        { email: 'lee@example.test', full_name: 'Lee', role: 'user' },
      ],
      data: { Subcontractor: [{ name: 'Test Tile Co', contacts: [{ email: 'office@example.test' }, { email: 'not-an-email' }, { email: 'pat@example.test' }, null] }] },
    });
    const r = await resolveAssigneeEmails(e.client.asServiceRole, 'Test Tile Co');
    expect(r.subcontractor.name).toBe('Test Tile Co');
    expect(r.emails).toEqual(['office@example.test', 'pat@example.test']);
    expect((await resolveAssigneeEmails(e.client.asServiceRole, ' LEE@example.test ')).emails).toEqual(['lee@example.test']);
    expect((await resolveAssigneeEmails(e.client.asServiceRole, 'lee')).emails).toEqual(['lee@example.test']);
    expect(await resolveAssigneeEmails(e.client.asServiceRole, '')).toEqual({ subcontractor: null, emails: [] });
  });
  it('lookup failures are swallowed', async () => {
    const svc = { entities: { Subcontractor: { filter: async () => { throw new Error('x'); } }, User: { list: async () => { throw new Error('x'); } } } };
    expect(await resolveAssigneeEmails(svc, 'Anyone')).toEqual({ subcontractor: null, emails: [] });
  });
});

describe('buildSenderCc / getPurchasingRoleCCEmails', () => {
  it('adds the sender once, never duplicating "to" or existing CCs (case-insensitive)', () => {
    expect(buildSenderCc('me@example.test', 'cust@example.test')).toEqual(['me@example.test']);
    expect(buildSenderCc('Me@Example.test', ['cust@example.test'], ['ME@example.test'])).toEqual(['ME@example.test']);
    expect(buildSenderCc('me@example.test', ['ME@EXAMPLE.TEST'])).toBeUndefined();
    expect(buildSenderCc('me@example.test', ['ME@EXAMPLE.TEST'], 'x@example.test')).toEqual(['x@example.test']);
    expect(buildSenderCc('', 'a@example.test', [' b@example.test ', 'B@example.test', 'A@example.test', ''])).toEqual(['b@example.test']);
    expect(buildSenderCc(null, undefined, undefined)).toBeUndefined();
    expect(buildSenderCc('me@example.test', undefined, 'x@example.test')).toEqual(['x@example.test', 'me@example.test']);
  });
  it('purchasing CCs: po_orderer users lower-cased, the excluded address removed, the always-include added', async () => {
    const e = env({ users: [
      { email: 'PO@Example.test', role: 'po_orderer' },
      { email: 'jave44russell@gmail.com', role: 'po_orderer' },
      { email: 'rep@example.test', role: 'user' },
      { role: 'po_orderer' },
    ] });
    expect((await getPurchasingRoleCCEmails(e.client)).sort()).toEqual(['kristina@tricoastrenos.com', 'po@example.test']);
    expect(await getPurchasingRoleCCEmails(throwingClient('User'))).toEqual(['kristina@tricoastrenos.com']);
  });
});

describe('getNotificationCCEmails', () => {
  it('reads the JSON list from AppSettings; missing or bad JSON gives []', async () => {
    let e = env({ data: { AppSettings: [{ key: 'notification_cc_emails', value: '["ops@example.test","pm@example.test"]' }] } });
    expect(await getNotificationCCEmails(e.client)).toEqual(['ops@example.test', 'pm@example.test']);
    deactivate();
    e = env({});
    expect(await getNotificationCCEmails(e.client)).toEqual([]);
    deactivate();
    e = env({ data: { AppSettings: [{ key: 'notification_cc_emails', value: 'ops@example.test' }] } });
    expect(await getNotificationCCEmails(e.client)).toEqual([]);
  });
});

describe('sendSms', () => {
  const creds = { TWILIO_ACCOUNT_SID: ' AC123 ', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_NUMBER: '+15550000000' };
  it('refuses without all three Twilio secrets', async () => {
    env({ secrets: { TWILIO_ACCOUNT_SID: 'AC123', TWILIO_AUTH_TOKEN: 'tok' } });
    await expect(sendSms({ to: '4165550101', body: 'hi' })).rejects.toThrow(/Twilio credentials not configured/);
  });
  it('refuses an empty recipient', async () => {
    env({ secrets: creds });
    await expect(sendSms({ to: ' - ', body: 'hi' })).rejects.toThrow('No valid SMS recipient phone provided');
  });
  it('posts a form-encoded message with basic auth and a normalised +1 number', async () => {
    const e = env({ secrets: creds, fetch: [{ match: /api\.twilio\.com/, respond: () => ({ status: 201, json: { sid: 'SM1' } }) }] });
    expect(await sendSms({ to: '(416) 555-0101', body: 'Your quote & link' })).toBe(true);
    const [req] = e.fetchCalls(/twilio/);
    expect(req.url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json');
    expect(req.method).toBe('POST');
    expect(req.headers.authorization).toBe('Basic ' + Buffer.from('AC123:tok').toString('base64'));
    expect(Object.fromEntries(new URLSearchParams(req.body))).toEqual({ To: '+14165550101', From: '+15550000000', Body: 'Your quote & link' });
  });
  it('11-digit and international numbers; Twilio errors are thrown with the body', async () => {
    const e = env({ secrets: creds, fetch: [{ match: /twilio/, respond: () => ({ status: 400, body: 'invalid To' }) }] });
    await expect(sendSms({ to: '1 416 555 0101', body: 'x' })).rejects.toThrow('Twilio SMS error: invalid To');
    await expect(sendSms({ to: '+44 20 7946 0958', body: 'x' })).rejects.toThrow();
    await expect(sendSms({ to: '5550101', body: 'x' })).rejects.toThrow();
    const tos = e.fetchCalls(/twilio/).map((c) => new URLSearchParams(c.body).get('To'));
    expect(tos).toEqual(['+14165550101', '+442079460958', '+5550101']);
  });
  it('message bodies', () => {
    expect(buildQuoteSmsBody({ customerName: 'Pat', quoteNumber: 'Q-100', link: 'https://x.test/q' }))
      .toBe('Hi Pat, your quote Q-100 from Tri Coast Renovations is ready to view: https://x.test/q');
    expect(buildQuoteSmsBody({ link: 'L' })).toBe('Hi there, your quote from Tri Coast Renovations is ready to view: L');
    expect(buildContractSmsBody({ customerName: 'Pat', quoteNumber: 'Q-100', link: 'L' }))
      .toBe('Hi Pat, your contract Q-100 from Tri Coast Renovations is ready to sign: L');
    expect(buildContractSmsBody({ link: 'L' })).toBe('Hi there, your contract from Tri Coast Renovations is ready to sign: L');
    expect(buildMaterialListSmsBody({ customerName: 'Pat', quoteNumber: 'Q-100', link: 'L' }))
      .toBe('Hi Pat, your finish material list for quote Q-100 from Tri Coast Renovations is ready to view: L');
    expect(buildMaterialListSmsBody({})).toBe('Hi there, your finish material list from Tri Coast Renovations has been emailed to you.');
  });
});

describe('nominatim helpers', () => {
  it('expandQuery expands street abbreviations and keeps commas tight', () => {
    expect(expandQuery('12 Main St. W, Toronto')).toBe('12 Main street west, Toronto');
    expect(expandQuery('5 Oak Cres,Unit 2')).toBe('5 Oak crescent, Unit 2');
    expect(expandQuery('  9  Hwy  7  ')).toBe('9 highway 7');
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: abbreviations inside place names (NEW-G1-7)', () => {
    it('"St. Catharines" becomes "street Catharines" and "E" in a unit becomes "east"', () => {
      expect(expandQuery('1 Test Rd, St. Catharines')).toBe('1 Test road, street Catharines');
      expect(expandQuery('Unit E, 1 Test Rd')).toBe('Unit east, 1 Test road');
    });
  });
  it('parseAddress builds "street, city, PROV postcode"', () => {
    expect(parseAddress({ address: { house_number: '1', road: 'Test Street', city: 'Testville', state: 'Ontario', postcode: 'A1A 1A1' } }))
      .toEqual({ label: '1 Test Street, Testville, ON A1A 1A1', city: 'Testville', postcode: 'A1A 1A1', province: 'ON' });
    expect(parseAddress({ name: 'Test Plaza', address: { town: 'Smallton', state: 'Québec' } }))
      .toEqual({ label: 'Test Plaza, Smallton, QC', city: 'Smallton', postcode: '', province: 'QC' });
    expect(parseAddress({ address: { amenity: 'Test Arena', county: 'Test County', state: 'Yukon' } }).label).toBe('Test Arena, Test County, Yukon');
    expect(parseAddress({})).toEqual({ label: '', city: '', postcode: '', province: '' });
    expect(PROVINCES['British Columbia']).toBe('BC');
  });
  it('searchNominatim queries Canada only and returns [] on errors or non-arrays', async () => {
    const e = env({ fetch: [{ match: /nominatim/, respond: () => ({ json: [{ display_name: 'x' }] }) }] });
    expect(await searchNominatim('1 Test St', 3)).toEqual([{ display_name: 'x' }]);
    const [req] = e.fetchCalls(/nominatim/);
    expect(req.url).toBe(`${NOMINATIM_URL}?format=json&limit=3&addressdetails=1&countrycodes=ca&q=1%20Test%20St`);
    expect(req.headers['user-agent']).toMatch(/^TriCoast-OS\/1\.0/);
    e.fetch.on(/nominatim/, () => ({ json: { error: 'x' } }));
    expect(await searchNominatim('q')).toEqual([]);
    e.fetch.on(/nominatim/, () => ({ status: 429 }));
    expect(await searchNominatim('q')).toEqual([]);
  });
  it('normalizePostal formats full Canadian codes and leaves others upper-cased', () => {
    expect(normalizePostal('a1a1a1')).toBe('A1A 1A1');
    expect(normalizePostal(' a1a  1a1 ')).toBe('A1A 1A1');
    expect(normalizePostal('m5h')).toBe('M5H');
    expect(normalizePostal('12345')).toBe('12345');
    expect(normalizePostal('')).toBe('');
  });
});
