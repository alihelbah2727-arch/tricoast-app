/**
 * Builds progressively simpler search variants for a messy Canadian address so the
 * geocoder can still find it. Order: original -> no unit prefix -> no postal code ->
 * street + city only. Each variant also gets ", Canada" appended for disambiguation.
 *
 * Examples handled:
 *   "UNIT 32 2688 150 ST SURREY, BC V4P 1P1, British Columbia"
 *   "1002 1455 GEORGE ST WHITE ROCK, BC V4B 0A9, British Columbia"
 *   "1803-1710 BAYSHORE VANCOU, British Columbia"
 */
export function addressVariants(raw: string): string[] {
  const original = (raw || "").toString().trim().replace(/\s+/g, " ");
  if (!original) return [];
  const out: string[] = [];
  const add = (s: string) => {
    const v = s.trim().replace(/\s+/g, " ").replace(/\s+,/g, ",");
    if (v && !out.includes(v)) out.push(v);
  };

  add(original);

  // Canadian postal codes arrive unspaced and lowercased ("l4s1j3") from lead
  // forms; the geocoder only resolves them as "L4S 1J3".
  add(original.replace(/\b([A-Za-z]\d[A-Za-z])[ -]?(\d[A-Za-z]\d)\b/g, (_m, a, b) =>
    `${a.toUpperCase()} ${b.toUpperCase()}`));

  // Strip a leading unit designator: "UNIT 32 2688 150 ST" -> "2688 150 ST", "#12 ", "Suite 5 "
  let noUnit = original.replace(/^\s*(?:unit|suite|apt|apartment|ste|#)\s*[\w-]+[\s,]+/i, "");
  add(noUnit);
  // "1002 1455 GEORGE ST" / "1803-1710 BAYSHORE": a leading unit number followed
  // by a street number. Applied to the ORIGINAL (not noUnit) so a unit
  // designator that was already stripped doesn't cause the street number to be
  // stripped too ("UNIT 32 2688 150 ST" must keep 2688, not collapse to "150 ST").
  const noLeadingUnitNum = original.replace(/^\s*\d{1,5}[\s-]+(?=\d{1,6}\s+[A-Za-z])/, "");
  add(noLeadingUnitNum);

  const stripPostal = (s: string) => s.replace(/\b[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d\b/g, "").replace(/,\s*,/g, ",");
  add(stripPostal(original));
  add(stripPostal(noUnit));

  // Province-name suffix is redundant next to "BC"/"ON" and can confuse matching.
  const noProvinceName = (s: string) =>
    s.replace(/,\s*(British Columbia|Ontario|Alberta|Quebec|Manitoba|Saskatchewan|Nova Scotia|New Brunswick)\s*$/i, "");
  add(noProvinceName(stripPostal(noUnit)));

  // Truncated city names from imports ("VANCOU", "TORONT"): complete well-known prefixes.
  const CITY_PREFIXES: Record<string, string> = {
    VANCOU: "Vancouver", VANCO: "Vancouver", TORONT: "Toronto", TORON: "Toronto", MISSISSAU: "Mississauga",
    BRAMPTO: "Brampton", EDMONTO: "Edmonton", CALGAR: "Calgary", OTTAW: "Ottawa", HAMILTO: "Hamilton",
    SURRE: "Surrey", BURNAB: "Burnaby", RICHMON: "Richmond", MARKHA: "Markham", VAUGHA: "Vaughan",
  };
  const completed = noUnit.replace(/\b([A-Za-z]{4,})(?=\s*,|\s*$)/, (m) => CITY_PREFIXES[m.toUpperCase()] || m);
  add(completed);
  add(noProvinceName(stripPostal(completed)));

  // Always try with the country appended for the leading variants.
  const withCanada = out.slice(0, 3).map((v) => (/canada/i.test(v) ? v : `${v}, Canada`));
  for (const v of withCanada) add(v);

  return out;
}