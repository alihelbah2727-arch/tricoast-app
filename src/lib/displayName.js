/**
 * Display formatting for a person's name.
 *
 * Some consultant profiles store their name with dots or underscores between
 * the parts ("dino.waterzone", "shaldun_wilson"). Everywhere a name is shown we
 * render it with spaces instead ("Dino Waterzone"). The stored value is never
 * changed, and anything that is an email address is returned untouched, because
 * there the dot is part of the address.
 */

export function formatPersonName(name) {
  if (!name) return '';
  const raw = String(name).trim();
  if (!raw || raw.includes('@')) return raw;

  const spaced = raw.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Only title-case when the stored name carries no capital letter at all, so
  // names already written properly ("McDonald", "van der Berg") keep their case.
  return /[A-Z]/.test(spaced)
    ? spaced
    : spaced.replace(/(^|\s)([a-z])/g, (_, lead, ch) => lead + ch.toUpperCase());
}

/** First word of a display name — "Dino Waterzone" -> "Dino". */
export function firstNameOf(name) {
  return formatPersonName(name).split(' ')[0] || '';
}