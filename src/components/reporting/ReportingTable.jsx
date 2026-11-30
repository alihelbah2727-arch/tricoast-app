import React from 'react';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '@/lib/reportingCurrency';
import { formatDateDisplay } from '@/lib/dateUtils';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatPersonName } from '@/lib/displayName';

const stickyBase = 'sticky left-0 z-10 bg-white shadow-[2px_0_8px_-2px_rgba(0,0,0,0.15)]';
const stickyBase2 = 'sticky z-10 bg-white shadow-[2px_0_8px_-2px_rgba(0,0,0,0.15)]';

const TH = ({ children, right, sticky, stickyLeft }) => (
  <th
    className={`py-2 px-3 font-medium whitespace-nowrap ${right ? 'text-right' : 'text-left'} ${sticky ? `${stickyBase2} bg-muted/30` : ''}`}
    style={stickyLeft !== undefined ? { left: stickyLeft } : undefined}
  >
    {children}
  </th>
);

const TD = ({ children, right, className = '', sticky, stickyLeft }) => (
  <td
    className={`py-2 px-3 whitespace-nowrap ${right ? 'text-right' : ''} ${className} ${sticky ? stickyBase2 : ''}`}
    style={stickyLeft !== undefined ? { left: stickyLeft } : undefined}
  >
    {children}
  </td>
);

