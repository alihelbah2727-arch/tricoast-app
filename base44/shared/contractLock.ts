/**
 * Contract value locking — shared logic.
 *
 * Once a quote is marked Sold or its contract is signed (whichever happens
 * first) the agreed value is snapshotted into a ContractValueLock record and
 * frozen: nothing — a later line-item save, a pricing/formula change, a status
 * change, a repeat signature event or a background automation — may recalculate
 * or overwrite it. Post-sale money moves through separately approved change
 * orders / add-ons / credits, which are tracked *beside* the original instead
 * of replacing it (Original + Approved Changes − Credits = Revised).
 *
 * Pure functions only (no SDK imports) so the same module is used by every
 * backend function that touches the locked value, and by the unit tests.
 */

export const LOCKED_STATUSES = ['Sold', 'Sold Paid in Full'];

/** Quote fields that carry the agreed contract value (snapshotted + frozen). */
export const CONTRACT_VALUE_FIELDS = [
  'service_total', 'material_total', 'management_fee', 'condo_charge',
  'subtotal', 'tax_amount', 'total',
];

/** Quote fields describing how that value was built (snapshotted as settings). */
export const CONTRACT_SETTING_FIELDS = [
  'management_fee_enabled', 'condo_charge_enabled', 'permit_enabled', 'permit_amount',
  'contingency_enabled', 'contingency_amount', 'materials_markup_pct', 'tax_rate',
  'manual_total_override',
];

export const num = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
export const money = (v) => Math.round(num(v) * 100) / 100;

export function isContractLocked(quote) {
  return !!quote && quote.contract_value_locked === true;
}

/** The agreed value block, normalized for storage/comparison. */
export function contractValueBlock(quote) {
  const out = {};
  CONTRACT_VALUE_FIELDS.forEach((f) => { out[f] = money(quote?.[f]); });
  return out;
}

export function contractSettingsBlock(quote) {
  const src = quote || {};
  const out = {};
  CONTRACT_SETTING_FIELDS.forEach((f) => { out[f] = src[f] ?? null; });
  return out;
}

/** Snapshot of the agreed scope: every priced attribute of every line. */
export function scopeSnapshot(services = [], materials = []) {
  return {
    service_lines: (services || []).map((s) => ({
      name: s.line_item_name || s.service || '',
      service_type: s.service_type || s.category || '',
      quantity: num(s.quantity ?? 1),
      unit_price: money(s.unit_price),
      total_price: money(s.total_price ?? (num(s.unit_price) * num(s.quantity ?? 1))),
      is_optional: s.is_optional === true,
    })),
    material_lines: (materials || [])
      .filter((m) => m.source !== 'AFS Archive')
      .map((m) => ({
        material: m.material || m.name || '',
        sku: m.sku || '',
        quantity: num(m.quantity ?? 1),
        unit_price: money(m.unit_price),
        material_allowance: money(m.material_allowance),
        total_allowance: money(m.total_allowance),
        source: m.source || 'N/A',
        is_optional: m.is_optional === true,
      })),
  };
}

/**
 * Canonical priced keys (name + priced attributes) for a set of line items.
 * Descriptions/notes are deliberately excluded — editing wording is not a value
 * change, editing a price/quantity/material/SKU is.
 */
export function pricedScopeKeys(services = [], materials = []) {
  const svc = (services || [])
    .filter((s) => String(s.line_item_name || s.service || s.name || '').trim() !== '')
    .map((s) => [
      s.line_item_name || s.service || s.name || '',
      s.service_type || s.category || '',
      money(s.unit_price),
      num(s.quantity ?? 1),
      s.is_optional === true ? 'opt' : 'req',
    ].join('|'));
  const mat = (materials || [])
    .filter((m) => m.source !== 'AFS Archive' && String(m.material || m.name || '').trim() !== '')
    .map((m) => [
      m.material || m.name || '',
      m.sku || '',
      money(m.unit_price),
      num(m.quantity ?? 1),
      money(m.material_allowance),
      m.is_optional === true ? 'opt' : 'req',
    ].join('|'));
  return { service: svc.sort(), material: mat.sort() };
}

/**
 * True when an incoming save changes prices, quantities, SKUs, optionality or
 * the line set itself versus the baseline (the locked scope, or the current
 * stored lines when a lock carries no scope snapshot).
 */
