// Readiness blockers for the Scheduling Status card.
// Every entry is a concrete reason scheduling cannot book this job yet, derived
// from data the Scheduling hub already loaded. Scope changes and contractor
// acceptance are deliberately NOT listed here — they surface once, in the
// Scope Changed banner and the Scheduling Conflicts alert.

const isPoSent = (m, poSentByOrderId) =>
  !!(m.po_sent_date || (m.material_order_id && poSentByOrderId[m.material_order_id]));

export function getReadinessBlockers(q, materials = [], poSentByOrderId = {}) {
  const blockers = [];

  // ── Trades booked without a contractor on the quote ───────────────────────
  const tc = q.trade_contractors || {};
  const dates = q.trade_start_dates || {};
  const bookedTrades = Object.keys(dates).filter(k => {
    const v = dates[k];
    return !!v && (typeof v === 'object' ? !!v.date : true);
  });
  const unassigned = bookedTrades.filter(k => !tc[k]);
  if (unassigned.length > 0) {
    blockers.push({
      key: 'unassigned_trades',
      label: `${unassigned.length} booked trade${unassigned.length !== 1 ? 's' : ''} without a contractor`,
      detail: `Assign a contractor to: ${unassigned.join(', ')}.`,
    });
  } else if (bookedTrades.length === 0 && Object.values(tc).filter(Boolean).length === 0) {
    blockers.push({
      key: 'no_contractor',
      label: 'No contractor assigned',
      detail: 'Assign a contractor to the job before booking trades.',
    });
  }

  // ── Required materials that have not been ordered on a PO ─────────────────
  const required = materials.filter(m => m.material && !m.is_optional);
  const notSent = required.filter(m => !isPoSent(m, poSentByOrderId));
  if (notSent.length > 0) {
    blockers.push({
      key: 'materials_unsent',
      label: `${notSent.length} of ${required.length} required material${required.length !== 1 ? 's' : ''} not ordered`,
      detail: 'Send the purchase order for the outstanding required materials.',
    });
  }

  // ── Online materials still missing an ETA ────────────────────────────────
  const missingEta = required.filter(m => m.source === 'Online' && !m.eta);
  if (missingEta.length > 0) {
    blockers.push({
      key: 'materials_missing_eta',
      label: `${missingEta.length} online material${missingEta.length !== 1 ? 's' : ''} missing an ETA`,
      detail: 'Add an ETA so the start date can be confirmed against delivery.',
    });
  }

  return blockers;
}