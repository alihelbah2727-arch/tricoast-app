import { base44 } from '@/api/base44Client';

/**
 * Persists a quote's renovation sections.
 *
 * Idempotent by `section_id`: a section already stored is updated in place (it
 * keeps its record id and its line items keep pointing at it), a new one is
 * created, and a section the editor removed is deleted. Re-running a save — a
 * retry, an auto-save, a double click — can therefore never create a second copy
 * of a section.
 */
export async function syncQuoteSections({ quoteId, sections = [], existing = [] }) {
  const bySectionId = new Map(
    (existing || []).filter((s) => s?.section_id).map((s) => [String(s.section_id), s]),
  );

  for (let i = 0; i < sections.length; i += 1) {
    const section = sections[i];
    const payload = {
      quote_id: quoteId,
      section_id: section.section_id,
      renovation_type: section.renovation_type || '',
      name: section.name || '',
      sort_order: i,
      is_collapsed: !!section.is_collapsed,
    };
    const found = bySectionId.get(section.section_id);
    if (found) {
      await base44.entities.QuoteSection.update(found.id, payload);
    } else {
      await base44.entities.QuoteSection.create(payload);
    }
  }

  const kept = new Set(sections.map((s) => s.section_id));
  await Promise.all(
    (existing || [])
      .filter((s) => s?.id && !kept.has(String(s.section_id)))
      .map((s) => base44.entities.QuoteSection.delete(s.id).catch(() => {})),
  );
}