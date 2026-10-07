// Strips a trailing backend service-number annotation (e.g. " (#10.10.10)")
// that createAfsAddon appends to AFS Service Adjustment descriptions, so the
// AFS contract and configurator never surface the internal service number.
// Only removes a trailing "(#<digits and dots/dashes>)"; any other "(#...)"
// content is left untouched.
export function stripServiceNumber(str) {
  if (!str) return str;
  return String(str).replace(/\s*\(#[\d][\d.\-]*\)\s*$/, '').trim();
}

export default stripServiceNumber;