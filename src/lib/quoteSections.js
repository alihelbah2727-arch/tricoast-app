/**
 * Renovation sections for a multi-renovation quote.
 *
 * A quote keeps ONE master Quote record, ONE customer and ONE sold job. A section
 * is only a labelled grouping of that quote's existing service / material line
 * items: every line carries the `section_id` it belongs to, so services, materials,
 * templates and pricing stay independent per section while the quote stays single.
 *
 * A quote with no sections (every quote built before this feature) is read as ONE
 * implicit section (`DEFAULT_SECTION_ID`) built from the quote's renovation type.
 * Line items that carry no `section_id` therefore belong to that default section,
 * which is why nothing has to be migrated and no historical contract changes.
 */

export const DEFAULT_SECTION_ID = 'default';

let seq = 0;
/** A new section identity. Unique per add so duplicating twice can never collide. */
export function newSectionId() {
  seq += 1;
  return `sec-${Date.now().toString(36)}-${seq}`;
}

/** The section a line item belongs to. Lines saved before sections existed are in the default section. */
export function sectionOf(row) {
  return row?.section_id ? String(row.section_id) : DEFAULT_SECTION_ID;
}

/** The lines of one section, in their existing order. */
export function rowsForSection(rows = [], sectionId) {
  return (Array.isArray(rows) ? rows : []).filter((r) => sectionOf(r) === sectionId);
}

/**
 * The sections a quote should show.
 *
 * - A quote with saved sections keeps them, ordered by `sort_order`.
 * - A quote with none is read as a single implicit section (legacy quote).
 * - Line items that belong to no saved section (saved before sections existed, or
 *   written by another screen) add the default section so their lines are never
 *   unreachable.
 */
export function normalizeSections(saved = [], quote = null) {
  const byId = new Map();
  (Array.isArray(saved) ? saved : []).filter(Boolean).forEach((s, i) => {
    const id = s.section_id ? String(s.section_id) : null;
    if (!id || byId.has(id)) return;
    byId.set(id, {
      section_id: id,
      record_id: s.id || null,
      renovation_type: s.renovation_type || '',
      name: s.name || '',
      sort_order: Number.isFinite(Number(s.sort_order)) ? Number(s.sort_order) : i,
    });
  });
  const list = [...byId.values()].sort((a, b) => a.sort_order - b.sort_order);
  if (!list.length) {
    return [{
      section_id: DEFAULT_SECTION_ID,
      record_id: null,
      // Empty means "follow the quote's renovation type" — a one-section quote
      // then tracks the Quote Details field instead of freezing its first value.
      renovation_type: '',
      name: '',
      sort_order: 0,
    }];
  }
  return list.map((s, i) => ({ ...s, sort_order: i }));
}

/** Adds the default section when the quote holds lines that belong to no section yet. */
export function withDefaultSection(sections = [], rows = []) {
  const list = Array.isArray(sections) ? [...sections] : [];
  const hasUnsectioned = (rows || []).some((r) => r && !r.section_id);
  if (!hasUnsectioned || list.some((s) => s.section_id === DEFAULT_SECTION_ID)) return list;
  return [...list, {
    section_id: DEFAULT_SECTION_ID,
    record_id: null,
    renovation_type: '',
    name: '',
    sort_order: list.length,
  }];
}

/** Renovation type that drives catalog filtering / pricing for a section. */
export function sectionRenoType(section, quote) {
  return section?.renovation_type || quote?.renovation_type || '';
}

/**
 * Display label per section, in the same order as `sections`.
 *
 * A customer name wins; otherwise the renovation type, suffixed `#2`, `#3` … when
 * several sections share a type, so two "3PC Bathroom" sections never look like one.
 */
export function sectionLabels(sections = []) {
  const list = Array.isArray(sections) ? sections : [];
  const totals = {};
  list.forEach((s) => { const k = s.renovation_type || ''; totals[k] = (totals[k] || 0) + 1; });
  const seen = {};
  return list.map((s) => {
    const key = s.renovation_type || '';
    const name = (s.name || '').trim();
    if (name) return name;
    if (!key) return 'Renovation';
    seen[key] = (seen[key] || 0) + 1;
    return totals[key] > 1 ? `${key} #${seen[key]}` : key;
  });
}

