import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { usableQuoteRecord } from '@/lib/quoteLoad';
import {
  DEFAULT_SECTION_ID,
  normalizeSections,
  withDefaultSection,
  rowsForSection,
  sectionLabels,
  sectionRenoType,
  applyToSection,
  removeSectionRows,
  moveSection,
  duplicateSectionRows,
  newSectionId,
} from '@/lib/quoteSections';

/**
 * Renovation sections for the Quote Builder.
 *
 * Keeps one master quote while letting its scope be split into renovation
 * sections (Main Bathroom, Ensuite Bathroom, Kitchen, …). Every service and
 * material editor is handed ONLY the active section's rows plus a scoped setter,
 * so an edit can never leak into another section — while the quote keeps a single
 * ordered list of all its lines.
 */
export default function useQuoteSections({
  id,
  isNew,
  existingQuote,
  existingSections = [],
  existingSectionsReady = false,
  quote,
  serviceItems = [],
  materialItems = [],
  setServiceItems,
  setMaterialItems,
  markDirty,
}) {
  const [savedSections, setSavedSections] = useState([]);
  const [activeId, setActiveId] = useState(DEFAULT_SECTION_ID);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const initialized = useRef(false);

  // A different quote starts from its own sections, never the previous quote's.
  useEffect(() => {
    initialized.current = false;
    setSavedSections([]);
    setActiveId(DEFAULT_SECTION_ID);
  }, [id]);

  useEffect(() => {
    if (isNew || initialized.current || !existingSectionsReady) return;
    const loadedQuote = usableQuoteRecord(existingQuote);
    if (!loadedQuote) return;
    initialized.current = true;
    const list = normalizeSections(existingSections, loadedQuote);
    setSavedSections(list);
    setActiveId(list[0]?.section_id || DEFAULT_SECTION_ID);
  }, [isNew, existingSections, existingSectionsReady, existingQuote]);

  const sectionList = useMemo(() => {
    const list = withDefaultSection(savedSections, [...serviceItems, ...materialItems]);
    // A quote with nothing saved yet (a new quote, or a legacy quote whose sections
    // are still loading) still shows its one implicit section.
    return list.length ? list : normalizeSections([], quote);
  }, [savedSections, serviceItems, materialItems, quote]);
  // A section with no type of its own follows the quote's renovation type — that is
  // also what its label should read (one implicit section on a single-reno quote).
  const labels = useMemo(
    () => sectionLabels(sectionList.map((s) => ({ ...s, renovation_type: s.renovation_type || quote?.renovation_type || '' }))),
    [sectionList, quote],
  );
  const activeSection = useMemo(
    () => sectionList.find((s) => s.section_id === activeId) || sectionList[0] || null,
    [sectionList, activeId],
  );
  const activeSectionIndex = sectionList.findIndex((s) => s.section_id === activeSection?.section_id);
  const activeLabel = labels[activeSectionIndex] || 'Renovation';
  const activeRenoType = sectionRenoType(activeSection, quote);
  const activeSectionId = activeSection?.section_id || DEFAULT_SECTION_ID;

  const sectionServices = useMemo(() => rowsForSection(serviceItems, activeSectionId), [serviceItems, activeSectionId]);
  const sectionMaterials = useMemo(() => rowsForSection(materialItems, activeSectionId), [materialItems, activeSectionId]);

  const setSectionServices = useCallback((updater) => {
    setServiceItems((prev) => applyToSection(prev, activeSectionId, updater, activeLabel));
  }, [setServiceItems, activeSectionId, activeLabel]);

  const setSectionMaterials = useCallback((updater) => {
    setMaterialItems((prev) => applyToSection(prev, activeSectionId, updater, activeLabel));
  }, [setMaterialItems, activeSectionId, activeLabel]);

  const commit = useCallback((next) => {
    setSavedSections((next || []).map((s, i) => ({ ...s, sort_order: i })));
    if (markDirty) markDirty();
  }, [markDirty]);

  const addSection = useCallback(({ renovation_type, name }) => {
    const sectionId = newSectionId();
    commit([...sectionList, { section_id: sectionId, record_id: null, renovation_type, name, sort_order: sectionList.length }]);
    setActiveId(sectionId);
  }, [commit, sectionList]);

  const renameSection = useCallback((updated) => {
    commit(sectionList.map((s) => (s.section_id === updated.section_id ? { ...s, name: updated.name } : s)));
  }, [commit, sectionList]);

  const moveSectionTo = useCallback((sectionId, delta) => {
    commit(moveSection(sectionList, sectionId, delta));
  }, [commit, sectionList]);

  // Collapse state is a view preference — it must not mark the quote as edited.
  const toggleSection = useCallback((section) => {
    setSavedSections((prev) => {
      // A quote with nothing saved yet has no stored section to collapse — collapsing
      // the implicit one must still work on screen.
      const base = prev.length ? prev : sectionList;
      return base.map((s) => (s.section_id === section.section_id ? { ...s, is_collapsed: !section.is_collapsed } : s));
    });
  }, [sectionList]);

  const duplicateSection = useCallback((section) => {
    const index = sectionList.findIndex((s) => s.section_id === section.section_id);
    const newId = newSectionId();
    const name = section.name?.trim() ? `${section.name.trim()} copy` : '';
    const copy = { section_id: newId, record_id: null, renovation_type: section.renovation_type, name, is_collapsed: false };
    commit([...sectionList.slice(0, index + 1), copy, ...sectionList.slice(index + 1)]);
    const duplicatedServices = duplicateSectionRows(serviceItems, section.section_id, newId, name);
    const duplicatedMaterials = duplicateSectionRows(materialItems, section.section_id, newId, name);
    if (duplicatedServices.length) setServiceItems((prev) => [...prev, ...duplicatedServices]);
    if (duplicatedMaterials.length) setMaterialItems((prev) => [...prev, ...duplicatedMaterials]);
    setActiveId(newId);
    const copied = duplicatedServices.length + duplicatedMaterials.length;
    toast.success(copied ? `Section duplicated with ${copied} line${copied === 1 ? '' : 's'}` : 'Section duplicated');
  }, [commit, sectionList, serviceItems, materialItems, setServiceItems, setMaterialItems]);

  const removeSection = useCallback((section) => {
    if (sectionList.length <= 1) {
      toast.error('A quote keeps at least one renovation section. Remove its lines instead.');
      return;
    }
    const remaining = sectionList.filter((s) => s.section_id !== section.section_id);
    commit(remaining);
    setServiceItems((prev) => removeSectionRows(prev, section.section_id));
    setMaterialItems((prev) => removeSectionRows(prev, section.section_id));
    if (activeSectionId === section.section_id) setActiveId(remaining[0]?.section_id || DEFAULT_SECTION_ID);
  }, [commit, sectionList, setServiceItems, setMaterialItems, activeSectionId]);

  return {
    sectionList,
    labels,
    activeSection,
    activeSectionId,
    activeLabel,
    activeRenoType,
    sectionServices,
    sectionMaterials,
    setSectionServices,
    setSectionMaterials,
    setActiveId,
    addSection,
    renameSection,
    moveSectionTo,
    toggleSection,
    duplicateSection,
    removeSection,
    showAddDialog,
    setShowAddDialog,
  };
}