/**
 * Pure language-state logic, kept out of React so it can be tested directly.
 *
 * Two languages exist and must never be confused:
 *   - the USER language: what the interface is shown in (this file's concern)
 *   - the CUSTOMER language: what a quote/scope/contract/email is produced in,
 *     stored on the quote record, entirely independent of the viewer.
 */

import { DEFAULT_LANG, SUPPORTED_LANGS } from './translations';

export const LANG_STORAGE_KEY = 'ui_lang';

/** Coerce anything (a stale value, a null from a fresh profile) to a valid language. */
export function normalizeLang(value) {
  return SUPPORTED_LANGS.includes(value) ? value : DEFAULT_LANG;
}

/**
 * The region whose users start in French. Quebec is the only one — every other
 * region starts in English. This is a starting default, never a restriction:
 * anyone may still switch, and any explicit choice always wins.
 */
export const FRENCH_DEFAULT_REGION = 'Quebec';

/** The language a user from this region starts in, before any choice is made. */
export function regionDefaultLang(region) {
  const value = String(region ?? '').trim().toLowerCase();
  return value === FRENCH_DEFAULT_REGION.toLowerCase() ? 'fr' : DEFAULT_LANG;
}

/**
 * The language to render in.
 *
 * A saved profile preference wins, because it is the user's explicit choice and
 * should follow them to any device. The local copy is the fallback so the very
 * first paint (and the login screen, before a profile exists) is already in the
 * right language instead of flashing English. With no choice made yet, the
 * user's region supplies the default — Quebec starts in French, everywhere else
 * in English.
 */
export function resolveLang({ userLang, storedLang, region } = {}) {
  if (SUPPORTED_LANGS.includes(userLang)) return userLang;
  if (SUPPORTED_LANGS.includes(storedLang)) return storedLang;
  return regionDefaultLang(region);
}

/** Read the locally cached language, tolerating unavailable storage. */
export function readStoredLang(storage) {
  try {
    return storage?.getItem(LANG_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Cache the language locally, tolerating unavailable storage. */
export function writeStoredLang(storage, lang) {
  try {
    storage?.setItem(LANG_STORAGE_KEY, normalizeLang(lang));
  } catch {
    /* private mode / quota — the profile copy still carries the preference */
  }
}

/**
 * The ONLY payload the language feature ever writes to the user record.
 *
 * Deliberately narrow: changing the interface language must never be able to
 * touch `role`, `available_roles` or any other field that permissions are built
 * on. Keeping this a pure, single-key builder makes that guarantee testable.
 */
export function buildLanguageUpdate(lang) {
  return { language: normalizeLang(lang) };
}

/**
 * The language a customer-facing document must be produced in: the CUSTOMER's
 * language from the quote record, never the signed-in user's interface language.
 */
export function resolveCustomerLanguage(quote) {
  return normalizeLang(quote?.customer_language);
}

/** Legal wording in a non-English document must be reviewed by a human first. */
export function needsLegalReview(lang) {
  return normalizeLang(lang) !== DEFAULT_LANG;
}