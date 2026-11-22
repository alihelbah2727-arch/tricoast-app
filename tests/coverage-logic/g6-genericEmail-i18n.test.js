// @vitest-environment jsdom
/**
 * Coverage (G6): src/lib/genericEmail.js (client mirror of
 * base44/shared/genericEmail.ts), src/lib/i18n/format.js gaps,
 * src/lib/i18n/afsFr.js.
 *
 * Findings: none from the review. The client and server copies of the
 * generic-email rule are checked to agree on every example (the brief's rule 8:
 * all copies of the same rule must match).
 *
 * Plain English: a placeholder email (info@, 123@, na@na) must never be used
 * to say two customers are the same person; the browser and server must agree
 * on what counts as a placeholder. The format helpers only change how a number
 * or date is written in English vs Canadian French, never the amount or day.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/LanguageContext', () => ({ useLanguage: () => ({ isFrench: true }) }));

import * as clientRule from '@/lib/genericEmail';
import * as serverRule from '../../base44/shared/genericEmail.ts';
import {
  localeFor, parseDate, formatDate, formatDateTime, formatNumber, formatCurrency, formatPercent,
} from '@/lib/i18n/format';
import { AFS_FR, AFS_GUIDE_FR, afsLabel, useAfsLabels } from '@/lib/i18n/afsFr';
import { renderHook } from '@testing-library/react';

const nbsp = (s) => s.replace(/[  ]/g, ' ');

describe('genericEmail (client)', () => {
  const generic = [
    'info@acme.test', 'INFO@Acme.Test', 'na@gmail.com', 'n/a@gmail.com', 'null@gmail.com', 'undefined@gmail.com',
    '123@gmail.com', 'xxx@gmail.com', '111@gmail.com', 'jane@homedepot.ca', 'jane@mailinator.com',
    'jane@localhost', 'test@test.ca', 'acme@acme.ca', '@nolocal.com', 'nodomain@', 'first.last@gmail.com',
  ];
  const real = ['jane.doe@gmail.com', 'j.smith@rogers.com', 'aa@gmail.com', 'reno2026@shaw.ca'];

  it.each(generic)('%s is generic', (e) => {
    expect(clientRule.isGenericEmail(e)).toBe(true);
    expect(clientRule.customerMatchEmail(e)).toBe('');
  });
  it.each(real)('%s is a real customer address', (e) => {
    expect(clientRule.isGenericEmail(e)).toBe(false);
    expect(clientRule.customerMatchEmail(`  ${e.toUpperCase()} `)).toBe(e);
  });
  it('absent email is not generic and has no match key', () => {
    expect(clientRule.isGenericEmail('')).toBe(false);
    expect(clientRule.isGenericEmail(null)).toBe(false);
    expect(clientRule.customerMatchEmail(undefined)).toBe('');
    expect(clientRule.normalizeCustomerEmail('  A@B.C ')).toBe('a@b.c');
  });
  it('client and server copies agree on every example', () => {
    for (const e of [...generic, ...real, '', 'Bob@Example.org', 'sales@bigco.com', 'noreply@x.io']) {
      expect(clientRule.isGenericEmail(e), e).toBe(serverRule.isGenericEmail(e));
      expect(clientRule.customerMatchEmail(e), e).toBe(serverRule.customerMatchEmail(e));
    }
  });
});

describe('i18n/format gaps', () => {
  it('unknown language falls back to en-CA', () => {
    expect(localeFor('es')).toBe('en-CA');
    expect(localeFor(undefined)).toBe('en-CA');
    expect(localeFor('fr')).toBe('fr-CA');
  });
  it('parseDate: Date, invalid Date, number, date-only (local), datetime, garbage', () => {
    const d = new Date(2026, 0, 5);
    expect(parseDate(d)).toBe(d);
    expect(parseDate(new Date('x'))).toBeNull();
    expect(parseDate(0).getTime()).toBe(0);
    expect(parseDate(NaN)).toBeNull();
    const local = parseDate(' 2026-10-23 ');
    expect([local.getFullYear(), local.getMonth(), local.getDate(), local.getHours()]).toEqual([2026, 9, 23, 0]);
    expect(parseDate('2026-10-23T12:00:00Z').toISOString()).toBe('2026-10-23T12:00:00.000Z');
    expect(parseDate('soon')).toBeNull();
    expect(parseDate('')).toBeNull();
    expect(parseDate(undefined)).toBeNull();
  });
  it('formatDate keeps the typed calendar day in both languages', () => {
    expect(formatDate('2026-10-23', 'en')).toBe('Oct 23, 2026');
    expect(nbsp(formatDate('2026-10-23', 'fr'))).toBe('23 oct. 2026');
    expect(formatDate('2026-10-23', 'en', { month: 'long' })).toBe('October 23, 2026');
  });
  it('formatDateTime renders a date and time; empty for bad input', () => {
    const out = formatDateTime(new Date(2026, 10, 21, 14, 5), 'en');
    expect(out).toMatch(/Nov 21, 2026/);
    expect(out).toMatch(/2:05/);
    expect(formatDateTime('bad', 'en')).toBe('');
  });
  it('formatNumber / formatCurrency accept numeric strings, reject non-finite', () => {
    expect(formatNumber('1234.5', 'en')).toBe('1,234.5');
    expect(formatNumber('abc', 'en')).toBe('');
    expect(formatNumber(Infinity, 'en')).toBe('');
    expect(formatCurrency('1234.565', 'en')).toBe('$1,234.57');
    expect(nbsp(formatCurrency(1234.56, 'fr'))).toBe('1 234,56 $');
    expect(formatCurrency(-50, 'en')).toBe('-$50.00');
    expect(formatCurrency(10, 'en', 'USD')).toBe('US$10.00');
    expect(formatCurrency(null, 'en')).toBe('$0.00'); // Number(null) === 0: a missing amount shows as $0.00, not blank
    expect(formatCurrency(undefined, 'en')).toBe('');
  });
  it('formatPercent: fraction in, rounded digits out', () => {
    expect(formatPercent(0.13, 'en')).toBe('13%');
    expect(formatPercent('0.14975', 'en', 3)).toBe('14.975%');
    expect(nbsp(formatPercent(0.05, 'fr'))).toBe('5 %');
    expect(formatPercent('x', 'en')).toBe('');
  });
});

describe('i18n/afsFr', () => {
  it('translates only in French; unknown text and falsy values pass through', () => {
    expect(afsLabel('Configure AFS', true)).toBe("Configurer l'AFS");
    expect(afsLabel('Configure AFS', false)).toBe('Configure AFS');
    expect(afsLabel('Tile 12x24 SKU 1000', true)).toBe('Tile 12x24 SKU 1000');
    expect(afsLabel('', true)).toBe('');
    expect(afsLabel(null, true)).toBeNull();
  });
  it('fills {tokens} in both languages and leaves missing ones visible', () => {
    expect(afsLabel('Price changes ({n})', true, { n: 3 })).toBe('Changements de prix (3)');
    expect(afsLabel('Qty: {from} → {to}', false, { from: 2, to: 5 })).toBe('Qty: 2 → 5');
    expect(afsLabel('Added · Qty {qty} @ ${price}', true, { qty: 2, price: '19.99' })).toBe('Ajouté · Qté 2 @ 19.99 $');
    expect(afsLabel('Row {n}', true, { other: 1 })).toBe('Poste {n}');
  });
  it('every French entry keeps the same {tokens} as its English key', () => {
    const tokens = (s) => (s.match(/\{(\w+)\}/g) || []).sort().join(',');
    for (const [en, fr] of Object.entries(AFS_FR)) expect(tokens(fr), en).toBe(tokens(en));
  });
  it('useAfsLabels returns a stable translator bound to the current language', () => {
    const { result, rerender } = renderHook(() => useAfsLabels());
    const first = result.current;
    expect(first('Removed ({n})', { n: 1 })).toBe('Retirés (1)');
    rerender();
    expect(result.current).toBe(first);
  });
  it('the consultant guide has 7 numbered sections and 3 cautions', () => {
    expect(AFS_GUIDE_FR.sections.map((s) => s.title.split('.')[0])).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(AFS_GUIDE_FR.cautions).toHaveLength(3);
  });
});