export function pricedScopeChanged(baseline, services, materials) {
  const a = pricedScopeKeys(
    baseline?.service_lines || baseline?.services || [],
    baseline?.material_lines || baseline?.materials || [],
  );
  const b = pricedScopeKeys(services, materials);
  return JSON.stringify(a.service) !== JSON.stringify(b.service)
    || JSON.stringify(a.material) !== JSON.stringify(b.material);
}

/** The frozen value block to re-assert on the quote (dashboards, contracts, payments). */
export function frozenValuePatch(lock) {
  const patch = {};
  CONTRACT_VALUE_FIELDS.forEach((f) => { patch[f] = money(lock?.original?.[f]); });
  return patch;
}

/**
 * Compares the quote's live value fields with the locked snapshot.
 * drifted = something overwrote the frozen value.
 */
export function valueDrift(quote, lock) {
  const locked = frozenValuePatch(lock);
  const changed = CONTRACT_VALUE_FIELDS.filter((f) => money(quote?.[f]) !== locked[f]);
  return { drifted: changed.length > 0, changed_fields: changed, patch: locked };
}

/**
 * Reconciliation used when locking (and when backfilling existing contracts):
 * the *recorded* sale values are locked as-is; the current line items and the
 * stored subtotal/tax chain are only checked, so a mismatch is flagged for
 * review instead of silently replacing the agreed total with a recalculated one.
 */
export function reconcile(quote, services = [], materials = []) {
  const notes = [];
  const serviceSum = money((services || [])
    .filter((s) => s.is_optional !== true)
    .reduce((sum, s) => sum + num(s.total_price ?? (num(s.unit_price) * num(s.quantity ?? 1))), 0));

  const chain = money(num(quote?.subtotal) + num(quote?.tax_amount));
  const chainTolerance = Math.max(1, Math.abs(num(quote?.total)) * 0.002);
  if (num(quote?.total) > 0 && Math.abs(num(quote?.total) - chain) > chainTolerance) {
    notes.push(`Recorded total ${money(quote?.total)} does not match subtotal + tax (${chain})`);
  }

  const serviceTolerance = Math.max(5, Math.abs(num(quote?.service_total)) * 0.01);
  if (serviceSum > 0 && Math.abs(serviceSum - num(quote?.service_total)) > serviceTolerance) {
    notes.push(`Service line items now total ${serviceSum} vs recorded service total ${money(quote?.service_total)}`);
  }

  const recalculated = money(serviceSum
    + num(quote?.material_total)
    + num(quote?.management_fee)
    + num(quote?.condo_charge)
    + num(quote?.contingency_amount)
    + num(quote?.permit_amount));

  const hasScope = (services || []).length > 0 || (materials || []).length > 0;
  return {
    status: notes.length ? 'mismatch_review' : (hasScope ? 'matched' : 'not_checked'),
    notes: notes.join('; '),
    recalculated_total: recalculated,
    mismatch_amount: money(num(quote?.total) - recalculated),
  };
}

/**
 * Approved changes = the job's sold child contracts (change orders / add-ons),
 * credits = the negative ones. The original is never touched: the revised value
 * is original + approved changes − credits.
 */
export function summarizeContractChanges(childQuotes = [], originalTotal = 0) {
  const live = (childQuotes || []).filter((c) => c
    && c.is_deleted !== true
    && c.status !== 'Cancelled'
    && c.status !== 'Merged');
  const sold = live.filter((c) => LOCKED_STATUSES.includes(c.status));
  const change_orders = sold.map((c) => ({
    quote_id: c.id,
    quote_number: c.quote_number || '',
    renovation_type: c.renovation_type || '',
    status: c.status,
    amount: money(c.total),
    sold_date: c.sold_date || null,
    created_date: c.created_date || null,
  }));
  const approved_changes_amount = money(change_orders
    .filter((o) => o.amount > 0)
    .reduce((s, o) => s + o.amount, 0));
  const credits_amount = money(Math.abs(change_orders
    .filter((o) => o.amount < 0)
    .reduce((s, o) => s + o.amount, 0)));
  return {
    change_orders,
    approved_changes_amount,
    credits_amount,
    revised_value: money(num(originalTotal) + approved_changes_amount - credits_amount),
  };
}

/** Whether this quote should have a lock created, and why. */
export function eligibleForLock(quote) {
  if (!quote) return { eligible: false, trigger: null };
  if (isContractLocked(quote)) return { eligible: false, trigger: null, already_locked: true };
  if (LOCKED_STATUSES.includes(quote.status)) return { eligible: true, trigger: 'sold' };
  if (String(quote.customer_signature || '').trim() !== ''
    || String(quote.customer_signature_date || '').trim() !== ''
    || String(quote.signed_contract_url || '').trim() !== '') {
    return { eligible: true, trigger: 'signed' };
  }
  return { eligible: false, trigger: null };
}

