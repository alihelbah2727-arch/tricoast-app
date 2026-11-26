import { describe, it, expect } from 'vitest';
import {
  sanitizeUserUpdate,
  MANAGER_FIELDS,
  ADMIN_ONLY_FIELDS,
} from '../base44/shared/userUpdateGuard.ts';

const ok = (result) => {
  expect(result.ok).toBe(true);
  return result.update;
};

describe('sanitizeUserUpdate — who may call at all', () => {
  it('refuses roles that are not user managers', () => {
    for (const role of ['user', 'scheduling', 'finance', 'contractor', '']) {
      expect(sanitizeUserUpdate(role, { display_name: 'X' }).ok).toBe(false);
    }
  });

  it('refuses a caller with no role', () => {
    expect(sanitizeUserUpdate(undefined, { display_name: 'X' }).ok).toBe(false);
  });
});

describe('sanitizeUserUpdate — privilege fields are admin only', () => {
  it('refuses role escalation from a sales manager', () => {
    const result = sanitizeUserUpdate('sales_manager', { role: 'admin' });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(403);
  });

  it('refuses available_roles escalation from a data admin', () => {
    const result = sanitizeUserUpdate('data_admin', { available_roles: ['admin'] });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(403);
  });

  it('refuses every admin-only field for a manager', () => {
    for (const field of ADMIN_ONLY_FIELDS) {
      const result = sanitizeUserUpdate('sales_manager', { [field]: 'x' });
      expect(result.ok).toBe(false);
      expect(result.status).toBe(403);
    }
  });

  it('lets an admin grant a role', () => {
    const update = ok(sanitizeUserUpdate('admin', { role: 'sales_manager' }));
    expect(update).toEqual({ role: 'sales_manager' });
  });
});

describe('sanitizeUserUpdate — allow-list', () => {
  it('lets a manager change operational fields', () => {
    const update = ok(
      sanitizeUserUpdate('sales_manager', {
        display_name: 'Benny',
        region: 'GTA',
        assigned_stores: ['7153'],
      }),
    );
    expect(update).toEqual({
      display_name: 'Benny',
      region: 'GTA',
      assigned_stores: ['7153'],
    });
  });

  it('refuses a field that is not on the list', () => {
    const result = sanitizeUserUpdate('admin', { email: 'someone@else.com' });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(400);
  });

  it('refuses an empty change', () => {
    expect(sanitizeUserUpdate('admin', {}).ok).toBe(false);
    expect(sanitizeUserUpdate('admin', null).ok).toBe(false);
  });

  it('refuses an unknown role value', () => {
    expect(sanitizeUserUpdate('admin', { role: 'superuser' }).ok).toBe(false);
    expect(sanitizeUserUpdate('admin', { available_roles: ['admin', 'superuser'] }).ok).toBe(false);
  });

  it('refuses a commission rate outside 0-100', () => {
    expect(sanitizeUserUpdate('admin', { commission_rate: 150 }).ok).toBe(false);
    expect(sanitizeUserUpdate('admin', { commission_rate: -1 }).ok).toBe(false);
  });

  it('only returns the fields that were sent', () => {
    const update = ok(sanitizeUserUpdate('admin', { language: 'fr' }));
    expect(Object.keys(update)).toEqual(['language']);
    expect(MANAGER_FIELDS).toContain('language');
  });
});