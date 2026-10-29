import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { lookup, interpolate, DEFAULT_LANG, SUPPORTED_LANGS } from '@/lib/i18n/translations';
import { localeFor, formatDate, formatDateTime, formatNumber, formatCurrency, formatPercent } from '@/lib/i18n/format';
import { resolveLang, normalizeLang, readStoredLang, writeStoredLang, buildLanguageUpdate, canUseFrench } from '@/lib/i18n/languageState';
import { labelFr } from '@/lib/i18n/labelTable';

const LanguageContext = createContext(null);

/**
 * Interface language for the whole app.
 *
 * Switching language is a pure state change — no document reload, no remount of
 * the page beneath — so anything a user has typed but not yet saved stays exactly
 * where it was.
 */
export function LanguageProvider({ children }) {
  const { user } = useAuth();

  // Before the profile (and so the region) is known, the interface is English;
  // the profile settles it the moment it arrives.
  const [lang, setLangState] = useState(DEFAULT_LANG);

  // The region decides the language, so it is applied once, as soon as the
  // profile is known: inside Quebec it carries the user's own choice (or
  // nothing, which means French), and outside Quebec it settles the interface
  // back to English and clears any French left cached on the device. Applied
  // once, so an in-session switch is never overwritten by a stale profile value.
  const resolvedFromProfile = useRef(false);
  useEffect(() => {
    if (!user || resolvedFromProfile.current) return;
    resolvedFromProfile.current = true;
    const next = resolveLang({
      userLang: user.language,
      storedLang: readStoredLang(localStorage),
      region: user.region,
    });
    setLangState(next);
    writeStoredLang(localStorage, next);
  }, [user]);

  /**
   * Change the interface language and remember it: locally for an instant next
   * paint, and on the user's profile so it survives a cleared cache or a new
   * device. Only the `language` field is written.
   */
  const setLang = useCallback((next) => {
    // French exists in Quebec only — anywhere else this settles on English.
    const value = canUseFrench(user?.region) ? normalizeLang(next) : DEFAULT_LANG;
    setLangState(value);
    writeStoredLang(localStorage, value);
    if (user?.email) {
      base44.auth.updateMe(buildLanguageUpdate(value)).catch(() => {
        /* the local preference still applies; the profile just retries next time */
      });
    }
  }, [user?.email, user?.region]);

  const t = useCallback(
    (key, params) => interpolate(lookup(lang, key), params),
    [lang]
  );

  /** Plural-aware lookup: picks `key_one` / `key_other` from the count. */
  const tp = useCallback(
    (key, count, params) => {
      const suffix = count === 1 ? '_one' : '_other';
      return interpolate(lookup(lang, key + suffix), { n: count, ...params });
    },
    [lang]
  );

  /** True when the key has a reviewed string in the active language. */
  const missing = useCallback((key) => !lookup(lang, key) || lookup(lang, key) === key, [lang]);

  /**
   * Optional, on-demand translation of a free-text note. The original note is
   * never modified — the caller displays the result beside it, and can discard it.
   */
  const translateText = useCallback(async (text, to = lang) => {
    const source = (text || '').trim();
    if (!source) return null;
    const targetName = to === 'fr' ? 'Canadian French (fr-CA)' : 'English';
    const result = await base44.integrations.Core.InvokeLLM({
      prompt: `Translate the following internal business note into ${targetName}. `
        + 'Preserve names of people, companies, products, SKUs, measurements and numbers exactly as written. '
        + 'Return only the translation, with no commentary or quotation marks.\n\n'
        + source,
    });
    const trimmed = typeof result === 'string' ? result.trim() : '';
    return trimmed || null;
  }, [lang]);

  const value = useMemo(() => ({
    lang,
    setLang,
    t,
    tp,
    missing,
    translateText,
    locale: localeFor(lang),
    isFrench: lang === 'fr',
    /** French — and so any language switch at all — exists in Quebec only. */
    canUseFrench: canUseFrench(user?.region),
    supportedLangs: SUPPORTED_LANGS,
    defaultLang: DEFAULT_LANG,
    // Display formatters already bound to the active language.
    formatDate: (v, opts) => formatDate(v, lang, opts),
    formatDateTime: (v, opts) => formatDateTime(v, lang, opts),
    formatNumber: (v, opts) => formatNumber(v, lang, opts),
    formatCurrency: (v, currency, opts) => formatCurrency(v, lang, currency, opts),
    formatPercent: (v, digits) => formatPercent(v, lang, digits),
    /** Translate a stored status value for display only — never for saving. */
    statusLabel: (status) => lookup(lang, `status.${status}`),
    /**
     * Reviewed wording for a label written directly in the markup (quote builder
     * panels and quote screens). Display only — never for a stored value.
     */
    label: (s) => (lang === 'fr' ? labelFr(s) : s),
  }), [lang, setLang, t, tp, missing, translateText, user?.region]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

const FALLBACK = {
  lang: DEFAULT_LANG,
  setLang: () => {},
  t: (key) => lookup(DEFAULT_LANG, key),
  tp: (key, count) => interpolate(lookup(DEFAULT_LANG, key + (count === 1 ? '_one' : '_other')), { n: count }),
  missing: () => false,
  translateText: async () => null,
  locale: localeFor(DEFAULT_LANG),
  isFrench: false,
  canUseFrench: false,
  supportedLangs: SUPPORTED_LANGS,
  defaultLang: DEFAULT_LANG,
  formatDate: (v) => formatDate(v, DEFAULT_LANG),
  formatDateTime: (v) => formatDateTime(v, DEFAULT_LANG),
  formatNumber: (v) => formatNumber(v, DEFAULT_LANG),
  formatCurrency: (v, currency) => formatCurrency(v, DEFAULT_LANG, currency),
  formatPercent: (v, d) => formatPercent(v, DEFAULT_LANG, d),
  statusLabel: (status) => lookup(DEFAULT_LANG, `status.${status}`),
  label: (s) => s,
};

/** Never throws: screens rendered outside the provider still get English strings. */
export function useLanguage() {
  return useContext(LanguageContext) || FALLBACK;
}