/**
 * What an installer's trade scope document shows.
 *
 * Scheduling picks any combination of these when assigning a subcontractor to a
 * trade: which totals treatment to show, whether line item total amounts show,
 * and whether the General Labour scope is included. The same selection drives
 * the assignment prompt, the subcontractor's installer scope links and the
 * document an installer opens, so all three render the same treatment.
 */
export const INSTALLER_PRICING_OPTIONS = [
  {
    key: 'totals_mgmt',
    label: 'Totals & Mgmt Fee',
    hint: 'Trade totals, tax and the management fee.',
  },
  {
    key: 'totals_only',
    label: 'Totals Only',
    hint: 'Trade totals and tax only. Management fee hidden.',
  },
  {
    key: 'mgmt_only',
    label: 'Mgmt Fee Only',
    hint: 'Only the management fee is shown.',
  },
  {
    key: 'no_pricing',
    label: 'No Pricing',
    hint: 'Hides every dollar figure on the document.',
  },
  {
    key: 'line_amounts',
    label: 'Line item total amounts',
    hint: 'Shows the total amount on each line item.',
    defaultOn: true,
  },
  {
    key: 'general_labour',
    label: 'General labour',
    hint: 'Includes the General Labour scope in the document.',
  },
];

export const INSTALLER_PRICING_KEYS = INSTALLER_PRICING_OPTIONS.map(o => o.key);

/** The subcontractor's own scope documents do not offer line item total amounts. */
export const CONTRACTOR_PRICING_OPTIONS = INSTALLER_PRICING_OPTIONS.filter(o => o.key !== 'line_amounts');

/** A saved selection with line item total amounts removed (never empty). */
export function normalizeContractorPricingOptions(value) {
  const keys = normalizePricingOptions(value).filter(k => k !== 'line_amounts');
  return keys.length > 0 ? keys : ['totals_only'];
}

/** Readable summary of a selection as the subcontractor's document shows it. */
export function contractorPricingOptionsLabel(value) {
  return normalizeContractorPricingOptions(value).map(pricingOptionLabel).join(' + ');
}

/** Line amounts are on by default, alongside the totals-only treatment. */
export const DEFAULT_INSTALLER_PRICING_OPTIONS = ['totals_only', 'line_amounts'];

/**
 * The two pricing treatments a subcontractor can pick when sharing a scope with
 * one of their installers: totals only (never line-by-line amounts) or no
 * pricing at all.
 */
export const INSTALLER_SHARE_PRICING_CHOICES = [
  { key: 'totals_only', label: 'Totals only', hint: 'Trade total and tax. No line item amounts.' },
  { key: 'no_pricing', label: 'No pricing', hint: 'Hides every dollar figure on the document.' },
];

const TOTALS_TREATMENTS = ['totals_mgmt', 'totals_only', 'mgmt_only', 'no_pricing'];

/** Which of the two share choices a saved selection currently matches. */
export function sharePricingChoice(value) {
  return normalizePricingOptions(value).includes('no_pricing') ? 'no_pricing' : 'totals_only';
}

/**
 * Applies a share choice on top of the trade's pricing options, replacing only
 * its totals treatment — any other choice (General labour) survives, and line
 * item amounts are dropped so "Totals only" never shows per-line dollars.
 */
export function withSharePricingChoice(value, choice) {
  const kept = normalizePricingOptions(value).filter(k => !TOTALS_TREATMENTS.includes(k) && k !== 'line_amounts');
  return [choice === 'no_pricing' ? 'no_pricing' : 'totals_only', ...kept];
}

const LEGACY_PRICING_MODES = ['totals_mgmt', 'totals_only', 'mgmt_only', 'no_pricing'];
const DEFAULT_LEGACY_MODE = 'totals_only';

function optionsFrom(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value) return [value];
  return [];
}

/** Accepts a saved options array (or an older single mode) and returns a valid set. */
export function normalizePricingOptions(value) {
  const keys = optionsFrom(value).filter(k => INSTALLER_PRICING_KEYS.includes(k));
  const unique = Array.from(new Set(keys));
  return unique.length > 0 ? unique : [...DEFAULT_INSTALLER_PRICING_OPTIONS];
}

/** The trades' totals treatment, kept on the record for older screens. */
export function primaryPricingMode(value) {
  const keys = normalizePricingOptions(value);
  return keys.find(k => LEGACY_PRICING_MODES.includes(k)) || DEFAULT_LEGACY_MODE;
}

export function pricingOptionLabel(key) {
  return INSTALLER_PRICING_OPTIONS.find(o => o.key === key)?.label || key;
}

/** Readable summary of a saved selection, e.g. "Totals Only + Line item total amounts". */
export function pricingOptionsLabel(value) {
  return normalizePricingOptions(value).map(pricingOptionLabel).join(' + ');
}

/** buildTradeScopeHtml option set for a saved selection. */
export function scopePricingOptions(value) {
  const keys = normalizePricingOptions(value);
  const has = k => keys.includes(k);
  const noPricing = has('no_pricing');
  const totalsTreatment = has('totals_mgmt') || has('totals_only') || has('mgmt_only');
  return {
    showPrices: !noPricing && (totalsTreatment || has('line_amounts')),
    showLineAmounts: !noPricing && has('line_amounts'),
    showTotals: !noPricing && totalsTreatment,
    showMgmtFeeOnly: !noPricing && has('mgmt_only') && !has('totals_mgmt') && !has('totals_only'),
    hideMgmtFeeFromItems: noPricing || !has('totals_mgmt'),
    includeGeneralLabour: !noPricing && has('general_labour'),
  };
}