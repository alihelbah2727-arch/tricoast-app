/**
 * Canonical installer pricing options shared by the installer scope link
 * functions. Mirrors src/lib/installerPricingModes.js — the display options
 * scheduling picks from when assigning a trade subcontractor.
 */
export const INSTALLER_PRICING_KEYS = [
  'totals_mgmt',
  'totals_only',
  'mgmt_only',
  'no_pricing',
  'line_amounts',
  'general_labour',
];

const LEGACY_PRICING_MODES = ['totals_mgmt', 'totals_only', 'mgmt_only', 'no_pricing'];

export const DEFAULT_PRICING_OPTIONS = ['totals_only', 'line_amounts'];

/** Accepts a saved options array (or an older single mode) and returns a valid set. */
export function normalizePricingOptions(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : [];
  const keys = raw.filter((k): k is string => typeof k === 'string' && INSTALLER_PRICING_KEYS.includes(k));
  const unique = Array.from(new Set(keys));
  return unique.length > 0 ? unique : [...DEFAULT_PRICING_OPTIONS];
}

/** The trades' totals treatment, kept on the record for older screens. */
export function primaryPricingMode(options: string[]): string {
  return options.find((k) => LEGACY_PRICING_MODES.includes(k)) || 'totals_only';
}

export function normalizePricingMode(value: unknown): string {
  return primaryPricingMode(normalizePricingOptions(value));
}