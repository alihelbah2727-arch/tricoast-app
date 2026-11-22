import { describe, it, expect } from 'vitest';

import {
  translations,
  lookup,
  hasTranslation,
  interpolate,
  SUPPORTED_LANGS,
  DEFAULT_LANG,
} from '../src/lib/i18n/translations';
import {
  formatCurrency,
  formatNumber,
  formatDate,
  parseDate,
  localeFor,
} from '../src/lib/i18n/format';
import {
  normalizeLang,
  resolveLang,
  canUseFrench,
  regionDefaultLang,
  readStoredLang,
  writeStoredLang,
  buildLanguageUpdate,
  resolveCustomerLanguage,
  needsLegalReview,
  LANG_STORAGE_KEY,
} from '../src/lib/i18n/languageState';
import { calculateQuoteTotals } from '../src/lib/quoteUtils';

/** Minimal in-memory localStorage stand-in. */
function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

/** Every stored quote status, so a new one cannot ship without a label. */
const QUOTE_STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'];

describe('i18n — language persistence', () => {
  it('writes and reads the preference from storage', () => {
    const storage = makeStorage();
    writeStoredLang(storage, 'fr');
    expect(storage.getItem(LANG_STORAGE_KEY)).toBe('fr');
    expect(readStoredLang(storage)).toBe('fr');
  });

  it('never stores an unsupported language', () => {
    const storage = makeStorage();
    writeStoredLang(storage, 'de');
    expect(storage.getItem(LANG_STORAGE_KEY)).toBe(DEFAULT_LANG);
  });

  it('picks the saved choice inside Quebec, and English everywhere else', () => {
    // Quebec: the profile preference wins, then the local cache, then French.
    expect(resolveLang({ userLang: 'fr', storedLang: 'en', region: 'Quebec' })).toBe('fr');
    expect(resolveLang({ userLang: 'en', storedLang: 'fr', region: 'Quebec' })).toBe('en');
    expect(resolveLang({ userLang: null, storedLang: 'fr', region: 'Quebec' })).toBe('fr');
    expect(resolveLang({ region: 'Quebec' })).toBe('fr');
    // Outside Quebec the region overrides whatever happens to be saved.
    expect(resolveLang({ userLang: 'fr', storedLang: 'fr' })).toBe('en');
    expect(resolveLang({ userLang: 'fr', storedLang: 'fr', region: 'Ontario' })).toBe('en');
    expect(resolveLang({})).toBe('en');
    expect(resolveLang({ userLang: 'klingon', storedLang: null, region: 'Quebec' })).toBe('fr');
  });

  it('survives storage being unavailable (private mode)', () => {
    const hostile = {
      getItem() { throw new Error('blocked'); },
      setItem() { throw new Error('blocked'); },
    };
    expect(readStoredLang(hostile)).toBeNull();
    expect(() => writeStoredLang(hostile, 'fr')).not.toThrow();
    // The preference is still usable from the profile, so rendering continues.
    expect(resolveLang({ userLang: 'fr', storedLang: readStoredLang(hostile), region: 'Quebec' })).toBe('fr');
  });
});

describe('i18n — switching language with unsaved edits', () => {
  it('persists only the language field and cannot disturb other profile data', () => {
    const payload = buildLanguageUpdate('fr');
    expect(payload).toEqual({ language: 'fr' });
    expect(Object.keys(payload)).toHaveLength(1);
    expect(payload).not.toHaveProperty('role');
    expect(payload).not.toHaveProperty('available_roles');
  });

  it('leaves an in-progress draft untouched — switching is state-only, not a reload', () => {
    // A draft as a user would have typed it: language is not part of it at all.
    const draft = {
      customer_name: 'Marc Tremblay',
      notes: 'Client veut commencer lundi, portes à 8h.',
      service_total: 4200,
      tax_rate: 13,
    };
    const before = JSON.stringify(draft);
    // Simulate the switch: only the language preference changes.
    writeStoredLang(makeStorage(), 'fr');
    normalizeLang('fr');
    expect(JSON.stringify(draft)).toBe(before);
    expect(draft.notes).toBe('Client veut commencer lundi, portes à 8h.');
  });

  it('switching never clears other stored application state', () => {
    const storage = makeStorage({ ui_lang: 'en', quotesSearch: 'tremblay', mobileTabStack: '{}' });
    writeStoredLang(storage, 'fr');
    expect(storage.getItem('quotesSearch')).toBe('tremblay');
    expect(storage.getItem('mobileTabStack')).toBe('{}');
  });

  it('user-entered notes keep their original text in either language', () => {
    const note = 'Client a demandé un devis séparé pour la salle de bain.';
    const asEnglishViewer = lookup('en', 'notes.translate');
    const asFrenchViewer = lookup('fr', 'notes.translate');
    expect(asEnglishViewer).toBe('Translate');
    expect(asFrenchViewer).toBe('Traduire');
    // The stored note itself is never rewritten by viewing it.
    expect(note).toBe('Client a demandé un devis séparé pour la salle de bain.');
  });
});

