import React from 'react';
import { Languages } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * English / Français selector.
 *
 * Shown to users located in Quebec and to nobody else, because French exists
 * there only: the region decides, so for everyone else there is no language to
 * switch to and the control is not rendered at all. It only changes the
 * interface language; it never changes what is stored on a quote or a document.
 */
export default function LanguageSelector({ variant = 'inline', className = '' }) {
  const { lang, setLang, t, canUseFrench } = useLanguage();

  if (!canUseFrench) return null;

  const options = [
    { value: 'en', label: t('language.english') },
    { value: 'fr', label: t('language.french') },
  ];

  const isBlock = variant === 'block';

  return (
    <div className={className} data-testid="language-selector">
      <div className={`flex items-center gap-2 ${isBlock ? 'mb-2' : ''}`}>
        <Languages className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
        <span className="text-sm font-medium">
          {isBlock ? t('profile.languageSection') : t('language.label')}
        </span>
      </div>
      <div
        role="group"
        aria-label={t('language.switchTo')}
        className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5"
      >
        {options.map((option) => {
          const active = lang === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setLang(option.value)}
              aria-pressed={active}
              data-lang={option.value}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                active
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {isBlock && (
        <p className="text-xs text-muted-foreground mt-2 max-w-md">
          {t('language.appliesTo')}
        </p>
      )}
    </div>
  );
}