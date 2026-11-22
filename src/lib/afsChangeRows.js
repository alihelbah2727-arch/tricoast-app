// AFS (add-on / change-order) change-row helpers, shared by the AFS contract
// and the customer-facing quote link so both present the change lines the same
// way: removed items first in red, then added items in green, then any other
// price/detail adjustments in neutral text.

export const AFS_REMOVAL_COLOR = '#DC2626';
export const AFS_ADDITION_COLOR = '#059669';
export const AFS_NEUTRAL_COLOR = '#1f2937';

export const isAfsRemovalRow = (s) =>
  /^Removed after signing|^Removed service/.test((s?.line_item_name || ''));

export const isAfsAdditionRow = (s) =>
  /^Added after signing|^Added service/.test((s?.line_item_name || ''));

export const afsSortChangeRows = (rows) => [...(rows || [])].sort((a, b) => {
  const ra = isAfsRemovalRow(a), rb = isAfsRemovalRow(b);
  if (ra !== rb) return ra ? -1 : 1;
  const aa = isAfsAdditionRow(a), ab = isAfsAdditionRow(b);
  if (aa !== ab) return aa ? -1 : 1;
  return 0;
});

export const afsRowColor = (s) => (
  isAfsRemovalRow(s) ? AFS_REMOVAL_COLOR : (isAfsAdditionRow(s) ? AFS_ADDITION_COLOR : AFS_NEUTRAL_COLOR)
);

// Customer-facing wording should not include the phrase "after signing".
export const stripAfterSigning = (str) =>
  (str || '').replace(/\s*after signing\s*/gi, ' ').replace(/\s{2,}/g, ' ').trim();

// A service line's wording is whatever was customized in the AFS configurator.
// The change row keeps the original catalog name in line_item_name, so the
// customized description replaces it whenever one was saved.
export const afsServiceRowTitle = (s) => {
  const custom = (s?.description || '').split(' || ')[0].trim();
  return custom || s?.line_item_name || '';
};

// The AFS configurator writes a change line's description as
// "<note> (SKU: <sku>) · <basis> || <material description>".
export const splitAfsLineDescription = (s) => {
  const parts = (s?.description || '').split(' || ');
  const mainDesc = parts[0] || '';
  const matDesc = (parts[1] || '').trim();
  const skuMatch = mainDesc.match(/\(SKU:\s*([^)]+)\)/i);
  const rawSku = skuMatch ? skuMatch[1].trim() : '';
  return { mainDesc, matDesc, sku: /^n\/a$/i.test(rawSku) ? '' : rawSku };
};