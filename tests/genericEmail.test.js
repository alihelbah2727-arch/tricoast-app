import { describe, it, expect } from 'vitest';
import { isGenericEmail, customerMatchEmail } from '../base44/shared/genericEmail.ts';

describe('isGenericEmail', () => {
  it.each([
    'info@homedepot.com', 'INFO@HomeDepot.com', 'na@noname.com', '123@email.com',
    'test@example.com', 'noreply@homedepot.ca', 'xxx@x.com', 'xxx@gmail.com',
    'na@na', 'sales@lowes.com', 'a@company.com'.replace('a@', '@'),
  ])('%s is generic', (email) => {
    expect(isGenericEmail(email)).toBe(true);
  });

  it.each([
    'jane.doe@gmail.com', 'bob@tricoast-os.com', 'mike.smith1@outlook.com',
    'j@bell.net',
  ])('%s is a real customer address', (email) => {
    expect(isGenericEmail(email)).toBe(false);
  });

  it('treats an empty address as absent, not generic', () => {
    expect(isGenericEmail('')).toBe(false);
    expect(isGenericEmail(null)).toBe(false);
    expect(customerMatchEmail('')).toBe('');
  });
});

describe('customerMatchEmail', () => {
  it('normalizes a real address', () => {
    expect(customerMatchEmail('  Jane@Gmail.COM ')).toBe('jane@gmail.com');
  });
  it('blanks out a generic address', () => {
    expect(customerMatchEmail('info@homedepot.com')).toBe('');
    expect(customerMatchEmail('na@noname.com')).toBe('');
    expect(customerMatchEmail('123@email.com')).toBe('');
  });
});
