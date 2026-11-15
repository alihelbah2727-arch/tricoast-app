/**
 * Multi-renovation sections for the Quote Builder.
 *
 * A quote keeps ONE Quote record, one contract and one sold job. A "section" is
 * only a grouping of that quote's own service and material lines: each line
 * carries `section_id` = the section's `section_key`.
 *
 * Single-renovation (legacy) quotes have no QuoteRenovationSection records at
 * all. They are presented as one implicit section (LEGACY_SECTION_KEY) and their
 * lines are left without a section_id — so their stored shape, their totals and
 * every historical sold contract stay exactly as they were.
 */

export const LEGACY_SECTION_KEY = 'default';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v) => String(v ?? '').trim();

/**
 * Normalizes stored section records into the working list the builder renders.
 * Falls back to one implicit section (the quote's own renovation type) when the
 * quote has no section records.
 */
export function normalizeSections(storedSections = [], quote = {}) {
  const stored = (storedSections || [])
    .filter(Boolean)
    .slice()
    .sort((a, b) => num(a.sort_order) - num(b.sort_order));

  if (!stored.length) {
    const type = str(quote.renovation_type);
    return [{
      id: null,
      section_key: LEGACY_SECTION_KEY,
      renovation_type: type,
      name: type,
      sort_order: 0,
      is_legacy: true,
    }];
  }

  const seen = new Set();
  return stored.map((s, idx) => {
    let key = str(s.section_key) || `section-${idx + 1}`;
    while (seen.has(key)) key = `${key}-${idx + 1}`;
    seen.add(key);
    const type = str(s.renovation_type) || str(quote.renovation_type);
    return {
      id: s.id || null,
      section_key: key,
      renovation_type: type,
      name: str(s.name) || type,
      sort_order: idx,
    };
  });
}

export function isMultiSection(sections = []) {
  return (sections || []).length > 1;
}

export function resolveActiveSection(sections = [], activeKey) {
  const list = sections || [];
  return list.find((s) => s.section_key === activeKey) || list[0] || null;
}

/** The section a line belongs to. Lines with no (or a stale) section_id belong
 * to the first section, which is what keeps legacy quotes working untouched. */
export function sectionKeyOfLine(line, sections = []) {
  const list = sections || [];
  const key = str(line?.section_id);
  if (key && list.some((s) => s.section_key === key)) return key;
  return list[0]?.section_key || LEGACY_SECTION_KEY;
}

export function linesForSection(lines = [], sectionKey, sections = []) {
  return (lines || []).filter((l) => sectionKeyOfLine(l, sections) === sectionKey);
}

/**
 * Replaces one section's lines inside the whole line list. On a multi-section
 * quote every written line is stamped with its section_key so the association
 * survives the save; a single-section quote is left unstamped (legacy shape).
 */
export function replaceSectionLines(allLines = [], sectionKey, nextLines = [], sections = []) {
  const multi = isMultiSection(sections);
  const others = (allLines || []).filter((l) => sectionKeyOfLine(l, sections) !== sectionKey);
  const stamped = (nextLines || []).map((l) => (multi ? { ...l, section_id: sectionKey } : l));
  return [...others, ...stamped];
}

/** Stamp every line with its resolved section — used right before a save. */
export function stampSectionIds(lines = [], sections = []) {
  if (!isMultiSection(sections)) return lines || [];
  return (lines || []).map((l) => ({ ...l, section_id: sectionKeyOfLine(l, sections) }));
}

/** Display label: consultant name, else type; "#N" only when the same type repeats. */
export function sectionLabel(section, sections = []) {
  if (!section) return '';
  const list = sections || [];
  const type = str(section.renovation_type);
  const name = str(section.name);
  const base = name && name !== type ? name : (type || 'Renovation');
  if (!type || base !== type) return base;
  const sameType = list.filter((s) => str(s.renovation_type) === type);
  if (sameType.length < 2) return base;
  const index = sameType.findIndex((s) => s.section_key === section.section_key) + 1;
  return `${base} #${index}`;
}

/**
 * Section money, calculated from the persisted line rows themselves (never from
 * cached totals). Mirrors calculateQuoteTotals' line-level rules: optional lines
 * are excluded, material markup follows the section's renovation type (Tile
 * Install carries none) and negative credit lines are refunded at raw cost.
 * Quote-level fees, permit, condo charge, contingency and tax stay on the quote
 * and are not allocated per section.
 */
export function computeSectionTotals(services = [], materials = [], sectionType = '', quoteType = '') {
  const billableServices = (services || []).filter((s) => !s.is_optional);
  const serviceTotal = billableServices.reduce((sum, s) => sum + num(s.total_price), 0);

  const isAfsAddon = quoteType === 'AFS Add-on';
  const billableMaterials = isAfsAddon ? [] : (materials || []).filter((m) => !m.is_optional);
  const markupMultiplier = sectionType === 'Tile Install' ? 1 : 1.55;

  let raw = 0;
  let credit = 0;
  billableMaterials.forEach((m) => {
    const qty = num(m.quantity) || 1;
    const unitPrice = num(m.unit_price);
    if (unitPrice < 0) { credit += unitPrice * qty; return; }
    const unit = unitPrice > 0 ? unitPrice : num(m.material_allowance);
    if (unit < 0) credit += unit * qty;
    else raw += unit * qty;
  });

  const materialTotal = raw * markupMultiplier + credit;
  return {
    serviceTotal,
    materialTotal,
    subtotal: serviceTotal + materialTotal,
    lineCount: billableServices.length + billableMaterials.length,
  };
}

