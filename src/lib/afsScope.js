// Scope documents (Scope of Work PDF, print/send scope HTML, per-trade scope
// documents) carry the SERVICE scope only.
//
// An AFS add-on records its material changes as ServiceLineItems with the
// 'AFS Adjustment' category, and mirrors the original values of each changed
// material as MaterialLineItems with source 'AFS Archive'. Both therefore look
// like ordinary scope lines, but they are material changes rather than scope of
// work, so they are filtered out of every scope document. Service changes
// ('AFS Service Adjustment') stay in.
// French copies keep the English catalog values in `category_en` /
// `service_type_en`, so the exclusion must recognise both.
export const isAfsMaterialChange = (line) =>
  !!line && (
    line.category === 'AFS Adjustment' || line.service_type === 'AFS Adjustment'
    || line.category_en === 'AFS Adjustment' || line.service_type_en === 'AFS Adjustment'
  );

export const isAfsArchivedMaterial = (material) => !!material && material.source === 'AFS Archive';

export const scopeDocServices = (services = []) => (services || []).filter((s) => !isAfsMaterialChange(s));

export const scopeDocMaterials = (materials = []) => (materials || []).filter((m) => !isAfsArchivedMaterial(m));