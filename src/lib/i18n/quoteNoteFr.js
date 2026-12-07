// The app writes a few quote notes itself, in English, when it creates a quote
// (for example "Created from lead #701765449." from createQuoteFromLead).
// Those notes are data, so they are never rewritten — they are only shown in
// the reader's language wherever a note is displayed.

const PATTERNS = [
  [/^Created from lead (#\S+?)\.?$/i, 'Créé à partir du prospect $1.'],
  [/^Created from lead details\.?$/i, 'Créé à partir des détails du prospect.'],
];

/**
 * Display a quote note in French for a French interface. Notes the app did not
 * generate itself (anything a person typed) are returned untouched.
 */
export function localizeQuoteNote(note, isFrench) {
  if (!note || !isFrench) return note;
  const text = String(note).trim();
  for (const [pattern, french] of PATTERNS) {
    if (pattern.test(text)) return text.replace(pattern, french);
  }
  return note;
}