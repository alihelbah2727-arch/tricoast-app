import React, { createContext, useContext, useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';

const LanguageContext = createContext({ lang: 'en', t: (en, fr) => en });

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => localStorage.getItem('ui_lang') || 'en');

  useEffect(() => {
    base44.auth.me().then(u => {
      if (u?.language && u.language !== lang) {
        setLang(u.language);
        localStorage.setItem('ui_lang', u.language);
      }
    }).catch(() => {});
  }, []);

  // t(englishText, frenchText) — returns the appropriate string
  const t = (en, fr) => lang === 'fr' && fr ? fr : en;

  return (
    <LanguageContext.Provider value={{ lang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}