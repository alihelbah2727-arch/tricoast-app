import { describe, it, expect } from 'vitest';
import { repeatCustomerIndex, otherLeadsOf } from '../src/lib/repeatCustomers.js';

const lead = (id, extra = {}) => ({ id, customer_name: 'Pat Lane', created_date: '2026-01-01', ...extra });

describe('repeat customers', () => {
  it('groups a lead linked to another lead, whatever the names', () => {
    const idx = repeatCustomerIndex([lead('a'), lead('b', { customer_name: 'P. Lane', parent_lead_id: 'a' })]);
    expect(idx.groupOf.get('a')).toBe(idx.groupOf.get('b'));
    expect(idx.members.size).toBe(1);
  });

  it('groups same name + same email, ignoring case and spaces', () => {
    const idx = repeatCustomerIndex([
      lead('a', { email: 'Pat@x.test' }),
      lead('b', { customer_name: ' pat  LANE ', email: 'pat@x.test ' }),
    ]);
    expect(idx.groupOf.has('a') && idx.groupOf.get('a') === idx.groupOf.get('b')).toBe(true);
  });

  it('groups same name + same phone (last 10 digits)', () => {
    const idx = repeatCustomerIndex([
      lead('a', { phone: '+1 (555) 123-4567' }),
      lead('b', { phone: '555.123.4567' }),
    ]);
    expect(idx.groupOf.get('a')).toBe(idx.groupOf.get('b'));
  });

  it('does not group different people who share an email (store or staff address)', () => {
    const idx = repeatCustomerIndex([
      lead('a', { customer_name: 'Pat Lane', email: 'store@x.test' }),
      lead('b', { customer_name: 'Sam Reed', email: 'store@x.test' }),
    ]);
    expect(idx.groupOf.size).toBe(0);
  });

  it('does not group the same name with nothing else in common', () => {
    const idx = repeatCustomerIndex([lead('a', { email: 'one@x.test' }), lead('b', { email: 'two@x.test' })]);
    expect(idx.groupOf.size).toBe(0);
  });

  it('follows links through: A~B by email, B~C by phone', () => {
    const idx = repeatCustomerIndex([
      lead('a', { email: 'pat@x.test' }),
      lead('b', { email: 'pat@x.test', phone: '5551234567' }),
      lead('c', { phone: '5551234567' }),
    ]);
    expect(new Set(['a', 'b', 'c'].map((id) => idx.groupOf.get(id))).size).toBe(1);
  });

  it('ignores a link to a lead that is not in the list, and short phone numbers', () => {
    const idx = repeatCustomerIndex([lead('a', { parent_lead_id: 'gone', phone: '1234' }), lead('b', { phone: '1234' })]);
    expect(idx.groupOf.size).toBe(0);
  });

  it('lists the other leads newest first', () => {
    const idx = repeatCustomerIndex([
      lead('a', { email: 'p@x.test', created_date: '2026-01-01' }),
      lead('b', { email: 'p@x.test', created_date: '2026-03-01' }),
      lead('c', { email: 'p@x.test', created_date: '2026-02-01' }),
    ]);
    expect(otherLeadsOf(idx, { id: 'a' }).map((l) => l.id)).toEqual(['b', 'c']);
    expect(otherLeadsOf(idx, { id: 'zzz' })).toEqual([]);
  });
});
