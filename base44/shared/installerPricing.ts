/**
 * Canonical installer pricing modes shared by the installer scope link
 * function. Mirrors src/lib/installerPricingModes.js — the four treatments
 * scheduling picks from when assigning a trade subcontractor.
 */
export const INSTALLER_PRICING_KEYS = ['totals_mgmt', 'totals_only', 'mgmt_only', 'no_pricing'];

export const DEFAULT_INSTALLER_PRICING = 'totals_only';

export function normalizePricingMode(value: unknown): string {
  const key = typeof value === 'string' ? value : '';
  return INSTALLER_PRICING_KEYS.includes(key) ? key : DEFAULT_INSTALLER_PRICING;
}