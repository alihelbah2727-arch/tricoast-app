import { describe, it, expect } from 'vitest';
import { findDuplicateClient, findDuplicateClientGroups } from '../base44/shared/duplicateClientMatch.ts';

/**
 * Regression tests for duplicate-CLIENT detection.
 *
 * The lead-automation system must recognise DIFFERENT leads belonging to the
 * SAME household without firing on common-name false positives. These pin the
 * match precedence (email > phone > address > name+contact) and the transitive
 * grouping used by the Duplicate Client Review tab.
 */

const base = (o) => ({ id: 'l1', customer_name: 'Jane Doe', email: 'jane@x.com', phone: '4165551234', address: '10 Main St', city: 'Toronto', postal_code: 'M5V 1A1', region: 'Ontario', ...o });

describe('findDuplicateClient — precedence', () => {
  it('returns null when no existing lead matches', () => {
    // Different name AND different region, so neither the name+contact rule
    // (needs the same name) nor any strong rule can fire.
    const c = base({ id: 'new', customer_name: 'Alice Adams' });
    expect(findDuplicateClient(c, [base({ id: 'o1', customer_name: 'Bob Brown', email: 'other@x.com', phone: '9999999999', address: '99 Other Ave', region: 'British Columbia' })])).toBeNull();
  });

  it('matches on identical email first (priority 0)', () => {
    const c = base({ id: 'new' });
    const existing = [base({ id: 'o1', email: 'jane@x.com', phone: '9991112222', address: '99 Other Ave' })];
    const m = findDuplicateClient(c, existing);
    expect(m).not.toBeNull();
    expect(m.reason).toBe('Same email address');
    expect(m.priority).toBe(0);
    expect(m.lead.id).toBe('o1');
  });

  it('matches on identical phone (priority 1) when email differs', () => {
    const c = base({ id: 'new', email: 'new@x.com' });
    const existing = [base({ id: 'o1', email: 'other@x.com', phone: '4165551234' })];
    const m = findDuplicateClient(c, existing);
    expect(m.reason).toBe('Same phone number');
    expect(m.priority).toBe(1);
  });

  it('matches on the same service address ignoring unit number (priority 2)', () => {
    const c = base({ id: 'new', email: 'new@x.com', phone: '9990000000', address: '10 Main St Unit 5' });
    const existing = [base({ id: 'o1', email: 'other@x.com', phone: '9988887777', address: '10 Main Street' })];
    const m = findDuplicateClient(c, existing);
    expect(m.reason).toBe('Same service address');
    expect(m.priority).toBe(2);
  });

  it('matches same name + different contact details, anchored by region (priority 3)', () => {
    const c = base({ id: 'new', email: 'new@x.com', phone: '4165550000', address: '500 King St' });
    const existing = [base({ id: 'o1', email: 'jane@x.com', phone: '4165559999', address: '900 Queen St' })];
    const m = findDuplicateClient(c, existing);
    expect(m.reason).toBe('Same name, different contact details');
    expect(m.priority).toBe(3);
  });

  it('does NOT flag two unrelated leads that merely share a common name with no anchor', () => {
    const c = { id: 'new', customer_name: 'John Smith', email: 'a@x.com', phone: '4160000001', address: '1 First St', city: 'Toronto', region: 'Ontario' };
    const existing = [{ id: 'o1', customer_name: 'John Smith', email: 'b@x.com', phone: '4160000002', address: '2 Second St', city: 'Vancouver', region: 'British Columbia' }];
    expect(findDuplicateClient(c, existing)).toBeNull();
  });
});

