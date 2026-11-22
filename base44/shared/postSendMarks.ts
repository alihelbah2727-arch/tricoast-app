/**
 * Marks a send stamps once it has genuinely gone out.
 *
 * A queued email can still be undone, so the "this was sent" stamps (PO lines and
 * their order, a trade's scope) must never be written when the send is queued —
 * only when the email actually leaves. The sender passes what it touched in the
 * request, the queue replays it at submit time, and an undo means the marks are
 * never applied at all: nothing claims something was sent that was not.
 */

/** Apply the marks a sender attached to its request. Best-effort: a failed stamp must not undo a sent email. */
export async function applyPostSendMarks(svc, marks) {
  const applied = { materials: 0, orders: 0, scopes: 0 };
  if (!marks || typeof marks !== 'object') return applied;

  const recipient = String(marks.recipient || '').trim();
  const now = new Date().toISOString();

  const materialIds = (Array.isArray(marks.material_ids) ? marks.material_ids : []).filter(Boolean);
  for (let i = 0; i < materialIds.length; i += 100) {
    const chunk = materialIds.slice(i, i + 100);
    try {
      await svc.entities.MaterialLineItem.bulkUpdate(
        chunk.map((id) => ({ id, po_sent_date: now, po_sent_to: recipient })),
      );
      applied.materials += chunk.length;
    } catch (error) {
      console.error('applyPostSendMarks: materials failed:', error?.message || error);
    }
  }

  const orderIds = (Array.isArray(marks.order_ids) ? marks.order_ids : []).filter(Boolean);
  for (const id of orderIds) {
    try {
      await svc.entities.MaterialOrder.update(id, { po_email_sent_date: now.split('T')[0] });
      applied.orders += 1;
    } catch (error) {
      console.error('applyPostSendMarks: order failed:', error?.message || error);
    }
  }

  // Scope of work: the same per-trade stamp the scheduling screens show as a
  // green check, kept in the shape the scope panel and reports already read.
  const scope = marks.scope;
  if (scope?.quote_id && scope?.trade) {
    try {
      const quote = await svc.entities.Quote.get(scope.quote_id);
      if (quote) {
        const current = new Set(Array.isArray(quote.scope_sent_trades) ? quote.scope_sent_trades : []);
        current.add(scope.trade);
        const versions = { ...(quote.scope_sent_versions || {}) };
        const prior = Array.isArray(versions[scope.trade])
          ? versions[scope.trade]
          : (versions[scope.trade] ? [versions[scope.trade]] : []);
        versions[scope.trade] = [...prior, {
          option: scope.option || '',
          sent_at: now,
          sent_to: scope.sent_to || recipient,
        }];
        await svc.entities.Quote.update(scope.quote_id, {
          scope_sent_trades: Array.from(current),
          scope_sent_versions: versions,
        });
        applied.scopes = 1;
      }
    } catch (error) {
      console.error('applyPostSendMarks: scope failed:', error?.message || error);
    }
  }

  return applied;
}

/**
 * Resolve who a deferred send acts as.
 *
 * The senders normally run for a signed-in user. When the undo window closes the
 * queue replays them with no session, so they act as the person who queued the
 * email — but only for the instant the queue has the job marked in flight,
 * which nothing but the queue ever sets.
 *
 * What the replay sends is the request the queue stored when it accepted the
 * email, never the fields the caller passed: the hand-over can only reproduce a
 * send that was already agreed to, it can never invent one.
 */
export async function resolveDeferredSender(base44, body, functionName) {
  if (!body?.__undo_submit) return null;
  const id = String(body.__scheduled_email_id || '');
  if (!id) return null;
  try {
    const record = await base44.asServiceRole.entities.ScheduledEmail.get(id);
    if (!record) return null;
    if (record.defer_function !== functionName) return null;
    // Ownership proof is the closed undo window, not the in-flight flag: the queue
    // marks the row in flight a heartbeat before replaying it, and that write is not
    // always visible to this read yet. A row that names this function and whose
    // scheduled submit time has already passed is genuinely due; a row still waiting
    // out its window — or one that was undone or already dealt with — is refused.
    const dueAt = Date.parse(record.scheduled_for || '');
    if (!Number.isFinite(dueAt) || dueAt > Date.now()) return null;
    if (record.status !== 'sending' && record.status !== 'pending') return null;
    return {
      email: record.sent_by_email || '',
      name: record.sent_by_name || '',
      record,
    };
  } catch (error) {
    console.error('resolveDeferredSender failed:', error?.message || error);
    return null;
  }
}