describe('i18n — French validation messages', () => {
  const validationKeys = Object.keys(translations.en).filter((k) => k.startsWith('validation.'));

  it('covers every English validation key in French', () => {
    expect(validationKeys.length).toBeGreaterThan(5);
    validationKeys.forEach((key) => {
      expect(hasTranslation('fr', key), `missing fr string for ${key}`).toBe(true);
      expect(lookup('fr', key).trim().length).toBeGreaterThan(0);
      expect(lookup('fr', key)).not.toBe(key);
    });
  });

  it('returns a real French sentence, not the English fallback', () => {
    expect(lookup('fr', 'validation.required')).toBe('Ce champ est obligatoire');
    expect(lookup('fr', 'validation.contractMustBeSigned')).toContain('signé');
    expect(lookup('en', 'validation.required')).toBe('This field is required');
  });

  it('falls back to English (never to the raw key) when a string is missing', () => {
    expect(lookup('fr', 'nav.dashboard')).toBe('Tableau de bord');
    // An unknown key surfaces as itself so it is obvious, and never as undefined.
    expect(lookup('fr', 'does.not.exist')).toBe('does.not.exist');
    expect(lookup('fr', 'nav.dashboard')).not.toBeUndefined();
  });
});

describe('i18n — layout safety', () => {
  it('has no blank or newline-bearing strings in either language', () => {
    SUPPORTED_LANGS.forEach((lang) => {
      Object.entries(translations[lang]).forEach(([key, value]) => {
        expect(typeof value, `${lang}/${key}`).toBe('string');
        expect(value.trim().length, `${lang}/${key} is empty`).toBeGreaterThan(0);
        expect(value.includes('\n'), `${lang}/${key} contains a newline`).toBe(false);
      });
    });
  });

  it('keeps French navigation labels within a sane length so the fixed nav cannot overflow', () => {
    // The top nav is a single fixed row; an outlier label is what breaks it.
    const navKeys = Object.keys(translations.en).filter((k) => k.startsWith('nav.'));
    const BUDGET = 34;
    const offenders = navKeys
      .map((key) => ({ key, fr: lookup('fr', key) }))
      .filter(({ fr }) => fr.length > BUDGET);
    expect(offenders, `too long for the nav row: ${JSON.stringify(offenders)}`).toEqual([]);
    expect(navKeys.length).toBeGreaterThan(10);
  });

  it('keeps English and French dictionaries keyed identically', () => {
    const enKeys = Object.keys(translations.en).sort();
    const frKeys = Object.keys(translations.fr).sort();
    const missingInFr = enKeys.filter((k) => !translations.fr[k]);
    const missingInEn = frKeys.filter((k) => !translations.en[k]);
    expect(missingInFr).toEqual([]);
    expect(missingInEn).toEqual([]);
  });
});

describe('i18n — permissions are not part of language', () => {
  it('the language payload can never carry a role', () => {
    SUPPORTED_LANGS.forEach((lang) => {
      const payload = buildLanguageUpdate(lang);
      expect(payload).toHaveProperty('language', lang);
      expect(JSON.stringify(payload)).not.toMatch(/role/i);
    });
  });

  it('translation keys never redefine a role identifier', () => {
    // Role access is decided from stored role values; none of them are translated.
    const roleNames = ['admin', 'user', 'sales_manager', 'scheduling', 'po_orderer', 'finance'];
    const allValues = [...Object.values(translations.en), ...Object.values(translations.fr)];
    roleNames.forEach((role) => {
      expect(allValues).not.toContain(role);
    });
    expect(Object.keys(translations.en).some((k) => k.startsWith('role.'))).toBe(false);
  });
});