/** The immutable snapshot record for a quote. */
export function buildLockRecord({
  quote,
  services = [],
  materials = [],
  childQuotes = [],
  lockedBy = '',
  lockedByName = '',
  lockedTrigger = 'sold',
  now = new Date().toISOString(),
}) {
  const original = contractValueBlock(quote);
  const recon = reconcile(quote, services, materials);
  const changes = summarizeContractChanges(childQuotes, original.total);
  return {
    quote_id: quote.id,
    quote_number: quote.quote_number || '',
    customer_name: quote.customer_name || '',
    status_at_lock: quote.status || '',
    locked_at: now,
    locked_by: lockedBy,
    locked_by_name: lockedByName,
    locked_trigger: lockedTrigger,
    original,
    settings: contractSettingsBlock(quote),
    scope: scopeSnapshot(services, materials),
    approved_changes_amount: changes.approved_changes_amount,
    credits_amount: changes.credits_amount,
    revised_value: changes.revised_value,
    change_orders: changes.change_orders,
    reconciliation_status: recon.status,
    recalculated_total: recon.recalculated_total,
    mismatch_amount: recon.mismatch_amount,
    reconciliation_notes: recon.notes,
    corrections: [],
    correction_count: 0,
  };
}

/**
 * L20: the lock that counts for a quote is the one the quote points to
 * (Quote.contract_value_lock_id); without a pointer, the oldest. Never "whatever the
 * database lists first", which can differ between reads when a quote has extra copies.
 */
// deno-lint-ignore no-explicit-any
export function pickLock(locks: any[], quote?: any) {
  const list = (locks || []).filter(Boolean);
  if (!list.length) return null;
  const pointed = quote?.contract_value_lock_id && list.find((l: any) => l.id === quote.contract_value_lock_id);
  if (pointed) return pointed;
  return list.slice().sort((a: any, b: any) => String(a.created_date || '').localeCompare(String(b.created_date || '')) || String(a.id).localeCompare(String(b.id)))[0];
}

/**
 * C03: two runs can both see "no lock yet" and both create one. Right after creating,
 * re-read the quote's locks and keep exactly one: the oldest (created first; ties by id,
 * so every run picks the same one). A run whose own new lock lost deletes it.
 * Returns the lock that stays, to be written on the quote.
 */
// deno-lint-ignore no-explicit-any
export async function settleNewLock(base44: any, quoteId: string, mine: any) {
  const all = (await base44.asServiceRole.entities.ContractValueLock.filter({ quote_id: quoteId })) || [];
  if (!all.some((l: any) => l.id === mine.id)) all.push(mine);
  const keep = all.slice().sort((a: any, b: any) => String(a.created_date || '').localeCompare(String(b.created_date || '')) || String(a.id).localeCompare(String(b.id)))[0];
  if (keep.id !== mine.id) {
    try { await base44.asServiceRole.entities.ContractValueLock.delete(mine.id); } catch (_) { /* the other run may already have removed it */ }
  }
  return keep;
}

/** Quote flags written alongside a lock. */
export function lockFlags(lockId, trigger, at) {
  return {
    contract_value_locked: true,
    contract_value_locked_at: at,
    contract_value_lock_id: lockId,
    contract_value_lock_trigger: trigger,
  };
}

/**
 * Authorized correction: records old/new values plus who/when/why, keeps the
 * audit trail, and never erases the original (it stays in the correction log).
 */
export function applyCorrection(lock, {
  by = '',
  byName = '',
  reason = '',
  values = {},
  now = new Date().toISOString(),
}) {
  const before = { ...(lock.original || {}) };
  const after = { ...before };
  CONTRACT_VALUE_FIELDS.forEach((f) => {
    if (values[f] !== undefined && values[f] !== null && values[f] !== '') after[f] = money(values[f]);
  });
  const corrections = [...(lock.corrections || []), {
    at: now,
    by,
    by_name: byName,
    reason,
    old_values: frozenValuePatch({ original: before }),
    new_values: frozenValuePatch({ original: after }),
  }];
  return {
    ...lock,
    original: after,
    corrections,
    correction_count: corrections.length,
    reconciliation_status: lock.reconciliation_status === 'mismatch_review' ? 'matched' : lock.reconciliation_status,
  };
}