describe('findDuplicateClient — boundary cases', () => {
  it('ignores the lead itself (same id)', () => {
    const c = base({ id: 'same' });
    expect(findDuplicateClient(c, [base({ id: 'same' })])).toBeNull();
  });

  it('picks the strongest match when several exist', () => {
    const c = base({ id: 'new', email: 'jane@x.com' });
    const existing = [
      base({ id: 'name', email: 'x@x.com', phone: '999', address: 'far' }),
      base({ id: 'email', email: 'jane@x.com', phone: '999', address: 'far' }),
      base({ id: 'addr', email: 'y@y.com', phone: '888', address: '10 Main St' }),
    ];
    const m = findDuplicateClient(c, existing);
    expect(m.lead.id).toBe('email');
    expect(m.priority).toBe(0);
  });

  it('treats phone numbers with formatting as equal (last 10 digits)', () => {
    const c = base({ id: 'new', email: 'new@x.com', phone: '(416) 555-1234' });
    const existing = [base({ id: 'o1', email: 'other@x.com', phone: '416-555-1234' })];
    const m = findDuplicateClient(c, existing);
    expect(m.reason).toBe('Same phone number');
  });

  it('does not match a vague address with no street number', () => {
    // Distinct names so the name+contact rule can't fire; the address rule
    // alone must not match a numberless street ("Main Street" has no street
    // number, so its address fingerprint is invalid).
    const c = base({ id: 'new', customer_name: 'Alice', email: 'new@x.com', phone: '111', address: 'Main Street' });
    const existing = [base({ id: 'o1', customer_name: 'Bob', email: 'o@x.com', phone: '222', address: 'Main Street' })];
    expect(findDuplicateClient(c, existing)).toBeNull();
  });
});

describe('findDuplicateClientGroups', () => {
  it('groups leads sharing an email into one transitive cluster', () => {
    // Distinct names so the name+contact rule can't union everyone; only the
    // shared email should cluster a, b, c (d is unrelated).
    const leads = [
      base({ id: 'a', customer_name: 'Alice', email: 'shared@x.com', phone: '1', address: 'A St' }),
      base({ id: 'b', customer_name: 'Bob', email: 'shared@x.com', phone: '2', address: 'B St' }),
      base({ id: 'c', customer_name: 'Carol', email: 'shared@x.com', phone: '3', address: 'C St' }),
      base({ id: 'd', customer_name: 'Dave', email: 'alone@x.com', phone: '4', address: 'D St' }),
    ];
    const groups = findDuplicateClientGroups(leads);
    expect(groups.length).toBeGreaterThanOrEqual(1);
    const big = groups.find(g => g.leads.length === 3);
    expect(big).toBeTruthy();
    expect(big.leads.map(l => l.id).sort()).toEqual(['a', 'b', 'c']);
  });

  it('returns an empty list when there are no duplicates', () => {
    // Distinct names, emails, phones, and addresses — no rule can fire.
    const leads = [
      base({ id: 'a', customer_name: 'Alice', email: 'a@x.com', phone: '1', address: 'A St' }),
      base({ id: 'b', customer_name: 'Bob', email: 'b@x.com', phone: '2', address: 'B St' }),
    ];
    expect(findDuplicateClientGroups(leads)).toEqual([]);
  });
});

describe('generic / placeholder emails are never a match', () => {
  const generic = [
    'info@homedepot.com',
    'na@noname.com',
    '123@email.com',
    'noreply@homedepot.ca',
    'NA@Email.com',
  ];

  it.each(generic)('%s does not make two unrelated leads a duplicate', (email) => {
    const cand = base({ id: 'new', customer_name: 'Alice Adams', email, phone: '4165559999', address: '99 Other Ave', city: 'Ottawa', region: 'Ontario' });
    const existing = base({ id: 'o1', customer_name: 'Bob Brown', email, phone: '4165551234', address: '10 Main St', city: 'Toronto', region: 'British Columbia' });
    expect(findDuplicateClient(cand, [existing])).toBeNull();
  });

  it('still matches a real customer email', () => {
    const cand = base({ id: 'new', email: 'Jane@Gmail.com' });
    const m = findDuplicateClient(cand, [base({ id: 'o1', email: 'jane@gmail.com', phone: '1', address: '1 A St' })]);
    expect(m?.reason).toBe('Same email address');
  });

  it('does not cluster unrelated leads sharing a generic inbox', () => {
    const leads = [
      base({ id: 'a', customer_name: 'Alice', email: 'info@homedepot.com', phone: '1', address: 'A St', city: 'Toronto', region: 'Ontario' }),
      base({ id: 'b', customer_name: 'Bob', email: 'info@homedepot.com', phone: '2', address: 'B St', city: 'Ottawa', region: 'Quebec' }),
    ];
    expect(findDuplicateClientGroups(leads)).toEqual([]);
  });

  it('still matches on phone when the email is generic', () => {
    const cand = base({ id: 'new', email: 'na@noname.com' });
    const m = findDuplicateClient(cand, [base({ id: 'o1', email: 'info@homedepot.com' })]);
    expect(m?.reason).toBe('Same phone number');
  });
});