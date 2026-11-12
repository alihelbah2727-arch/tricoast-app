/**
 * Pricing treatments a trade scope can be shown with.
 *
 * These are the same options scheduling picks from when previewing/sending a
 * scope (Totals & Mgmt Fee, Totals Only, Mgmt Fee Only, No Pricing). Each mode
 * maps onto the option names buildTradeScopeHtml understands, so the
 * assignment prompt, the installer scope link and the document an installer
 * opens all render the same treatment.
 */
export const INSTALLER_PRICING_MODES = [
  {
    key: 'totals_mgmt',
    label: 'Totals & Mgmt Fee',
    hint: 'Trade totals, tax and the management fee. No line amounts.',
    scope: { showPrices: true, showLineAmounts: false, showTotals: true, showMgmtFeeOnly: false, hideMgmtFeeFromItems: false },
  },
  {
    key: 'totals_only',
    label: 'Totals Only',
    hint: 'Trade totals and tax only. Management fee hidden.',
    scope: { showPrices: true, showLineAmounts: false, showTotals: true, showMgmtFeeOnly: false, hideMgmtFeeFromItems: true },
  },
  {
    key: 'mgmt_only',
    label: 'Mgmt Fee Only',
    hint: 'Only the management fee is shown.',
    scope: { showPrices: false, showLineAmounts: false, showTotals: true, showMgmtFeeOnly: true, hideMgmtFeeFromItems: false },
  },
  {
    key: 'no_pricing',
    label: 'No Pricing',
    hint: 'Hides every dollar figure on the document.',
    scope: { showPrices: false, showLineAmounts: false, showTotals: false, showMgmtFeeOnly: false, hideMgmtFeeFromItems: true },
  },
];

export const DEFAULT_INSTALLER_PRICING_MODE = 'totals_only';

export const INSTALLER_PRICING_KEYS = INSTALLER_PRICING_MODES.map(m => m.key);

export function isInstallerPricingMode(value) {
  return INSTALLER_PRICING_KEYS.includes(value);
}

export function pricingModeLabel(key) {
  const mode = INSTALLER_PRICING_MODES.find(m => m.key === key);
  return mode?.label || 'Totals Only';
}

/** buildTradeScopeHtml option set for a saved pricing mode. */
export function scopePricingOptions(key) {
  const mode = INSTALLER_PRICING_MODES.find(m => m.key === key) || INSTALLER_PRICING_MODES[1];
  return { ...mode.scope };
}