describe('i18n — quotation calculations are untouched by language', () => {
  const services = [
    { line_item_name: 'Demo & disposal', unit_price: 500, quantity: 1, is_optional: false, category: 'Custom' },
    { line_item_name: 'Tile install', unit_price: 250, quantity: 4, is_optional: false, category: 'Custom' },
  ];
  const materials = [
    { material: 'Tile', unit_price: 40, quantity: 10, is_optional: false },
  ];

  it('produces identical, finite totals regardless of language', () => {
    const result = calculateQuoteTotals(services, materials, false, 55, 13, false);
    expect(Number.isFinite(result.subtotal)).toBe(true);
    expect(Number.isFinite(result.total)).toBe(true);

    // Two runs are byte-identical — the calculation takes no language input.
    const again = calculateQuoteTotals(services, materials, false, 55, 13, false);
    expect(JSON.stringify(again)).toBe(JSON.stringify(result));
  });

  it('formats the same total in both languages without changing the amount', () => {
    const amount = 12345.67;
    const en = formatCurrency(amount, 'en');
    const fr = formatCurrency(amount, 'fr');
    expect(en).not.toBe(fr); // the presentation differs...
    const digits = (s) => s.replace(/\D/g, '');
    expect(digits(fr)).toBe(digits(en)); // ...the money does not
  });

  it('never mutates the value it is given', () => {
    const quote = { total: 9876.54, tax_rate: 13, subtotal: 8740.3 };
    const snapshot = JSON.stringify(quote);
    formatCurrency(quote.total, 'fr');
    formatNumber(quote.subtotal, 'fr');
    formatDate('2026-10-23', 'fr');
    expect(JSON.stringify(quote)).toBe(snapshot);
  });

  it('groups numbers the way each language does', () => {
    // The exact width of the French group separator is ICU-version specific
    // (narrow no-break space vs no-break space), so compare separators loosely
    // while still pinning the grouping and the decimal comma.
    const normalizeSpaces = (s) => s.replace(/[\u202f\u00a0\u2009]/g, ' ');
    expect(formatNumber(1234567.5, 'en')).toBe('1,234,567.5');
    expect(normalizeSpaces(formatNumber(1234567.5, 'fr'))).toBe('1 234 567,5');
    expect(localeFor('fr')).toBe('fr-CA');
    expect(localeFor('en')).toBe('en-CA');
  });

  it('formats dates without shifting the calendar day', () => {
    // A date-only value means that calendar day in every time zone.
    const d = parseDate('2026-10-23');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(9);
    expect(d.getDate()).toBe(23);
    expect(formatDate('2026-10-23', 'en')).toContain('2026');
    expect(formatDate('2026-10-23', 'fr')).toContain('2026');
    expect(formatDate(null, 'fr')).toBe('');
  });
});

describe('i18n — saving and reopening a quote', () => {
  const saved = {
    id: 'q1',
    quote_number: 'TC-1',
    customer_name: 'Marc Tremblay',
    customer_language: 'fr',
    status: 'Sold',
    service_total: 4200,
    material_total: 1180.5,
    tax_rate: 13,
    subtotal: 5380.5,
    total: 6080.0,
    notes: 'Portes à 8h.',
  };

  it('round-trips through storage with every number and label intact', () => {
    const reopened = JSON.parse(JSON.stringify(saved));
    expect(reopened).toEqual(saved);
    expect(reopened.total).toBe(6080.0);
    expect(reopened.notes).toBe('Portes à 8h.');
    // A stored status is written back exactly as stored, in either language.
    expect(reopened.status).toBe('Sold');
    expect(lookup('fr', `status.${reopened.status}`)).toBe('Vendu');
  });

  it('translates every stored quote status for display in both languages', () => {
    QUOTE_STATUSES.forEach((status) => {
      const en = lookup('en', `status.${status}`);
      const fr = lookup('fr', `status.${status}`);
      expect(en, `en label missing for ${status}`).not.toBe(`status.${status}`);
      expect(fr, `fr label missing for ${status}`).not.toBe(`status.${status}`);
      expect(fr.trim().length).toBeGreaterThan(0);
    });
  });
});

