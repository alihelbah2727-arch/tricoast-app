/**
 * Permit detection for trade scope documents.
 *
 * One catalog line item — the load-bearing wall removal with an engineered LVL
 * beam — always needs a building permit, so every trade scope document that
 * carries it must say so where Scheduling and the trade can see it.
 */

const LOAD_BEARING = /load[\s-]*bearing/;
const NON_LOAD_BEARING = /non[\s-]*load[\s-]*bearing/;

const normalize = (value) => String(value || '').toLowerCase().replace(/[\u2018\u2019]/g, "'");

const escapeHtml = (value) =>
  String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const itemText = (item) =>
  normalize([item?.line_item_name, item?.description].filter(Boolean).join(' '));

export const PERMIT_MESSAGE =
  'This scope includes a load-bearing wall removal with an engineered LVL beam. A building permit is required before this work can start.';

const WALL_REMOVAL = /load[\s-]*bearing wall removal/;
const UP_TO_10 = /(^|[^0-9])10([^0-9]|$)/;
const LVL_BEAM = /(lvl|beam)/;
// The flush-beam add-ons mention the removal charge in their name but are not
// the removal itself, so they never raise the notice on their own.
const BEAM_ADDON = /additional to/;

/**
 * True for the "load bearing wall removal up to 10' with engineered LVL beam"
 * line item. Non load-bearing removals, longer spans and the flush-beam add-ons
 * never raise the notice.
 */
export function requiresPermit(item) {
  const text = itemText(item);
  if (!WALL_REMOVAL.test(text)) return false;
  if (!LOAD_BEARING.test(text) || NON_LOAD_BEARING.test(text)) return false;
  if (BEAM_ADDON.test(text)) return false;
  return UP_TO_10.test(text) && LVL_BEAM.test(text);
}

export function permitItems(items = []) {
  return (items || []).filter(requiresPermit);
}

/**
 * The permit-required alert block for a trade scope document. Empty string when
 * none of the trade's line items needs a permit.
 */
export function buildPermitNoticeHtml(items = [], trade = '') {
  const list = permitItems(items);
  if (list.length === 0) return '';

  const names = list
    .map((item) => item?.line_item_name || item?.description || '')
    .filter(Boolean)
    .map((name) => `<li>${escapeHtml(name)}</li>`)
    .join('');

  return `<div class="permit-alert">
    <div class="permit-alert-head">&#9888; Building Permit Required</div>
    <div class="permit-alert-body">
      <p>${PERMIT_MESSAGE}</p>
      ${names ? `<ul>${names}</ul>` : ''}
      <p class="permit-alert-note">Scheduling: confirm the permit is pulled before ${escapeHtml(trade)} work is scheduled to start.</p>
    </div>
  </div>`;
}