/**
 * Customer-facing quote preview visibility rules.
 *
 * The Flooring & Wall Install group must not list the "additional …" dependency
 * lines a catalog item drags in (extra plywood, extra underlay, …). Those are
 * internal supplier add-ons, not scope the customer buys.
 *
 * Nothing here deletes, reprices or edits a line item — the ServiceLineItem
 * records stay exactly as saved; the preview simply does not render them.
 */

// The group is labelled "Flooring and Wall Install" / "Floor and Wall Install".
const FLOORING_WALL_GROUP = /^floor(ing)?\s*(and|&)\s*wall/i;

// Every wording a line item can carry, so "additional" is caught whichever
// description field the catalog stamped it into.
const descTextOf = (line) => [
  line.description,
  line.labour_description,
  line.plumbing_description,
  line.electrical_description,
  line.hvac_description,
  line.line_item_name,
  line.line_item_name_en,
  line.scope_description,
].filter(Boolean).join(' ');

export function isFlooringWallGroup(groupLabel) {
  return FLOORING_WALL_GROUP.test(String(groupLabel || '').trim());
}

/**
 * True when a line item belongs to the Flooring & Wall Install group and its
 * description mentions "additional" — such a line is hidden from the preview.
 * Pass the group label when the caller already resolved it (e.g. French rows
 * keep the English label in service_type_en).
 */
export function isHiddenFlooringAdditionalLine(line, groupLabel) {
  if (!line) return false;
  const group = groupLabel
    || line.service_type_en
    || line.category_en
    || line.service_type
    || line.category;
  if (!isFlooringWallGroup(group)) return false;
  return /additional/i.test(descTextOf(line));
}