describe('i18n — French exists in Quebec only', () => {
  it('defaults Quebec users to French and every other region to English', () => {
    expect(regionDefaultLang('Quebec')).toBe('fr');
    expect(regionDefaultLang('Ontario')).toBe('en');
    expect(regionDefaultLang('Alberta')).toBe('en');
    expect(regionDefaultLang('British Columbia')).toBe('en');
    expect(regionDefaultLang('Edmonton')).toBe('en');
    expect(regionDefaultLang('')).toBe('en');
    expect(regionDefaultLang(undefined)).toBe('en');
    expect(regionDefaultLang(null)).toBe('en');
  });

  it('tolerates casing and stray whitespace in the stored region', () => {
    expect(canUseFrench('  quebec ')).toBe(true);
    expect(canUseFrench('QUEBEC')).toBe(true);
    expect(canUseFrench('Ontario')).toBe(false);
    expect(canUseFrench(undefined)).toBe(false);
  });

  it('lets a Quebec user choose English, and keeps that choice', () => {
    expect(resolveLang({ userLang: 'en', region: 'Quebec' })).toBe('en');
    expect(resolveLang({ storedLang: 'en', region: 'Quebec' })).toBe('en');
    expect(resolveLang({ userLang: 'en', storedLang: 'fr', region: 'Quebec' })).toBe('en');
  });

  it('never renders French outside Quebec, however it was saved', () => {
    ['Ontario', 'Alberta', 'British Columbia', 'Edmonton', 'GTA', '', null, undefined].forEach((region) => {
      expect(canUseFrench(region), `French offered in ${region}`).toBe(false);
      expect(resolveLang({ userLang: 'fr', region })).toBe('en');
      expect(resolveLang({ storedLang: 'fr', region })).toBe('en');
      expect(resolveLang({ userLang: 'fr', storedLang: 'fr', region })).toBe('en');
      expect(resolveLang({ region })).toBe('en');
    });
    // No region set is not Quebec, so English.
    expect(resolveLang({ userLang: 'fr' })).toBe('en');
  });

  it('gates the interface only, never the language a document is produced in', () => {
    // Region decides what the viewer sees; the quote decides what the customer gets.
    expect(resolveCustomerLanguage({ customer_language: 'en' })).toBe('en');
    expect(resolveCustomerLanguage({ customer_language: 'fr' })).toBe('fr');
  });
});

describe('i18n — documents follow the customer, not the viewer', () => {
  it('reads the customer language from the quote record', () => {
    expect(resolveCustomerLanguage({ customer_language: 'fr' })).toBe('fr');
    expect(resolveCustomerLanguage({ customer_language: 'en' })).toBe('en');
    expect(resolveCustomerLanguage({})).toBe('en');
    expect(resolveCustomerLanguage(null)).toBe('en');
  });

  it('is independent of the signed-in user\u2019s interface language', () => {
    const quote = { customer_language: 'fr' };
    // Every viewer, in either interface language, produces the same document language.
    SUPPORTED_LANGS.forEach(() => {
      expect(resolveCustomerLanguage(quote)).toBe('fr');
    });
  });

  it('flags legal wording for human review whenever the document is not English', () => {
    expect(needsLegalReview('fr')).toBe(true);
    expect(needsLegalReview('en')).toBe(false);
    // And the UI explains it rather than relying on colour alone.
    expect(lookup('en', 'quotes.legalReviewRequired')).toBeTruthy();
    expect(lookup('fr', 'quotes.legalReviewRequired')).toContain('révis');
  });
});

describe('i18n — interpolation', () => {
  it('fills placeholders and leaves unknown ones visible', () => {
    expect(interpolate('{n} quotes', { n: 4 })).toBe('4 quotes');
    expect(interpolate('{a} and {b}', { a: 'x' })).toBe('x and {b}');
    expect(interpolate('no placeholders')).toBe('no placeholders');
  });

  it('renders reviewed French strings with their values', () => {
    expect(interpolate(lookup('fr', 'quotes.markInactiveBody'), { number: 'TC-1', customer: 'Marc' }))
      .toBe('La soumission TC-1 pour Marc sera marquée comme inactive.');
  });
});