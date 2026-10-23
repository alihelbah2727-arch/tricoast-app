import React, { useState } from 'react';
import { Languages, Loader2, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * Translate a free-text note on demand.
 *
 * The note the user typed is NEVER overwritten: the translation appears beside
 * it, clearly marked as a reference copy, and can be dismissed. Notes stay in the
 * language they were written in — this is a reading aid, not a rewrite.
 */
export default function NoteTranslateButton({ text, className = '' }) {
  const { t, lang, translateText } = useLanguage();
  const [state, setState] = useState('idle'); // idle | loading | done | error
  const [translated, setTranslated] = useState('');
  const [showing, setShowing] = useState(true);

  const hasText = !!(text || '').trim();

  const run = async () => {
    setState('loading');
    try {
      const result = await translateText(text, lang);
      if (!result) throw new Error('empty');
      setTranslated(result);
      setShowing(true);
      setState('done');
    } catch {
      setState('error');
    }
  };

  return (
    <div className={className} data-testid="note-translate">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={run}
          disabled={!hasText || state === 'loading'}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline disabled:opacity-50 disabled:no-underline"
        >
          {state === 'loading' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Languages className="w-3.5 h-3.5" />}
          {state === 'loading' ? t('notes.translating') : t('notes.translate')}
        </button>
        {state === 'done' && (
          <button
            type="button"
            onClick={() => setShowing((v) => !v)}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="w-3 h-3" />
            {showing ? t('notes.showOriginal') : t('notes.translate')}
          </button>
        )}
      </div>

      {state === 'done' && showing && (
        <div className="mt-2 rounded-md border border-border bg-muted/40 p-2.5 text-sm whitespace-pre-wrap">
          <p className="text-[11px] text-muted-foreground mb-1">
            {t('notes.translatedLabel', { lang: lang === 'fr' ? t('language.french') : t('language.english') })}
          </p>
          {translated}
        </div>
      )}

      {state === 'error' && (
        <p className="mt-1.5 text-xs text-destructive">{t('notes.translateFailed')}</p>
      )}
    </div>
  );
}