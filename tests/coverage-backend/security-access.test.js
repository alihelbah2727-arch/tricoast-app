// Security: user administration, role switching, kill switch and read-only mode.
//
// Functions covered: adminUpdateUser, listAllUsers, switchActiveRole,
//   setEmergencyKillSwitch, setReadOnlyMode (and shared/killSwitch.ts, shared/readOnlyMode.ts).
// Findings: S1, S17, S18, S22 (review); NEW-SEC-1.
//
// Plain English: who may change user records, who may see the staff directory,
// how a user switches their active role, and whether the emergency kill switch
// and read-only mode are stored, audited and honoured. Known holes are written
// as `it.fails('KNOWN BUG ...')` asserting the correct behaviour.
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness, businessWrites, loadFunction } from './_helpers.js';

useHarness();

const KILL = 'emergency_kill_switch';
const RO = 'read_only_mode';

describe('adminUpdateUser', () => {
  const users = [staff.rep({ phone: '', commission_rate: 9 }), staff.subcontractor()];

  it('refuses a sales rep (role user) with 403 and writes nothing', async () => {
    const { env, fn } = await setup('adminUpdateUser', { user: staff.rep2(), users });
    const res = await fn.call({ userId: 'u-rep', data: { commission_rate: 50 } });
    expect(res.status).toBe(403);
    expect(env.writes('User')).toEqual([]);
  });

  it('refuses a subcontractor with 403', async () => {
    const { env, fn } = await setup('adminUpdateUser', { users: [staff.rep()] , user: staff.subcontractor() });
    const res = await fn.call({ userId: 'u-rep', data: { role: 'admin' } });
    expect(res.status).toBe(403);
    expect(env.writes('User')).toEqual([]);
  });

  it('an anonymous caller is refused (500 from the failed auth.me), nothing written', async () => {
    const { env, fn } = await setup('adminUpdateUser', { users });
    const res = await fn.call({ userId: 'u-rep', data: { role: 'admin' } }, { anonymous: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(env.writes('User')).toEqual([]);
  });

  it('400 when userId or data is missing / not an object', async () => {
    const { env, fn } = await setup('adminUpdateUser', { user: staff.admin(), users });
    expect((await fn.call({ data: { phone: '1' } })).status).toBe(400);
    expect((await fn.call({ userId: 'u-rep' })).status).toBe(400);
    expect((await fn.call({ userId: 'u-rep', data: 'role=admin' })).status).toBe(400);
    expect(env.writes('User')).toEqual([]);
  });

  it('a data_admin updates another user through the service role (only the posted fields change)', async () => {
    const { env, fn } = await setup('adminUpdateUser', { user: staff.dataAdmin(), users });
    const res = await fn.call({ userId: 'u-rep', data: { phone: '555-0101' } });
    expect(res.status).toBe(200);
    const rep = env.records('User').find((u) => u.id === 'u-rep');
    expect(rep).toMatchObject({ phone: '555-0101', commission_rate: 9, role: 'user' });
    expect(env.writes('User')).toEqual([expect.objectContaining({ op: 'update', role: 'service', args: ['u-rep', { phone: '555-0101' }] })]);
  });

  it('500 (not 404) when the target user does not exist', async () => {
    const { fn } = await setup('adminUpdateUser', { user: staff.admin(), users });
    const res = await fn.call({ userId: 'nobody', data: { phone: '1' } });
    expect(res.status).toBe(500);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S1/S22: a data_admin cannot grant another account admin via available_roles', async () => {
    const { env, fn } = await setup('adminUpdateUser', { user: staff.dataAdmin(), users });
    const res = await fn.call({ userId: 'u-rep', data: { available_roles: ['admin'] } });
    expect(res.status).toBe(403);
    expect(env.records('User').find((u) => u.id === 'u-rep').available_roles).toBeUndefined();
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S1: a sales_manager cannot rewrite a rep\'s commission rate or role (field whitelist)', async () => {
    const { env, fn } = await setup('adminUpdateUser', { user: staff.salesManager(), users });
    await fn.call({ userId: 'u-rep', data: { role: 'finance', commission_rate: 40 } });
    expect(env.records('User').find((u) => u.id === 'u-rep')).toMatchObject({ role: 'user', commission_rate: 9 });
  });
});

describe('listAllUsers', () => {
  const directory = [
    staff.admin(),
    staff.rep({ phone: '555-0110', commission_rate: 10 }),
    staff.finance(),
  ];

  it('returns every user record to a logged-in rep (full records, not just name/email)', async () => {
    const { fn } = await setup('listAllUsers', { user: staff.rep2(), users: directory });
    const res = await fn.call({});
    expect(res.status).toBe(200);
    expect(res.json.users.map((u) => u.email).sort()).toEqual([
      'admin@example.test', 'finance@example.test', 'rep2@example.test', 'rep@example.test',
    ]);
    // S18: commission rate and phone of other staff are exposed.
    expect(res.json.users.find((u) => u.email === 'rep@example.test')).toMatchObject({ commission_rate: 10, phone: '555-0110' });
  });

  it('an anonymous caller gets no user data', async () => {
    const { fn } = await setup('listAllUsers', { users: directory });
    const res = await fn.call({}, { anonymous: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.json.users).toBeUndefined();
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S18: a subcontractor is refused the staff directory', async () => {
    const { fn } = await setup('listAllUsers', { user: staff.subcontractor(), users: directory });
    const res = await fn.call({});
    expect(res.status).toBe(403);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S18: the directory returns only mention-picker fields (no commission rate, phone, role grants)', async () => {
    const { fn } = await setup('listAllUsers', { user: staff.rep2(), users: directory });
    const res = await fn.call({});
    for (const u of res.json.users) {
      expect(u).not.toHaveProperty('commission_rate');
      expect(u).not.toHaveProperty('available_roles');
    }
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-SEC-1: with more than 200 users, the oldest users silently drop out of the directory', async () => {
    const many = Array.from({ length: 205 }, (_, i) => ({
      email: `staff${i}@example.test`, role: 'user', created_date: new Date(Date.UTC(2025, 0, 1, 0, i)).toISOString(),
    }));
    const { fn } = await setup('listAllUsers', { user: staff.admin(), users: many });
    const res = await fn.call({});
    expect(res.json.users.map((u) => u.email)).toContain('staff0@example.test');
    expect(res.json.users).toHaveLength(206);
  });
});

describe('switchActiveRole', () => {
  it('switches to a pre-approved role and keeps the previous role available to switch back', async () => {
    const me = staff.rep({ available_roles: ['sales_manager'] });
    const { env, fn } = await setup('switchActiveRole', { user: me });
    const res = await fn.call({ role: 'sales_manager' });
    expect(res.json).toEqual({ success: true, role: 'sales_manager' });
    const after = env.records('User')[0];
    expect(after.role).toBe('sales_manager');
    expect(after.available_roles.sort()).toEqual(['sales_manager', 'user']);
  });

  it('refuses a role that is not in available_roles (403, role unchanged)', async () => {
    const { env, fn } = await setup('switchActiveRole', { user: staff.rep({ available_roles: ['scheduling'] }) });
    const res = await fn.call({ role: 'admin' });
    expect(res.status).toBe(403);
    expect(env.writes('User')).toEqual([]);
    expect(env.records('User')[0].role).toBe('user');
  });

  it('refuses when the user has no available_roles at all', async () => {
    const { env, fn } = await setup('switchActiveRole', { user: staff.rep() });
    expect((await fn.call({ role: 'user' })).status).toBe(403);
    expect(env.writes('User')).toEqual([]);
  });

  it('400 without a role string; anonymous refused', async () => {
    const { env, fn } = await setup('switchActiveRole', { user: staff.rep({ available_roles: ['admin'] }) });
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ role: ['admin'] })).status).toBe(400);
    expect((await fn.call({ role: 'admin' }, { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    expect(env.writes('User')).toEqual([]);
  });

  // Risk characterization (review S22, needs live test): IF a user can write their own
  // available_roles (User has no access rule), two calls make anyone an admin.
  it('S22 (risk, needs live test): self-written available_roles lets a rep switch to admin', async () => {
    const { env, fn } = await setup('switchActiveRole', { user: staff.rep() });
    await env.client.auth.updateMe({ available_roles: ['admin'] });
    const res = await fn.call({ role: 'admin' });
    expect(res.json.role).toBe('admin');
    expect(env.records('User')[0].role).toBe('admin');
  });
});

const settingRow = (env, key) => env.records('SecuritySettings').filter((r) => r.setting_key === key);

describe('setEmergencyKillSwitch', () => {
  it('any logged-in user can read the state; default is disarmed and nothing is written', async () => {
    const { env, fn } = await setup('setEmergencyKillSwitch', { user: staff.rep() });
    const res = await fn.call({});
    expect(res.json).toEqual({ state: { armed: false } });
    expect(env.writes()).toEqual([]);
  });

  it('a non-admin cannot arm it (403, no setting or audit row)', async () => {
    const { env, fn } = await setup('setEmergencyKillSwitch', { user: staff.salesManager() });
    const res = await fn.call({ armed: true, reason: 'test' });
    expect(res.status).toBe(403);
    expect(env.writes()).toEqual([]);
  });

  it('anonymous callers are refused', async () => {
    const { env, fn } = await setup('setEmergencyKillSwitch');
    expect((await fn.call({ armed: true }, { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
  });

  it('an admin arms it: one settings row with who/when/why, plus an audit entry', async () => {
    const { env, fn } = await setup('setEmergencyKillSwitch', { user: staff.admin() });
    const res = await fn.call({ armed: true, reason: '  suspected breach  ' });
    expect(res.json.success).toBe(true);
    expect(res.json.state).toMatchObject({ armed: true, armed_by_email: 'admin@example.test', armed_by_name: 'Test Admin', reason: 'suspected breach' });
    expect(Date.parse(res.json.state.armed_at)).toBeGreaterThan(Date.now() - 60_000);
    const [row] = settingRow(env, KILL);
    expect(row.last_updated_by_email).toBe('admin@example.test');
    expect(JSON.parse(row.setting_value).armed).toBe(true);
    expect(env.records('SecurityAuditLog')).toEqual([expect.objectContaining({
      user_email: 'admin@example.test', user_role: 'admin', event_type: 'kill_switch_armed', details: 'KILL SWITCH ARMED — reason: suspected breach',
    })]);
  });

  it('releasing reuses the same row, clears who/why, and logs the release', async () => {
    const { env, fn } = await setup('setEmergencyKillSwitch', { user: staff.admin() });
    await fn.call({ armed: true });
    const res = await fn.call({ armed: false, reason: 'ignored on release' });
    expect(res.json.state).toEqual({ armed: false, armed_at: null, armed_by_email: null, armed_by_name: null, reason: '' });
    expect(settingRow(env, KILL)).toHaveLength(1);
    expect(env.records('SecurityAuditLog').map((r) => [r.event_type, r.details])).toEqual([
      ['kill_switch_armed', 'KILL SWITCH ARMED'], ['kill_switch_released', 'KILL SWITCH RELEASED'],
    ]);
  });

  it('armed state is honoured by sendEmail (423, nothing reaches Resend)', async () => {
    const { env, fn } = await setup('setEmergencyKillSwitch', { user: staff.admin(), secrets: { RESEND_API_KEY: 'k' } });
    await fn.call({ armed: true });
    const send = await loadFunction('sendEmail', env);
    const res = await send.call({ to: 'customer@example.test', subject: 'S', body: 'B' });
    expect(res.status).toBe(423);
    expect(env.emails()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S17: when armed, approval/notification senders (notifyApprovalDecision) also stop', async () => {
    const { env, fn } = await setup('setEmergencyKillSwitch', { user: staff.admin() });
    await fn.call({ armed: true });
    const notify = await loadFunction('notifyApprovalDecision', env);
    await notify.call({ requester_email: 'rep@example.test', decision: 'approved', item_type: 'Quote', item_label: 'TC-1' });
    expect(env.emails()).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: kill switch fails open on a corrupt settings row (review S17 recommends fail closed)', () => {
    it('an unreadable setting_value reads as disarmed, so sendEmail still sends', async () => {
      const { env, fn } = await setup('setEmergencyKillSwitch', {
        user: staff.admin(),
        secrets: { RESEND_API_KEY: 'k' },
        data: { SecuritySettings: [{ setting_key: KILL, setting_value: '{armed: true' }] },
      });
      expect((await fn.call({})).json.state).toEqual({ armed: false });
      const send = await loadFunction('sendEmail', env);
      expect((await send.call({ to: 'c@example.test', subject: 'S', body: 'B' })).status).toBe(200);
      expect(env.emails()).toHaveLength(1);
    });
  });
});

describe('setReadOnlyMode', () => {
  it('reads default state (inactive) for any user without writing', async () => {
    const { env, fn } = await setup('setReadOnlyMode', { user: staff.rep() });
    expect((await fn.call({})).json).toEqual({ state: { active: false } });
    expect(env.writes()).toEqual([]);
  });

  it('a non-admin cannot enable it', async () => {
    const { env, fn } = await setup('setReadOnlyMode', { user: staff.dataAdmin() });
    expect((await fn.call({ active: true })).status).toBe(403);
    expect(env.writes()).toEqual([]);
  });

  it('admin enable then disable: one row, audit trail of both, state round-trips', async () => {
    const { env, fn } = await setup('setReadOnlyMode', { user: staff.admin() });
    const on = await fn.call({ active: true, reason: 'month-end close' });
    expect(on.json.state).toMatchObject({ active: true, activated_by_email: 'admin@example.test', reason: 'month-end close' });
    const off = await fn.call({ active: false });
    expect(off.json.state).toMatchObject({ active: false, activated_by_email: null, reason: '' });
    expect(settingRow(env, RO)).toHaveLength(1);
    expect(env.records('SecurityAuditLog').map((r) => r.details)).toEqual([
      'READ-ONLY MODE ENABLED — reason: month-end close', 'READ-ONLY MODE DISABLED',
    ]);
  });

  it('a non-boolean "active" is treated as a read, not a write', async () => {
    const { env, fn } = await setup('setReadOnlyMode', { user: staff.admin() });
    const res = await fn.call({ active: 'true' });
    expect(res.json).toEqual({ state: { active: false } });
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S17: while read-only mode is active, backend writers (adminUpdateUser) refuse writes', async () => {
    const { env, fn } = await setup('setReadOnlyMode', { user: staff.admin(), users: [staff.rep()] });
    await fn.call({ active: true });
    const upd = await loadFunction('adminUpdateUser', env);
    await upd.call({ userId: 'u-rep', data: { phone: '555-0199' } });
    expect(businessWrites(env, ['SecuritySettings', 'SecurityAuditLog'])).toEqual([]);
  });
});
