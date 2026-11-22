import { describe, it, expect } from 'vitest';
import {
  filterRecipientsByNotificationRule,
  isChannelEnabledForRule,
} from '../base44/shared/notificationRuleFilter.ts';

/**
 * Notification rules gate which internal-staff roles receive an operational
 * alert, and on which channel. A misconfigured rule that leaks to the wrong
 * roles (or suppresses everyone) is a real bug, so the role filter, the
 * disabled-rule path, the empty-roles path, and the fail-open path are all
 * pinned.
 */

function mockBase44(rule) {
  return {
    asServiceRole: {
      entities: {
        NotificationRule: {
          filter: async () => (rule ? [rule] : []),
        },
      },
    },
  };
}

const CANDIDATES = [
  { email: 'a@x.com', role: 'admin' },
  { email: 'b@x.com', role: 'sales_manager' },
  { email: 'c@x.com', role: 'user' },
];

describe('filterRecipientsByNotificationRule', () => {
  it('returns all candidates when no rule exists (legacy behaviour)', async () => {
    const out = await filterRecipientsByNotificationRule(mockBase44(null), 'lead.created', CANDIDATES);
    expect(out).toEqual(CANDIDATES);
  });

  it('returns no one when the rule is disabled', async () => {
    const out = await filterRecipientsByNotificationRule(mockBase44({ enabled: false }), 'lead.created', CANDIDATES);
    expect(out).toEqual([]);
  });

  it('keeps only candidates whose role is in enabled_roles', async () => {
    const out = await filterRecipientsByNotificationRule(mockBase44({ enabled: true, enabled_roles: ['admin', 'sales_manager'] }), 'lead.created', CANDIDATES);
    expect(out.map(u => u.email)).toEqual(['a@x.com', 'b@x.com']);
  });

  it('returns no one when enabled_roles is empty', async () => {
    const out = await filterRecipientsByNotificationRule(mockBase44({ enabled: true, enabled_roles: [] }), 'lead.created', CANDIDATES);
    expect(out).toEqual([]);
  });

  it('fails open (returns all candidates) when the rule read throws', async () => {
    const b44 = {
      asServiceRole: {
        entities: {
          NotificationRule: { filter: async () => { throw new Error('boom'); } },
        },
      },
    };
    const out = await filterRecipientsByNotificationRule(b44, 'lead.created', CANDIDATES);
    expect(out).toEqual(CANDIDATES);
  });

  it('returns [] for an empty candidate list', async () => {
    const out = await filterRecipientsByNotificationRule(mockBase44({ enabled: true, enabled_roles: ['admin'] }), 'lead.created', []);
    expect(out).toEqual([]);
  });
});

describe('isChannelEnabledForRule', () => {
  it('allows all channels when the rule has no channels list', () => {
    expect(isChannelEnabledForRule(null, 'email')).toBe(true);
    expect(isChannelEnabledForRule({}, 'in_app')).toBe(true);
    expect(isChannelEnabledForRule({ channels: [] }, 'email')).toBe(true);
  });

  it('returns true only for channels listed on the rule', () => {
    expect(isChannelEnabledForRule({ channels: ['email'] }, 'email')).toBe(true);
    expect(isChannelEnabledForRule({ channels: ['email'] }, 'in_app')).toBe(false);
    expect(isChannelEnabledForRule({ channels: ['email', 'in_app'] }, 'in_app')).toBe(true);
  });
});