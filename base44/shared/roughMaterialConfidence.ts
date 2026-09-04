// Shared confidence + validation logic for the Rough Materials Advisor.
// Imported by saveRoughMaterials (to grade & flag items at save time) and by
// validateRoughMaterials (to render the pre-save / summary rule checklist).

export type Confidence = "high" | "medium" | "low";

// Derive a confidence grade from the data signals on a material row. Used as a
// backstop when the advisor does not set an explicit `confidence` field.
export function deriveConfidence(m: any): { confidence: Confidence; reason: string } {
  const notes = String(m?.notes || "").toUpperCase();
  const price = Number(m?.unit_price) || 0;
  const sku = String(m?.sku || "").trim();
  const qty = (Number(m?.store_qty) || 0) + (Number(m?.shop_qty) || 0);
  const guessed = /GUESS|INFERRED|PHOTO|ASSUMED|ESTIMAT|UNVERIFIED|SKU REQUIRED|PRICE NOT FOUND/.test(notes);

  // Low confidence: the product itself is not reliably identified (guessed /
  // inferred / missing SKU). A correct SKU means the product is known, so a
  // missing price or quantity alone never drops an item below "medium".
  if (guessed || !sku) {
    const r: string[] = [];
    if (!sku) r.push("missing SKU");
    if (guessed) r.push("inferred/guessed (see notes)");
    return { confidence: "low", reason: r.join(" · ") || "product not reliably identified" };
  }
  // SKU present → at least medium. High requires a price AND a quantity.
  const r: string[] = [];
  if (price <= 0) r.push("missing price");
  if (qty <= 0) r.push("quantity not set");
  if (r.length > 0) return { confidence: "medium", reason: r.join(" · ") };
  return { confidence: "high", reason: "" };
}

// Resolve the effective confidence for a row. Always re-derives from the row's
// data so display, validation, and routing stay consistent regardless of any
// stale `confidence` value snapshotted at save time.
export function itemConfidence(m: any): Confidence {
  return deriveConfidence(m).confidence;
}

export function validateRoughMaterialsList(materials: any[], reno: string) {
  const descs = materials.map((m) => String(m?.description || "").toLowerCase());
  const re = (p: RegExp) => descs.some((d) => p.test(d));
  const rules: { id: string; label: string; status: "pass" | "warn" | "fail"; detail: string }[] = [];

  // 1. Bathroom system mix (plumbing + electrical + waterproofing/tile)
  if (/bath|tub|shower/i.test(reno)) {
    const hasPlumb = re(/pex|pipe|valve|trap|supply|faucet|elbow|tee|connector|drain|shower valve/);
    const hasElec = re(/wire|cable|romex|outlet|receptacle|switch|conduit|junction|gfi|gfci|light|fan/);
    const hasWater = re(/membrane|kerdi|ditra|waterproof|vapour|vapor|thinset|mortar|tile|backer|cement board|densshield|grout/);
    const missing = [!hasPlumb && "plumbing", !hasElec && "electrical", !hasWater && "waterproofing/tile"].filter(Boolean) as string[];
    rules.push({
      id: "bathroom_systems",
      label: "Bathroom system mix (plumbing + electrical + waterproofing)",
      status: missing.length === 0 ? "pass" : missing.length >= 2 ? "fail" : "warn",
      detail: missing.length ? `Missing: ${missing.join(", ")}` : "All three systems present.",
    });
  }

  // 2. DensShield / cement board fasteners
  if (re(/densshield|cement board|backer|hardie/)) {
    const hasFast = re(/screw|fastener|nail|alkaline|cement board screw|backer screw/);
    rules.push({
      id: "densshield_fasteners",
      label: "Cement board / DensShield fasteners",
      status: hasFast ? "pass" : "fail",
      detail: hasFast ? "Compatible fasteners present." : "Cement board present but no compatible fasteners (screws/nails) found.",
    });
  }

  // 3. Grout vs tile surface
  if (re(/grout/)) {
    const hasTile = re(/tile|mosaic|porcelain|ceramic/);
    let detail = hasTile ? "Grout paired with tile." : "Grout present but no tile line found.";
    let status: "pass" | "warn" | "fail" = hasTile ? "pass" : "fail";
    if (hasTile && re(/sanded/)) {
      detail += " Sanded grout selected — confirm joint width > 1/8″.";
      status = "warn";
    }
    rules.push({ id: "grout_vs_surface", label: "Grout type vs tile surface", status, detail });
  }

  // 4. Vapour barrier justification
  if (re(/vapour barrier|vapor barrier|poly|6mil|6 mil/)) {
    const justified = /bath|tub|shower|basement/i.test(reno) || re(/insulation|batting|roxul|fibreglass|fiberglass|spray foam|mineral wool/);
    rules.push({
      id: "vapour_barrier_justified",
      label: "Vapour barrier justification",
      status: justified ? "pass" : "warn",
      detail: justified ? "Vapour barrier justified for wet area / exterior." : "Vapour barrier present without clear wet-area or insulation context — confirm it is needed.",
    });
  }

  // 5. Pricing coverage
  const noPrice = materials.filter((m) => !Number(m?.unit_price) || Number(m?.unit_price) <= 0);
  rules.push({
    id: "missing_pricing",
    label: "All items priced",
    status: noPrice.length === 0 ? "pass" : noPrice.length > 2 ? "fail" : "warn",
    detail: noPrice.length ? `${noPrice.length} item(s) missing unit price.` : "Every item has a unit price.",
  });

  // 6. SKU coverage
  const noSku = materials.filter((m) => !String(m?.sku || "").trim());
  rules.push({
    id: "missing_sku",
    label: "All items have a SKU",
    status: noSku.length === 0 ? "pass" : noSku.length > 3 ? "warn" : "pass",
    detail: noSku.length ? `${noSku.length} item(s) missing SKU.` : "All items have a SKU.",
  });

  // Confidence tally
  let low = 0, med = 0, high = 0;
  materials.forEach((m) => {
    const c = itemConfidence(m);
    if (c === "low") low++; else if (c === "medium") med++; else high++;
  });

  const overall = rules.some((r) => r.status === "fail") ? "fail" : rules.some((r) => r.status === "warn") ? "warn" : "pass";

  return { rules, overall, lowConfidenceCount: low, mediumConfidenceCount: med, highConfidenceCount: high };
}