export default function ReportingTable({ rows, reportMap = {}, onMarkPaidInFull, canMarkPaidInFull, onOpenScope }) {
  const navigate = useNavigate();

  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground text-center py-6">No quotes match the current filters.</p>;
  }

  return (
    <>
      {/* Desktop table — hidden below 640px in favour of the card view */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-xs border-separate border-spacing-0">
          <thead>
            <tr className="border-b text-muted-foreground bg-muted/30">
              <TH sticky stickyLeft={0}>Quote #</TH>
              <TH sticky stickyLeft={80}>Customer</TH>
              <TH>Scope</TH>
              <TH>Sales Rep</TH>
              <TH>Sold Date</TH>
              <TH right>Total Cost (Pre-Tax)</TH>
              <TH>Lead Store #</TH>
              <TH>District</TH>
              <TH>Add On-Contract</TH>
              <TH right>Add-On Total</TH>
              <TH>Credit</TH>
              <TH right>Total Project</TH>
              <TH right>HD Fee (12%)</TH>
              <TH right>Additional HD Fee (1.25%)</TH>
              <TH>HD %</TH>
              <TH>Sales Rep Commission %</TH>
              <TH right>Labour Cost</TH>
              <TH right>Plumbing Cost</TH>
              <TH right>Electrical Cost</TH>
              <TH right>HVAC Cost</TH>
              <TH right>Disposal Fee</TH>
              <TH right>Material Cost (Finished)</TH>
              <TH right>Material Cost (Total)</TH>
              <TH right>Final Profit</TH>
              <TH>Profit %</TH>
              <TH right>1st Payment</TH>
              <TH>Date Paid</TH>
              <TH right>2nd Payment</TH>
              <TH>Date Paid</TH>
              <TH right>3rd Payment</TH>
              <TH>Date Paid</TH>
              <TH>Payment Status</TH>
              <TH right>Commission (3rd Verified)</TH>
              {canMarkPaidInFull && <TH>Action</TH>}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              const report = reportMap[row.id] || {};
              const commissionPct = (row.subtotal || 0) > 0
                ? ((row.commission_amount || 0) / row.subtotal * 100).toFixed(2)
                : '0.00';
              const isAddOn = !!row.parent_quote_id;

              const profitMargin = parseFloat(row.profitPct) || 0;
              const rowBgClass = profitMargin >= 20 ? 'bg-emerald-50/30' : profitMargin >= 10 ? 'bg-yellow-50/30' : profitMargin >= 0 ? 'bg-orange-50/30' : 'bg-red-50/30';

              return (
                <tr
                  key={row.id}
                  className={`border-b hover:bg-muted/20 transition-colors group cursor-pointer ${rowBgClass}`}
                  onClick={() => navigate(`/quote/${row.id}`)}
                >
                  <TD sticky stickyLeft={0} className="bg-white group-hover:bg-muted/20"><span className="font-mono">{row.quote_number}</span></TD>
                  <TD sticky stickyLeft={80} className="bg-white group-hover:bg-muted/20"><span className="font-medium">{row.customer_name}</span></TD>
                  <TD>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onOpenScope?.(row); }}
                      className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground hover:text-primary hover:bg-primary/10 text-xs font-medium transition-colors"
                    >
                      View
                    </button>
                  </TD>
                  <TD className="text-muted-foreground">{formatPersonName(row.sales_rep_name) || '—'}</TD>
                  <TD className="text-muted-foreground font-mono text-xs">{formatDateDisplay(row.quote_date)}</TD>
                  <TD right>{formatCurrency(row.subtotal)}</TD>
                  <TD className="text-muted-foreground">{row.store_number || '—'}</TD>
                  <TD className="text-muted-foreground">{row.district || '—'}</TD>
                  <TD>
                    {isAddOn
                      ? <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-xs font-medium">Yes</span>
                      : <span className="text-muted-foreground">No</span>}
                  </TD>
                  <TD right className={row.addOnTotal > 0 ? 'text-amber-700 font-semibold' : 'text-muted-foreground'}>
                    {row.addOnTotal > 0 ? formatCurrency(row.addOnTotal) : '—'}
                  </TD>
                  <TD className="text-muted-foreground">—</TD>
                  <TD right>{formatCurrency(row.total)}</TD>
                  <TD right>{formatCurrency(row.hdFee)}</TD>
                  <TD right className="text-red-500">{formatCurrency(row.additionalHdFee)}</TD>
                  <TD>12%</TD>
                  <TD>{commissionPct}%</TD>
                  <TD right>{formatCurrency(row.labour)}</TD>
                  <TD right>{formatCurrency(row.plumbing)}</TD>
                  <TD right>{formatCurrency(row.electrical)}</TD>
                  <TD right>{formatCurrency(row.hvac)}</TD>
                  <TD right className="text-orange-600">{formatCurrency(report.disposal_fee != null ? report.disposal_fee : 350)}</TD>
                  <TD right className="text-muted-foreground">{row.materialCostPreMarkup > 0 ? formatCurrency(row.materialCostPreMarkup) : '—'}</TD>
                  <TD right>{formatCurrency(row.material)}</TD>
                  <TD right className={row.profit >= 0 ? 'text-emerald-600 font-semibold' : 'text-red-500 font-semibold'}>
                    {formatCurrency(row.profit)}
                  </TD>
                  <TD className={parseFloat(row.profitPct) >= 0 ? 'text-emerald-600' : 'text-red-500'}>
                    {row.profitPct}%
                  </TD>
                  <TD right>{report.payment_1_amount ? formatCurrency(report.payment_1_amount) : '—'}</TD>
                  <TD className="text-muted-foreground font-mono text-xs">{formatDateDisplay(report.payment_1_date)}</TD>
                  <TD right>{report.payment_2_amount ? formatCurrency(report.payment_2_amount) : '—'}</TD>
                  <TD className="text-muted-foreground font-mono text-xs">{formatDateDisplay(report.payment_2_date)}</TD>
                  <TD right>{report.payment_3_amount ? formatCurrency(report.payment_3_amount) : '—'}</TD>
                  <TD className="text-muted-foreground font-mono text-xs">{formatDateDisplay(report.payment_3_date)}</TD>
                  <TD>
                    <div className="flex items-center gap-1">
                      {[
                        { label: '1st', date: report.payment_1_date, amount: report.payment_1_amount },
                        { label: '2nd', date: report.payment_2_date, amount: report.payment_2_amount },
                        { label: '3rd', date: report.payment_3_date, amount: report.payment_3_amount },
                      ].map(({ label, date, amount }) => {
                        const received = !!date;
                        const expected = !!amount;
                        if (!expected) return null;
                        return (
                          <span
                            key={label}
                            title={received ? `${label} payment received: ${date}` : `${label} payment pending`}
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold ${
                              received
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {label}
                          </span>
                        );
                      })}
                      {!report.payment_1_amount && !report.payment_2_amount && !report.payment_3_amount && (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </div>
                  </TD>
                  <TD right className={report.payment_3_verified ? 'text-emerald-600 font-semibold' : 'text-muted-foreground'}>
                    {report.payment_3_verified ? formatCurrency(row.commission_amount || 0) : '—'}
                  </TD>
                  {canMarkPaidInFull && (
                    <TD>
                      {row.status === 'Sold' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 text-xs gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50 whitespace-nowrap"
                          onClick={() => onMarkPaidInFull(row.id)}
                        >
                          <CheckCircle2 className="w-3 h-3" /> Paid in Full
                        </Button>
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </TD>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile card view — replaces the horizontal-scroll table below 640px */}
      <div className="sm:hidden space-y-3">
        {rows.map(row => {
          const report = reportMap[row.id] || {};
          const isAddOn = !!row.parent_quote_id;
          const profitMargin = parseFloat(row.profitPct) || 0;
          const profitColor = profitMargin >= 20 ? 'text-emerald-600' : profitMargin >= 10 ? 'text-yellow-600' : profitMargin >= 0 ? 'text-orange-600' : 'text-red-600';
          return (
            <div key={row.id} className="rounded-lg border bg-card p-3 shadow-sm active:bg-muted/30 transition-colors cursor-pointer" onClick={() => navigate(`/quote/${row.id}`)}>
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <div className="font-mono text-xs text-primary font-medium truncate">{row.quote_number}</div>
                  <div className="font-medium text-sm truncate">{row.customer_name}</div>
                  <div className="text-xs text-muted-foreground truncate">{formatPersonName(row.sales_rep_name) || '—'} · {row.store_number || '—'}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-semibold">{formatCurrency(row.total)}</div>
                  <div className={`text-xs font-medium ${profitColor}`}>{row.profitPct}%</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onOpenScope?.(row); }}
                  className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-xs font-medium active:bg-primary/10"
                >
                  Scope
                </button>
                {isAddOn && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-xs font-medium">Add-On</span>}
                {[
                  { label: '1st', date: report.payment_1_date, amount: report.payment_1_amount },
                  { label: '2nd', date: report.payment_2_date, amount: report.payment_2_amount },
                  { label: '3rd', date: report.payment_3_date, amount: report.payment_3_amount },
                ].map(({ label, date, amount }) => {
                  if (!amount) return null;
                  return <span key={label} className={`px-1.5 py-0.5 rounded text-xs font-semibold ${date ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{label}</span>;
                })}
              </div>
              {canMarkPaidInFull && row.status === 'Sold' && (
                <Button size="sm" variant="outline" className="mt-2 w-full h-9 gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50" onClick={(e) => { e.stopPropagation(); onMarkPaidInFull(row.id); }}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Mark Paid in Full
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}