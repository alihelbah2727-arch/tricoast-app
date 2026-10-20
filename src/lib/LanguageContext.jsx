import React, { createContext, useContext, useState, useEffect } from 'react';
import { useAuth } from '@/lib/AuthContext';

const LanguageContext = createContext({ lang: 'en', t: (en, fr) => en });

export function LanguageProvider({ children }) {
  const { user } = useAuth();
  const [lang, setLang] = useState(() => localStorage.getItem('ui_lang') || 'en');

  // Sync the language preference from the authenticated user profile (already
  // fetched once by AuthContext) — no separate network request needed.
  useEffect(() => {
    if (user?.language && user.language !== lang) {
      setLang(user.language);
      localStorage.setItem('ui_lang', user.language);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.language]);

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