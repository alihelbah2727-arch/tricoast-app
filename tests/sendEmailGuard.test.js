import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  resolveSenderIdentity,
  validateInlineAttachment,
  isDeliverableAddress,
  sanitizeSubject,
  MAX_INLINE_ATTACHMENT_BYTES,
} from '../base44/shared/sendEmailGuard.ts';

/**
 * The generic email endpoint sends through the company's own mail account, so
 * these pin the two rules that keep it from being abused: the sender is always
 * the signed-in user, and an attachment is always content the caller built.
 */

const entryPath = fileURLToPath(new URL('../base44/functions/sendEmail/entry.ts', import.meta.url));
const entrySource = readFileSync(entryPath, 'utf8');

describe('sendEmail endpoint — access', () => {
  it('requires a signed-in user and refuses before sending', () => {
    expect(entrySource).toContain('base44.auth.me()');
    expect(entrySource).toContain("status: 401");
    // The session check must come before the mail provider is contacted.
    expect(entrySource.indexOf('base44.auth.me()')).toBeLessThan(entrySource.indexOf('api.resend.com'));
  });

  it('no longer trusts a caller-supplied sender identity', () => {
    expect(entrySource).not.toContain('sent_by_email,');
    expect(entrySource).not.toContain('from_name,');
  });

  it('never fetches an attachment from a request-supplied URL', () => {
    expect(entrySource).not.toContain('attachment_url');
  });
});

describe('resolveSenderIdentity', () => {
  it('returns null for an anonymous caller', () => {
    expect(resolveSenderIdentity(null)).toBeNull();
    expect(resolveSenderIdentity(undefined)).toBeNull();
    expect(resolveSenderIdentity({})).toBeNull();
    expect(resolveSenderIdentity({ email: 'not-an-address' })).toBeNull();
  });

  it('derives the sender from the signed-in user', () => {
    expect(resolveSenderIdentity({ email: ' Rep@TriCoastRenos.com ', full_name: 'Rep One' }))
      .toEqual({ email: 'rep@tricoastrenos.com', name: 'Rep One' });
  });

  it('falls back to the address when the user has no name', () => {
    expect(resolveSenderIdentity({ email: 'rep@tricoastrenos.com' }))
      .toEqual({ email: 'rep@tricoastrenos.com', name: 'rep@tricoastrenos.com' });
  });
});

describe('validateInlineAttachment', () => {
  it('accepts a document with an allowed extension', () => {
    const result = validateInlineAttachment('statement.pdf', 'JVBERi0xLjQK');
    expect(result.ok).toBe(true);
  });

  it('rejects archives and executables', () => {
    expect(validateInlineAttachment('payload.exe', 'TVqQAAMAAAAE').ok).toBe(false);
    expect(validateInlineAttachment('bundle.zip', 'UEsDBBQ=').ok).toBe(false);
  });

  it('rejects a missing name or content', () => {
    expect(validateInlineAttachment('', 'JVBERi0xLjQK').ok).toBe(false);
    expect(validateInlineAttachment('statement.pdf', '').ok).toBe(false);
  });

  it('rejects an oversized payload', () => {
    const huge = 'A'.repeat(Math.ceil((MAX_INLINE_ATTACHMENT_BYTES * 4) / 3) + 8);
    expect(validateInlineAttachment('statement.pdf', huge).ok).toBe(false);
  });
});

describe('isDeliverableAddress', () => {
  it('accepts a normal address', () => {
    expect(isDeliverableAddress('rep@tricoastrenos.com')).toBe(true);
  });

  it('rejects values that are not addresses', () => {
    expect(isDeliverableAddress('not-an-address')).toBe(false);
    expect(isDeliverableAddress('a@')).toBe(false);
    expect(isDeliverableAddress('')).toBe(false);
  });

  it('rejects reserved test and example domains', () => {
    expect(isDeliverableAddress('qa@example.invalid')).toBe(false);
    expect(isDeliverableAddress('qa@somewhere.test')).toBe(false);
    expect(isDeliverableAddress('qa@host.example')).toBe(false);
    expect(isDeliverableAddress('qa@printer.local')).toBe(false);
    expect(isDeliverableAddress('qa@localhost')).toBe(false);
    expect(isDeliverableAddress('qa@example.com')).toBe(false);
  });

  it('still accepts a real address that merely contains a test-like word', () => {
    expect(isDeliverableAddress('testing@tricoastrenos.com')).toBe(true);
    expect(isDeliverableAddress('info@exampleplumbing.ca')).toBe(true);
  });
});

describe('sanitizeSubject', () => {
  it('collapses line breaks so no extra header can be injected', () => {
    expect(sanitizeSubject('Quote ready\r\nBcc: attacker@example.com')).toBe(
      'Quote ready Bcc: attacker@example.com',
    );
  });

  it('trims and caps the length', () => {
    expect(sanitizeSubject('  Hello  ')).toBe('Hello');
    expect(sanitizeSubject('x'.repeat(400)).length).toBe(200);
  });
});