/**
 * Applies an editor update to ONE section's rows and leaves every other section
 * exactly as it was, in its original position.
 *
 * The scoped setter handed to the line editors is built on this, so the editors
 * keep receiving a plain array of their own section's rows while the quote keeps
 * one ordered list of all lines.
 */
export function applyToSection(rows = [], sectionId, updater, sectionName = '') {
  const list = Array.isArray(rows) ? rows : [];
  const inSection = (r) => sectionOf(r) === sectionId;
  const current = list.filter(inSection);
  const nextRaw = typeof updater === 'function' ? updater(current) : updater;
  const next = (Array.isArray(nextRaw) ? nextRaw : current).map((r) => {
    if (!r) return r;
    const stamped = r.section_id === sectionId ? { ...r } : { ...r, section_id: sectionId };
    if (sectionName) stamped.section_name = sectionName;
    return stamped;
  });
  const out = [];
  let placed = false;
  list.forEach((r) => {
    if (!inSection(r)) { out.push(r); return; }
    if (!placed) { out.push(...next); placed = true; }
  });
  if (!placed) out.push(...next);
  return out;
}

/** Removes a section's lines (used when the section itself is removed). */
export function removeSectionRows(rows = [], sectionId) {
  return (Array.isArray(rows) ? rows : []).filter((r) => sectionOf(r) !== sectionId);
}

/** Moves a section one place up (-1) or down (+1). Returns a new, re-numbered list. */
export function moveSection(sections = [], sectionId, delta) {
  const list = [...(Array.isArray(sections) ? sections : [])];
  const from = list.findIndex((s) => s.section_id === sectionId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  return list.map((s, i) => ({ ...s, sort_order: i }));
}

/**
 * The sections and line items as they should be persisted.
 *
 * Every line gets its `section_id` and a `section_name` snapshot, so a line can
 * never be saved without knowing which renovation it belongs to and documents /
 * downstream hubs can name a section without a lookup.
 *
 * `source_renovation_type` is deliberately NOT stamped here: the existing merged-
 * quote contract builders switch to grouped rendering as soon as a line carries
 * it, which would change the contract of every quote that already exists.
 */
export function prepareSectionSave(sections = [], services = [], materials = [], quote = null) {
  const list = withDefaultSection(
    (Array.isArray(sections) ? sections : []).map((s, i) => ({ ...s, sort_order: i })),
    [...(services || []), ...(materials || [])],
  );
  const safeList = list.length ? list : normalizeSections([], quote);
  // A section with no type of its own follows the quote's renovation type, which is
  // also what its label should read.
  const labels = sectionLabels(safeList.map((s) => ({ ...s, renovation_type: s.renovation_type || quote?.renovation_type || '' })));
  const labelById = new Map(safeList.map((s, i) => [s.section_id, labels[i]]));
  const stamp = (rows) => (Array.isArray(rows) ? rows : []).map((r) => {
    if (!r) return r;
    const sectionId = sectionOf(r);
    const section = safeList.find((s) => s.section_id === sectionId) || safeList[0];
    const reno = sectionRenoType(section, quote);
    const label = labelById.get(sectionId) || section?.name || reno || '';
    const stamped = { ...r, section_id: sectionId };
    if (label) stamped.section_name = label;
    return stamped;
  });
  return { sections: safeList, services: stamp(services), materials: stamp(materials) };
}

/** Duplicates a section's lines under a new section identity, with fresh row identities. */
export function duplicateSectionRows(rows = [], sectionId, newId, sectionName = '', makeKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`) {
  return rowsForSection(rows, sectionId).map((r) => {
    const copy = { ...r, section_id: newId, _key: `dup-${makeKey()}` };
    delete copy.id;
    delete copy.created_date;
    delete copy.updated_date;
    delete copy.created_by;
    delete copy.client_row_id;
    if (sectionName) copy.section_name = sectionName;
    return copy;
  });
}