/**
 * Locale-aware display formatting.
 *
 * These helpers only ever change how a value is SHOWN. They never touch the
 * stored value, the calculation that produced it, the currency it is in, or the
 * time zone it is anchored to. Passing the same number through formatCurrency in
 * either language returns the same monetary amount, just written the way that
 * language writes it ($1,234.56 vs 1 234,56 $).
 */

export const LANG_LOCALE = {
  en: 'en-CA',
  fr: 'fr-CA',
};

export function localeFor(lang) {
  return LANG_LOCALE[lang] || LANG_LOCALE.en;
}

/**
 * Parse a value into a Date without shifting the calendar day.
 *
 * A date-only string ("2026-10-23") means that calendar day, not an instant —
 * `new Date('2026-10-23')` is UTC midnight, which renders as the PREVIOUS day in
 * any negative-offset zone (America/Toronto included). Date-only values are
 * therefore built as a local date so the day the user typed is the day shown.
 */
export function parseDate(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const str = String(value).trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Short date in the selected language, e.g. "Oct 23, 2026" / "23 oct. 2026". */
export function formatDate(value, lang, options) {
  const d = parseDate(value);
  if (!d) return '';
  return new Intl.DateTimeFormat(localeFor(lang), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...options,
  }).format(d);
}

/** Date and time in the selected language, in the viewer's own time zone. */
export function formatDateTime(value, lang, options) {
  const d = parseDate(value);
  if (!d) return '';
  return new Intl.DateTimeFormat(localeFor(lang), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    ...options,
  }).format(d);
}

/** Grouped number in the selected language, e.g. "1,234.5" / "1 234,5". */
export function formatNumber(value, lang, options) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '';
  return new Intl.NumberFormat(localeFor(lang), options).format(n);
}

/**
 * Currency in the selected language. The currency itself is never converted —
 * only its presentation changes.
 */
export function formatCurrency(value, lang, currency = 'CAD', options) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '';
  return new Intl.NumberFormat(localeFor(lang), {
    style: 'currency',
    currency,
    ...options,
  }).format(n);
}

/** Percentage in the selected language. */
export function formatPercent(value, lang, fractionDigits = 0) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '';
  return new Intl.NumberFormat(localeFor(lang), {
    style: 'percent',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(n);
}