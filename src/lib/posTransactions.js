/**
 * POS sales transactions for the ERP & POS Analytics report. One transaction
 * per payment stage recorded on a sold job. A payment counts as received once
 * it carries a date — the same rule the Finance report and Payment Summary use,
 * so the totals agree across the app.
 */
export function buildPosTransactions(soldQuotes = [], reportMap = {}) {
  const rows = [];
  soldQuotes.forEach((q) => {
    const r = reportMap[q.id] || {};
    [1, 2, 3].forEach((i) => {
      const amount = Number(r[`payment_${i}_amount`]) || 0;
      const date = r[`payment_${i}_date`] || '';
      if (!amount && !date) return;
      const declined = r[`payment_${i}_status`] === 'Declined';
      const verified = !!r[`payment_${i}_verified`];
      rows.push({
        id: `${q.id}-p${i}`,
        quote_id: q.id,
        quote_number: q.quote_number || '',
        customer_name: q.customer_name || '',
        store_number: q.store_number || '',
        sales_rep_name: q.sales_rep_name || '',
        renovation_type: q.renovation_type || '',
        stage: `Payment ${i}`,
        amount,
        date: date || '',
        status: declined ? 'Declined' : date ? (verified ? 'Collected' : 'Received') : 'Scheduled',
      });
    });
  });
  return rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

export function summarizePosTransactions(transactions = []) {
  const posted = transactions.filter((t) => t.date && t.status !== 'Declined');
  const collected = posted.reduce((s, t) => s + t.amount, 0);
  const declined = transactions.filter((t) => t.status === 'Declined');
  const scheduled = transactions.filter((t) => t.status === 'Scheduled');
  return {
    postedCount: posted.length,
    collected,
    avg: posted.length ? collected / posted.length : 0,
    declinedCount: declined.length,
    scheduledAmount: scheduled.reduce((s, t) => s + t.amount, 0),
  };
}