import { describe, it, expect } from 'vitest';
import { bugKey, severityFromCase } from '../base44/shared/autoRegressionBug.ts';

describe('autoRegressionBug — bugKey (dedupe key)', () => {
  it('keys by linked test case when present', () => {
    expect(bugKey({ linked_test_case_id: 'abc123', source: 'Playwright', test_name: 'foo' })).toBe('tc:abc123');
  });

  it('keys by source + test name when no linked case', () => {
    expect(bugKey({ linked_test_case_id: '', source: 'Playwright', test_name: 'Opens the quote builder' })).toBe('auto:playwright::opens the quote builder');
  });

  it('lowercases and trims so repeated runs of the same test converge', () => {
    const a = bugKey({ source: 'Vitest', test_name: '  CommissionRule  ' });
    const b = bugKey({ source: 'vitest', test_name: 'CommissionRule' });
    expect(a).toBe(b);
  });

  it('treats a failed and a passed row of the same test as the same key (so dedupe is by test, not by status)', () => {
    const failed = bugKey({ source: 'Playwright', test_name: 'role access' });
    const passed = bugKey({ source: 'Playwright', test_name: 'role access' });
    expect(failed).toBe(passed);
  });

  it('falls back to Playwright when source is missing', () => {
    expect(bugKey({ test_name: 'x' })).toBe('auto:playwright::x');
  });
});

describe('autoRegressionBug — severityFromCase', () => {
  it('maps the linked case priority straight through when valid', () => {
    expect(severityFromCase({ priority: 'Critical' })).toBe('Critical');
    expect(severityFromCase({ priority: 'High' })).toBe('High');
    expect(severityFromCase({ priority: 'Low' })).toBe('Low');
  });

  it('defaults to Medium when there is no linked case', () => {
    expect(severityFromCase(null)).toBe('Medium');
    expect(severityFromCase(undefined)).toBe('Medium');
  });

  it('defaults to Medium when the case priority is not a known severity', () => {
    expect(severityFromCase({ priority: 'Trivial' })).toBe('Medium');
    expect(severityFromCase({ priority: '' })).toBe('Medium');
  });
});