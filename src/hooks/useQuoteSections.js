import { useCallback, useMemo, useState } from 'react';
import {
  normalizeSections, isMultiSection, resolveActiveSection, sectionKeyOfLine,
  linesForSection, replaceSectionLines, sectionStats, newSection, moveSection,
  duplicateSection, copyLinesToSection,
} from '@/lib/quoteSections';

/**
 * Renovation sections state for the Quote Builder.
 *
 * Keeps the per-section view of one quote's service and material lines, the
 * section list (stored sections, or the quote's implicit single section), and
 * the add/rename/reorder/duplicate/remove actions. Nothing here writes to the
 * database — the builder's save persists the sections.
 */
export default function useQuoteSections({
  quote,
  serviceItems,
  materialItems,
  setServiceItems,
  setMaterialItems,
  storedSections = [],
  renovationTypes = [],
  readOnly = false,
  markDirty,
}) {
  const [draft, setDraft] = useState(null);
  const [activeKey, setActiveKey] = useState(null);

  const quoteType = quote?.renovation_type;
  const sectionList = useMemo(
    () => draft || normalizeSections(storedSections, { renovation_type: quoteType }),
    [draft, storedSections, quoteType],
  );
  const multiSection = isMultiSection(sectionList);
  const activeReno = resolveActiveSection(sectionList, activeKey);

  const sectionServices = useMemo(
    () => linesForSection(serviceItems, activeReno?.section_key, sectionList),
    [serviceItems, activeReno?.section_key, sectionList],
  );
  const sectionMaterials = useMemo(
    () => linesForSection(materialItems, activeReno?.section_key, sectionList),
    [materialItems, activeReno?.section_key, sectionList],
  );

  const sectionStatsByKey = useMemo(() => {
    const map = {};
    sectionList.forEach((section) => {
      map[section.section_key] = sectionStats(section, serviceItems, materialItems, sectionList, quoteType);
    });
    return map;
  }, [sectionList, serviceItems, materialItems, quoteType]);

  const setSectionServices = useCallback((updater) => {
    setServiceItems((prev) => {
      const current = linesForSection(prev, activeReno?.section_key, sectionList);
      const next = typeof updater === 'function' ? updater(current) : updater;
      return replaceSectionLines(prev, activeReno?.section_key, next, sectionList);
    });
  }, [activeReno?.section_key, sectionList, setServiceItems]);

  const setSectionMaterials = useCallback((updater) => {
    setMaterialItems((prev) => {
      const current = linesForSection(prev, activeReno?.section_key, sectionList);
      const next = typeof updater === 'function' ? updater(current) : updater;
      return replaceSectionLines(prev, activeReno?.section_key, next, sectionList);
    });
  }, [activeReno?.section_key, sectionList, setMaterialItems]);

  const edit = useCallback((next) => {
    setDraft(next);
    markDirty?.();
  }, [markDirty]);

  const addSection = useCallback(() => {
    const type = activeReno?.renovation_type || renovationTypes[0] || '';
    const section = newSection(sectionList, type);
    edit([...sectionList, section]);
    setActiveKey(section.section_key);
  }, [activeReno?.renovation_type, renovationTypes, sectionList, edit]);

  const updateSection = useCallback((key, patch) => {
    edit(sectionList.map((s) => (s.section_key === key ? { ...s, ...patch } : s)));
  }, [sectionList, edit]);

  const moveSectionBy = useCallback((key, direction) => {
    edit(moveSection(sectionList, key, direction));
  }, [sectionList, edit]);

  const duplicateSectionBy = useCallback((key) => {
    const source = sectionList.find((s) => s.section_key === key);
    if (!source) return;
    const copy = duplicateSection(source, sectionList);
    edit([...sectionList, copy]);
    const copiedServices = copyLinesToSection(serviceItems, key, copy.section_key, sectionList);
    const copiedMaterials = copyLinesToSection(materialItems, key, copy.section_key, sectionList);
    if (copiedServices.length) setServiceItems((prev) => [...prev, ...copiedServices]);
    if (copiedMaterials.length) setMaterialItems((prev) => [...prev, ...copiedMaterials]);
    setActiveKey(copy.section_key);
  }, [sectionList, serviceItems, materialItems, edit, setServiceItems, setMaterialItems]);

  const removeSection = useCallback((key) => {
    if (sectionList.length < 2) return;
    const target = sectionList.find((s) => s.section_key === key);
    const label = target?.name || target?.renovation_type || 'this renovation';
    if (typeof window !== 'undefined' && !window.confirm(`Remove ${label} and its line items from this quote?`)) return;
    const remaining = sectionList.filter((s) => s.section_key !== key);
    edit(remaining);
    setServiceItems((prev) => prev.filter((l) => sectionKeyOfLine(l, sectionList) !== key));
    setMaterialItems((prev) => prev.filter((l) => sectionKeyOfLine(l, sectionList) !== key));
    if (activeKey === key) setActiveKey(remaining[0]?.section_key || null);
  }, [sectionList, activeKey, edit, setServiceItems, setMaterialItems]);

  const panelProps = {
    sections: sectionList,
    activeKey: activeReno?.section_key,
    stats: sectionStatsByKey,
    renovationTypes,
    readOnly,
    onActivate: setActiveKey,
    onAdd: addSection,
    onUpdate: updateSection,
    onMove: moveSectionBy,
    onDuplicate: duplicateSectionBy,
    onRemove: removeSection,
  };

  return {
    sectionList,
    multiSection,
    activeReno,
    sectionServices,
    sectionMaterials,
    sectionStatsByKey,
    setSectionServices,
    setSectionMaterials,
    panelProps,
  };
}