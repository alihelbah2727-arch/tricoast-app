// Collapse case/whitespace-variant labels into a single canonical option.
// e.g. "Add ons / custom finishes" and "Add ons / Custom Finishes" become one
// entry. First-seen wins ties, but a title-cased variant (first char uppercase)
// is preferred for display when a later one appears.
// Pure display helper — does not mutate source records.
export function dedupeLabels(labels) {
  const map = new Map();
  for (const raw of labels) {
    if (!raw) continue;
    const trimmed = String(raw).trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase().replace(/\s+/g, ' ');
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      if (/^[A-Z]/.test(trimmed) && !/^[A-Z]/.test(existing.label)) {
        existing.label = trimmed;
      }
    } else {
      map.set(key, { label: trimmed, count: 1 });
    }
  }
  return [...map.values()].map(e => e.label);
}