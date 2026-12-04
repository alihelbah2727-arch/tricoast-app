const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

// The baseline an AFS change order measures its difference against.
//
// A parent line that already carries a price after signing (price_per_unit_sold)
// was repriced by an earlier, already-sold AFS change order, so that agreed
// price — not the pre-AFS retail — is what the customer is contracted to today,
// and it is this change order's starting point. Without advancing the baseline a
// brand-new add-on re-billed the previous change order's deltas as fresh charges.
// A row added inside this change order, and an AFS Archive row (which keeps its
// own frozen baseline), never advance.
export function afsBaseline(row = {}) {
  const quantity = num(row.quantity) || 1;
  // When the source row stored no retail / allowance total, derive it from the
  // qty × effective unit price so the baseline is still correct.
  const effectiveUnit = num(row.unit_price) > 0 ? num(row.unit_price) : num(row.material_allowance);
  const retail = num(row.retail) > 0 ? num(row.retail) : (effectiveUnit > 0 ? quantity * effectiveUnit : 0);
  const totalAllowance = num(row.total_allowance) > 0 ? num(row.total_allowance) : quantity * num(row.material_allowance);

  const priorAfsTotal = (!row.isArchiveRow && row.isParent) ? num(row.price_per_unit_sold) * quantity : 0;

  return {
    quantity,
    retail: priorAfsTotal > 0 ? priorAfsTotal : retail,
    total_allowance: priorAfsTotal > 0 ? priorAfsTotal : totalAllowance,
  };
}