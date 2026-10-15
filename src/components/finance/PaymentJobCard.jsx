import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/quoteUtils';
import {
  CheckCircle2, ShieldCheck, XCircle, RefreshCw, MinusCircle, Plus,
  GitBranch, CalendarCheck,
} from 'lucide-react';
import ConsultantCommissionPanel from '@/components/finance/ConsultantCommissionPanel';

function StatusBadge({ received, outstanding }) {
  if (outstanding <= 0) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Paid in Full</span>;
  if (received > 0) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">Partial</span>;
  return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">Unpaid</span>;
}

/**
 * A single payment job card. Extracted from PaymentSummary so the same card
 * renders in both the active Payments tab and the Archived Payments tab.
 */
export default function PaymentJobCard({
  row,
  onUpdateDate,
  onSetPaymentStatus,
  onToggleVerified,
  onMarkPaidInFull,
  onOpenCancel,
  onOpenCredit,
  onOpenDeclined,
  onOpenAddon,
  markingPaidId,
  cancelling,
}) {
  const navigate = useNavigate();

  return (
    <Card className="overflow-hidden hover:shadow-md transition-shadow">
      {/* Top row: identity + totals + status */}
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 cursor-pointer hover:bg-muted/20 border-b"
        onClick={() => navigate(`/quote-preview/${row.id}`)}
      >
        <span className="font-mono font-semibold text-primary text-sm">{row.quoteNumber}</span>
        {row.addonQuotes.length === 1 && (
          <button
            onClick={e => { e.stopPropagation(); navigate(`/quote-preview/${row.addonQuotes[0].id}?contract=true`); }}
            title={`Add-on: ${row.addonQuotes[0].quote_number}`}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
          >
            <GitBranch className="w-3 h-3" />
            Add-On: {row.addonQuotes[0].quote_number}
          </button>
        )}
        {row.addonQuotes.length > 1 && row.addonQuotes.map(addon => (
          <button
            key={addon.id}
            onClick={e => { e.stopPropagation(); navigate(`/quote-preview/${addon.id}?contract=true`); }}
            title={`Add-on: ${addon.quote_number}`}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
          >
            <GitBranch className="w-3 h-3" />
            Add-On: {addon.quote_number}
          </button>
        ))}
        <span className="font-semibold text-sm">{row.customerName}</span>
        <span className="text-xs text-muted-foreground">{row.salesRepName}</span>
        <span className="text-xs text-muted-foreground">{row.renovationType}</span>
        {row.quoteDateSold && (
          <span className="text-xs text-muted-foreground">Sold: {new Date(row.quoteDateSold + 'T00:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
        )}
        {row.confirmedStartBooked && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200">
            <CalendarCheck className="w-3 h-3" />
            {row.jobStartDate
              ? `Job Start: ${new Date(row.jobStartDate + 'T00:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}`
              : 'Confirmed Start Booked'}
          </span>
        )}
        <div className="ml-auto flex items-center gap-3 flex-wrap">
          <div className="text-right">
            <div className="text-xs text-muted-foreground">Total</div>
            <div className="text-sm font-bold">{formatCurrency(row.total)}</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-muted-foreground">Collected</div>
            <div className="text-sm font-semibold text-emerald-600">{formatCurrency(row.collected)}</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-muted-foreground">Outstanding</div>
            <div className={`text-sm font-semibold ${row.outstanding > 0 ? 'text-amber-600' : 'text-muted-foreground'}`}>
              {row.outstanding > 0 ? formatCurrency(row.outstanding) : '—'}
            </div>
          </div>
          <StatusBadge received={row.collected} outstanding={row.outstanding} />
        </div>
      </div>

      {/* Bottom row: payment actions */}
      <div className="px-4 py-3" onClick={e => e.stopPropagation()}>
        {row.p1 === 0 && row.p2 === 0 && row.p3 === 0 ? (
          <span className="text-xs text-muted-foreground italic">No payment amounts set — open quote to configure payments.</span>
        ) : (
          <div className="flex flex-wrap gap-x-2 gap-y-3 items-start">
            <div className="flex flex-wrap gap-x-1 gap-y-3 flex-1 min-w-0 items-start">
              {[
                { amount: row.p1, date: row.p1Date, dateField: 'payment_1_date', verified: row.p1Verified, verifyField: 'payment_1_verified', status: row.p1Status, statusField: 'payment_1_status', declinedNotes: row.p1DeclinedNotes, reprocessDate: row.p1ReprocessDate, notesField: 'payment_1_declined_notes', reprocessField: 'payment_1_reprocess_date', label: 'P1' },
                { amount: row.p2, date: row.p2Date, dateField: 'payment_2_date', verified: row.p2Verified, verifyField: 'payment_2_verified', status: row.p2Status, statusField: 'payment_2_status', declinedNotes: row.p2DeclinedNotes, reprocessDate: row.p2ReprocessDate, notesField: 'payment_2_declined_notes', reprocessField: 'payment_2_reprocess_date', label: 'P2' },
                { amount: row.p3, date: row.p3Date, dateField: 'payment_3_date', verified: row.p3Verified, verifyField: 'payment_3_verified', status: row.p3Status, statusField: 'payment_3_status', declinedNotes: row.p3DeclinedNotes, reprocessDate: row.p3ReprocessDate, notesField: 'payment_3_declined_notes', reprocessField: 'payment_3_reprocess_date', label: 'P3' },
              ].map((m, i) => {
                if (!m.amount) return null;
                return (
                  <div key={i} className="flex flex-col gap-1.5 min-w-[180px] bg-muted/30 rounded-lg p-2.5 border border-border/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-bold ${m.date ? 'text-emerald-700' : 'text-amber-600'}`}>{m.label}</span>
                      <span className="text-sm font-semibold text-foreground">{formatCurrency(m.amount)}</span>
                    </div>
                    <input
                      type="date"
                      value={m.date || ''}
                      onChange={e => onUpdateDate(row, m.dateField, e.target.value)}
                      className="h-7 text-xs border border-input rounded px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring w-full"
                    />
                    <div className="flex items-center gap-1 flex-wrap">
                      <button
                        title={m.status === 'Declined' ? 'Open decline notes' : 'Mark as Declined'}
                        onClick={async () => {
                          if (m.status !== 'Declined') {
                            await onSetPaymentStatus(row, m.statusField, 'Declined');
                          }
                          onOpenDeclined(row, `${m.label} · ${formatCurrency(m.amount)}`, m.notesField, m.reprocessField, m.declinedNotes, m.reprocessDate);
                        }}
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold transition-colors ${
                          m.status === 'Declined' ? 'bg-red-100 text-red-700 hover:bg-red-200' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                        }`}
                      >
                        <XCircle className="w-3 h-3" />
                        Declined
                      </button>
                      <button
                        title={m.status === 'Processed' ? 'Click to clear Processed' : 'Mark as Processed'}
                        onClick={() => onSetPaymentStatus(row, m.statusField, m.status === 'Processed' ? '' : 'Processed')}
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold transition-colors ${
                          m.status === 'Processed' ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Processed
                      </button>
                      <button
                        title={m.verified ? `${m.label} verified — click to remove` : `Click to verify ${m.label}`}
                        onClick={() => onToggleVerified(row.reportId, m.verifyField, m.verified, row.id)}
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold transition-colors ${
                          m.verified ? 'bg-blue-100 text-blue-700 hover:bg-blue-200' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        {m.verified ? 'Verified' : 'Verify'}
                      </button>
                    </div>
                    {m.status === 'Declined' && m.reprocessDate && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200 w-fit">
                        <RefreshCw className="w-3 h-3" />
                        Re-process: {new Date(m.reprocessDate + 'T00:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
                      </span>
                    )}
                  </div>
                );
              })}

              <div className="flex flex-col gap-1.5 min-w-[180px] bg-indigo-50/50 rounded-lg p-2.5 border border-indigo-200/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-indigo-700 flex items-center gap-1">
                    <MinusCircle className="w-3.5 h-3.5" />
                    Credits
                  </span>
                  <span className={`text-sm font-semibold ${row.creditTotal > 0 ? 'text-indigo-700' : 'text-muted-foreground/60'}`}>
                    {row.creditTotal > 0 ? `−${formatCurrency(row.creditTotal)}` : '—'}
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {row.creditItemsByAddon.length > 0
                    ? `${row.creditItemsByAddon.length} credit${row.creditItemsByAddon.length !== 1 ? 's' : ''} applied`
                    : 'No credits applied'}
                </div>
                {row.creditItemsByAddon.map(c => (
                  <div key={c.quote_id} className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="text-muted-foreground truncate font-mono">{c.is_parent ? 'This quote' : c.quote_number}</span>
                    <span className="font-medium text-indigo-700 shrink-0">−{formatCurrency(c.credit)}</span>
                  </div>
                ))}
                <button
                  onClick={() => onOpenCredit(row)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1 text-xs font-semibold rounded bg-indigo-100 text-indigo-700 hover:bg-indigo-200 transition-colors w-full"
                >
                  <Plus className="w-3 h-3" />
                  Add Credit
                </button>
              </div>

              {row.p1EmailSent && (
                <div className="flex items-center gap-1 text-xs text-emerald-600 self-end pb-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Email sent {row.p1EmailSentAt ? new Date(row.p1EmailSentAt).toLocaleDateString() : ''}</span>
                </div>
              )}
            </div>

            <ConsultantCommissionPanel
              row={row}
              markingPaidId={markingPaidId}
              cancelling={cancelling}
              onMarkPaidInFull={(e) => onMarkPaidInFull(row, e)}
              onOpenCancel={() => onOpenCancel(row)}
            />
          </div>
        )}
      </div>
      {/* Add-on contracts — sub-row below parent */}
      <div className="border-t bg-purple-50/50 px-4 py-3" onClick={e => e.stopPropagation()}>
        <div className="flex flex-wrap gap-x-2 gap-y-3 items-start">
          <div className="flex flex-wrap gap-x-1 gap-y-3 flex-1 min-w-0">
            {row.addonQuotes.map(addon => (
              <div key={addon.id} className="flex flex-col gap-1.5 min-w-[200px] bg-white rounded-lg p-2.5 border border-purple-200">
                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={e => { e.stopPropagation(); navigate(`/quote-preview/${addon.id}`); }}
                    className="text-xs font-bold text-purple-700 hover:underline"
                  >
                    Add-on · {addon.quote_number}
                  </button>
                  <span className="text-sm font-semibold text-foreground">{formatCurrency(addon.total || 0)}</span>
                </div>
                <input
                  type="date"
                  value={row.addonPaymentDate || ''}
                  onChange={e => onUpdateDate(row, 'addon_payment_date', e.target.value)}
                  className="h-7 text-xs border border-input rounded px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring w-full"
                />
                <div className="flex items-center gap-1">
                  <button
                    title={row.addonPaymentVerified ? 'Add-on verified — click to remove' : 'Click to verify add-on payment'}
                    onClick={() => onToggleVerified(row.reportId, 'addon_payment_verified', row.addonPaymentVerified, row.id)}
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-semibold transition-colors ${
                      row.addonPaymentVerified ? 'bg-purple-100 text-purple-700 hover:bg-purple-200' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    {row.addonPaymentVerified ? 'Verified' : 'Verify'}
                  </button>
                </div>
              </div>
            ))}
            {row.addonQuotes.length === 0 && (
              <span className="text-xs text-muted-foreground italic self-center">No add-on contracts linked yet.</span>
            )}
          </div>
          <button
            onClick={() => onOpenAddon(row)}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded bg-purple-100 text-purple-700 hover:bg-purple-200 transition-colors border border-purple-200"
          >
            <Plus className="w-3 h-3" />
            Add Add-on
          </button>
        </div>
      </div>
    </Card>
  );
}