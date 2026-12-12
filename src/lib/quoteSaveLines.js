/**
 * Line-item payloads for the Quote Builder's save.
 *
 * Two rules keep a save from ever duplicating scope:
 *
 * 1. Every row goes out with the identity it has on screen (`client_row_id`,
 *    taken from the row's stable `_key`) as well as its record id. A row added
 *    in this editing session, a copied row, or a retried/overlapping save has no
 *    usable record id — without the client row identity the save could not tell
 *    that it had already stored that row and inserted a second copy of it.
 *
 * 2. Only the fields the save owns are sent — `_key` (an editor-local React key)
 *    and the record's audit fields are stripped.
 */

const stripLine = (o) => {
  const { _key, created_date, updated_date, created_by, ...rest } = o;
  // Screen-only markers (the BC general permit tag the condo toggle adds, the AFS
  // comparison keys a configurator row carries) and the legacy afs_original_* /
  // afs_new_* snapshot keys have no field on the line-item collections. They used
  // to ride along with the save and be dropped on write, so they are stripped
  // here: a save only carries fields the record actually holds.
  const out = {};
  Object.keys(rest).forEach((k) => {
    if (k.startsWith('_')) return;
    if (/^afs_(original|new)_/.test(k)) return;
    out[k] = rest[k];
  });
  return out;
};

const rowCid = (r) => (r?.client_row_id ? String(r.client_row_id) : (r?._key != null ? String(r._key) : undefined));

const withIdentity = (o) => {
  const cid = rowCid(o);
  const stripped = stripLine(o);
  return cid ? { ...stripped, client_row_id: cid } : stripped;
};

export function buildLinePayloads(serviceItems = [], materialItems = []) {
  const validServices = (serviceItems || [])
    .filter(s => s && s.line_item_name && s.line_item_name.trim() !== '')
    .map(withIdentity);
  const validMaterials = (materialItems || [])
    .filter(m => m && m.material)
    .map(withIdentity);
  return { validServices, validMaterials };
}

/**
 * Writes the ids the save returned back onto the on-screen rows, matched by
 * client row identity. The row keeps one stable record id from then on, so the
 * next save updates it in place instead of deleting and re-creating it — the
 * churn that let repeated auto-saves multiply lines. Only the identity fields
 * are copied, so an edit made while the save was in flight is never overwritten.
 */
// Fields the save owns the truth for: the approval decision and its audit trail.
// The save reconciles these against what is stored (a stale editor copy can never
// undo a newer decision), so the row must show what was actually stored — not the
// stale value that would otherwise be sent back on every following save.
const APPROVAL_FIELDS = ['approval_status', 'approved_unit_price', 'approved_by', 'approved_at', 'approval_reset_at'];

export function applySavedLineIds(rows = [], savedRows = []) {
  const byCid = new Map();
  (savedRows || []).forEach(r => { if (r && r.id && r.client_row_id) byCid.set(String(r.client_row_id), r); });
  if (!byCid.size) return rows;
  const mapped = (rows || []).map(r => {
    const cid = rowCid(r);
    const saved = cid ? byCid.get(cid) : null;
    if (!saved) return r;
    const next = { ...r };
    APPROVAL_FIELDS.forEach(f => { if (saved[f] !== undefined) next[f] = saved[f]; });
    // The save kept a stored approval decision over this row's stale copy: adopt
    // the price and wording that decision owns, so the screen matches the record.
    if (saved._approval_reconciled) {
      ['unit_price', 'total_price', 'line_item_name', 'description', 'assigned_scopes', 'scope_labour_prices', 'scope_description'].forEach(f => {
        if (saved[f] !== undefined) next[f] = saved[f];
      });
    }
    if (saved.id !== r.id || saved.client_row_id !== r.client_row_id) {
      next.id = saved.id;
      next.client_row_id = saved.client_row_id;
    }
    return next;
  });
  // Two on-screen rows sharing one record id are the same line shown twice (a
  // realtime refresh had already appended the row this save created). Collapse
  // them so the duplicate can't survive into the next save.
  const seenIds = new Set();
  return mapped.filter(r => {
    if (!r?.id) return true;
    if (seenIds.has(r.id)) return false;
    seenIds.add(r.id);
    return true;
  });
}