/** Header stats for one section card. */
export function sectionStats(section, serviceItems = [], materialItems = [], sections = [], quoteType = '') {
  return computeSectionTotals(
    linesForSection(serviceItems, section?.section_key, sections),
    linesForSection(materialItems, section?.section_key, sections),
    section?.renovation_type,
    quoteType,
  );
}

/**
 * Validation applied before a quote saves/sells: every section needs a type,
 * and on a multi-renovation quote no section may be left empty (an empty
 * section would print an empty scope block on the contract).
 */
export function validateQuoteSections(sections = [], serviceItems = [], materialItems = []) {
  const list = sections || [];
  const errors = [];
  if (!list.length) return errors;
  if (list.some((s) => !str(s.renovation_type))) {
    errors.push('Every renovation section needs a renovation type');
  }
  if (isMultiSection(list)) {
    const empty = list.filter((s) => {
      const key = s.section_key;
      const hasService = (serviceItems || []).some((l) => sectionKeyOfLine(l, list) === key && str(l.line_item_name));
      const hasMaterial = (materialItems || []).some((l) => sectionKeyOfLine(l, list) === key && str(l.material));
      return !hasService && !hasMaterial;
    });
    if (empty.length) {
      errors.push(`Each renovation section needs at least one line item (empty: ${empty.map((s) => sectionLabel(s, list)).join(', ')})`);
    }
  }
  return errors;
}

export function newSection(sections = [], renovationType = '') {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id: null,
    section_key: `sec-${stamp}`,
    renovation_type: renovationType,
    name: '',
    sort_order: (sections || []).length,
  };
}

export function moveSection(sections = [], sectionKey, direction) {
  const list = [...(sections || [])];
  const index = list.findIndex((s) => s.section_key === sectionKey);
  const target = index + (direction === 'up' ? -1 : 1);
  if (index < 0 || target < 0 || target >= list.length) return list;
  const [item] = list.splice(index, 1);
  list.splice(target, 0, item);
  return list.map((s, i) => ({ ...s, sort_order: i }));
}

export function duplicateSection(section, sections = []) {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    ...section,
    id: null,
    section_key: `sec-${stamp}`,
    name: section?.name ? `${section.name} (copy)` : '',
    sort_order: (sections || []).length,
  };
}

/** Copies one section's lines onto a new section with fresh row identities. */
export function copyLinesToSection(lines = [], fromKey, toKey, sections = []) {
  const stamp = Date.now();
  return (lines || [])
    .filter((l) => sectionKeyOfLine(l, sections) === fromKey)
    .map((l, idx) => {
      const { id, ...rest } = l;
      const cid = `${toKey}-${stamp}-${idx}`;
      return { ...rest, section_id: toKey, client_row_id: cid, _key: cid, sort_order: idx };
    });
}

/**
 * Idempotent section persistence: matches stored sections by record id or by
 * section_key, updates what exists, creates what's new and removes what the
 * builder no longer lists. A single implicit (legacy) section writes nothing.
 */
export async function persistQuoteSections(client, quoteId, sections = [], storedSections = []) {
  if (!client || !quoteId || quoteId === 'new') return;
  const list = sections || [];
  let stored = (storedSections || []).filter(Boolean);
  const isImplicitLegacy = list.length === 1 && list[0].is_legacy && !stored.length;
  if (!list.length || isImplicitLegacy) return;

  // A save can run before the sections it just wrote have come back from a
  // refetch (an autosave straight after a first save). Matching against a stale
  // list would create the same section twice, so read the quote's sections once
  // whenever a section has no record id yet.
  const unconfirmed = list.some((s) => !s.id && !stored.some((r) => str(r.section_key) === s.section_key));
  if (unconfirmed) {
    try {
      stored = (await client.entities.QuoteRenovationSection.filter({ quote_id: quoteId })) || [];
    } catch {
      // keep the list we already have
    }
  }

  const storedByKey = new Map(stored.map((s) => [str(s.section_key), s]));
  for (let i = 0; i < list.length; i += 1) {
    const section = list[i];
    const payload = {
      quote_id: quoteId,
      section_key: section.section_key,
      renovation_type: str(section.renovation_type),
      name: str(section.name),
      sort_order: i,
    };
    const existing = (section.id && stored.find((s) => s.id === section.id)) || storedByKey.get(section.section_key);
    if (existing) {
      await client.entities.QuoteRenovationSection.update(existing.id, payload);
    } else {
      await client.entities.QuoteRenovationSection.create(payload);
    }
  }

  const keep = new Set(list.map((s) => s.section_key));
  const removed = stored.filter((s) => !keep.has(str(s.section_key)));
  await Promise.all(removed.map((s) => client.entities.QuoteRenovationSection.delete(s.id).catch(() => {})));
}