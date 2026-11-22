import { sectionOf, sectionRenoType } from '@/lib/quoteSections';
import { effectiveRenoType } from '@/lib/quoteUtils';

/**
 * Renovation-type compatibility for the lines already on a quote.
 *
 * A line is judged against the renovation type of the SECTION it belongs to, not
 * the quote's own type: a second renovation on the same quote (a 4 Piece Bathroom
 * section on a 3PC Bathroom quote) is never flagged for its own lines. A line whose
 * service does not exist in the catalog is never flagged either.
 */

/** renovation_type values per trimmed service number, from the Services catalog rows. */
export function typesByServiceNumber(catalogRows = []) {
  const byNumber = new Map();
  (Array.isArray(catalogRows) ? catalogRows : []).forEach((row) => {
    const number = row?.service_number ? String(row.service_number).trim() : '';
    if (!number) return;
    if (!byNumber.has(number)) byNumber.set(number, new Set());
    byNumber.get(number).add(row.renovation_type || '');
  });
  return byNumber;
}

/** The renovation type that governs one line, from its section (or the quote). */
export function sectionScopes(sections = [], quote = null) {
  const bySection = new Map();
  (Array.isArray(sections) ? sections : []).forEach((s) => {
    if (s?.section_id) bySection.set(String(s.section_id), s);
  });
  return (line) => {
    const reno = sectionRenoType(bySection.get(sectionOf(line)), quote);
    return reno ? effectiveRenoType(reno) : '';
  };
}

const fits = (reno, scope) => !reno || reno === 'All' || reno === scope;

export function incompatibleServiceLines({ serviceItems = [], sections = [], quote = null, catalogRows = [] } = {}) {
  const byNumber = typesByServiceNumber(catalogRows);
  const scopeOf = sectionScopes(sections, quote);
  return (Array.isArray(serviceItems) ? serviceItems : []).filter((line) => {
    const number = line?.service_number ? String(line.service_number).trim() : '';
    const types = number ? byNumber.get(number) : null;
    const scope = scopeOf(line);
    if (!types || !scope) return false;
    return ![...types].some((reno) => fits(reno, scope));
  });
}

/** The lines that need review, grouped by the renovation type they fail to match. */
export function groupByRenovationType(lines = [], sections = [], quote = null) {
  const scopeOf = sectionScopes(sections, quote);
  const byType = new Map();
  (Array.isArray(lines) ? lines : []).forEach((line) => {
    const type = scopeOf(line) || quote?.renovation_type || '';
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type).push(line);
  });
  return [...byType.entries()].map(([renovationType, grouped]) => ({ renovationType, lines: grouped }));
}