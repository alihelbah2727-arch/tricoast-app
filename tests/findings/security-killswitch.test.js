/**
 * Security findings S17 / TC6 — Emergency kill switch.
 *
 * S17: base44/shared/killSwitch.ts "fails open". If the SecuritySettings read
 *      throws (database hiccup, permission error) or the stored JSON is
 *      corrupt, getKillSwitchState swallows the error and reports
 *      { armed: false }. An emergency stop that silently turns itself off when
 *      it cannot read its own state is not an emergency stop: when an admin
 *      has armed it, an error must keep the system halted (fail closed).
 *      base44/shared/readOnlyMode.ts has the identical fail-open catch.
 *      (base44/shared/queuedSender.ts also does `isKillSwitchArmed(...).catch(() => false)`.)
 *
 * TC6: Only a handful of backend functions consult the kill switch. Every
 *      function that sends email / SMS directly (Resend API, resend SDK,
 *      Core.SendEmail integration, sendSms) or places AI phone calls (Vapi)
 *      keeps sending while the switch is armed. The static sweep below lists
 *      them. Functions that only call base44.functions.invoke('sendEmail')
 *      are NOT listed, because sendEmail itself checks the switch.
 *
 * Convention: it.fails = confirmed defect, assertion states the CORRECT
 * behaviour. When fixed, change it.fails to it.
 */
import { describe, it, expect } from 'vitest';
import { getKillSwitchState, isKillSwitchArmed } from '../../base44/shared/killSwitch.ts';
import { getReadOnlyState, isReadOnlyModeActive } from '../../base44/shared/readOnlyMode.ts';
import { listFunctionEntries } from './lib/securitySource.js';

const fakeBase44 = (filterImpl) => ({
  asServiceRole: { entities: { SecuritySettings: { filter: filterImpl } } },
});
const withRecord = (value) => fakeBase44(async () => [{ setting_key: 'x', setting_value: value }]);
const noRecord = () => fakeBase44(async () => []);
const throwing = () => fakeBase44(async () => { throw new Error('synthetic: settings read failed'); });

describe('S17 kill switch state (base44/shared/killSwitch.ts)', () => {
  it('imports cleanly and exports the two helpers', () => {
    expect(typeof isKillSwitchArmed).toBe('function');
    expect(typeof getKillSwitchState).toBe('function');
  });

  it('armed record -> armed', async () => {
    const b = withRecord(JSON.stringify({ armed: true, reason: 'synthetic drill' }));
    expect(await isKillSwitchArmed(b)).toBe(true);
    expect((await getKillSwitchState(b)).reason).toBe('synthetic drill');
  });

  it('disarmed record -> not armed', async () => {
    expect(await isKillSwitchArmed(withRecord(JSON.stringify({ armed: false })))).toBe(false);
  });

  it('no record -> not armed (never configured is a legitimate "off")', async () => {
    expect(await isKillSwitchArmed(noRecord())).toBe(false);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S17: settings read throws -> kill switch must fail CLOSED (armed)', async () => {
    expect(await isKillSwitchArmed(throwing())).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S17: corrupt setting_value JSON -> kill switch must fail CLOSED (armed)', async () => {
    expect(await isKillSwitchArmed(withRecord('{armed: true'))).toBe(true);
  });
});

describe('S17 read-only mode state (base44/shared/readOnlyMode.ts)', () => {
  it('active record -> active', async () => {
    expect(await isReadOnlyModeActive(withRecord(JSON.stringify({ active: true })))).toBe(true);
    expect((await getReadOnlyState(withRecord(JSON.stringify({ active: true, reason: 'r' })))).reason).toBe('r');
  });

  it('no record -> inactive', async () => {
    expect(await isReadOnlyModeActive(noRecord())).toBe(false);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S17: settings read throws -> read-only mode must fail CLOSED (active)', async () => {
    expect(await isReadOnlyModeActive(throwing())).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S17: corrupt setting_value JSON -> read-only mode must fail CLOSED (active)', async () => {
    expect(await isReadOnlyModeActive(withRecord('not json'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// TC6 static sweep: who sends / calls without consulting the kill switch?
// Patterns are matched against comment-stripped source.
const SEND_PATTERNS = [
  ['resend-api', /api\.resend\.com\/emails/],
  ['resend-sdk', /resend\.emails\.send\s*\(/],
  ['core-sendemail', /Core\.SendEmail\s*\(/],
  ['sms', /\bsendSms\s*\(/],
  ['vapi-create-call', /\bcreateVapiCall\s*\(/],
  ['vapi-start-call', /invoke\(\s*['"`]startLeadQualificationCall['"`]/],
  ['vapi-transfer-call', /api\.vapi\.ai\/call\/[^`'"]*\/transfer/],
];
const KILL_SWITCH_REF = /isKillSwitchArmed|killSwitch/;

const entries = listFunctionEntries();
const senders = entries
  .map((e) => ({ name: e.name, channels: SEND_PATTERNS.filter(([, re]) => re.test(e.src)).map(([k]) => k), checks: KILL_SWITCH_REF.test(e.src) }))
  .filter((s) => s.channels.length > 0);
const offenders = senders.filter((s) => !s.checks).map((s) => s.name);

describe('TC6 every outbound sender consults the kill switch (static sweep)', () => {
  it('sweep finds the known chokepoints (sanity: the scan works)', () => {
    const names = senders.map((s) => s.name);
    expect(names).toContain('sendEmail');
    expect(names).toContain('startLeadQualificationCall');
    expect(senders.find((s) => s.name === 'sendEmail').checks).toBe(true);
  });

  it('characterization: current number of senders vs kill-switch-aware senders', () => {
    const summary = { senders: senders.length, checking: senders.length - offenders.length, notChecking: offenders.length };
    // Pinned at time of writing (2026-11-21). If this changes, update the numbers
    // and make sure the change is in the right direction (notChecking going down).
    expect(summary).toEqual({ senders: 94, checking: 3, notChecking: 91 });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG TC6: every sender checks the kill switch', () => {
    expect(offenders, `Functions that send email/SMS or place calls without consulting isKillSwitchArmed:\n${offenders.join('\n')}`).toEqual([]);
  });
});
