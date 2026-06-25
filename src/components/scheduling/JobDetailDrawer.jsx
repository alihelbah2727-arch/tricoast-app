import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import { X, User, MapPin, Wrench, Phone, Mail, FileText, DollarSign, CheckCircle2, Clock, Package, CalendarDays, Activity, HardHat, AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/quoteUtils';
import StatusPill from '@/components/StatusPill';

const ACTION_CONFIG = {
  quote_created:        { label: 'Quote Created',        color: 'bg-blue-100 text-blue-700' },
  quote_updated:        { label: 'Quote Updated',        color: 'bg-slate-100 text-slate-700' },
  status_changed:       { label: 'Status Changed',       color: 'bg-purple-100 text-purple-700' },
  materials_updated:    { label: 'Materials Updated',    color: 'bg-amber-100 text-amber-700' },
  services_updated:     { label: 'Services Updated',     color: 'bg-cyan-100 text-cyan-700' },
  custom_item_pending:  { label: 'Custom Item Pending',  color: 'bg-orange-100 text-orange-700' },
  custom_item_approved: { label: 'Custom Item Approved', color: 'bg-emerald-100 text-emerald-700' },
  custom_item_rejected: { label: 'Item Rejected',        color: 'bg-red-100 text-red-700' },
  materials_complete:   { label: 'Materials Complete',   color: 'bg-green-100 text-green-700' },
};

function Section({ title, icon: Icon, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-2 px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors text-left"
      >
        <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
        <span className="text-sm font-semibold flex-1">{title}</span>
        {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
      </button>
      {open && <div className="p-4">{children}</div>}
    </div>
  );
}

function InfoRow({ label, value }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-3 py-1.5 border-b last:border-0">
      <span className="text-xs text-muted-foreground shrink-0">{label}</span>
      <span className="text-xs font-medium text-right">{value}</span>
    </div>
  );
}

export default function JobDetailDrawer({ quote, onClose }) {
  const quoteId = quote?.id;

  const { data: services = [] } = useQuery({
    queryKey: ['drawer-services', quoteId],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['drawer-materials', quoteId],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const { data: activityLogs = [] } = useQuery({
    queryKey: ['drawer-activity', quoteId],
    queryFn: () => base44.entities.QuoteActivityLog.filter({ quote_id: quoteId }, '-created_date', 50),
    enabled: !!quoteId,
  });

  const { data: comments = [] } = useQuery({
    queryKey: ['drawer-comments', quoteId],
    queryFn: () => base44.entities.QuoteComment.filter({ quote_id: quoteId }, '-created_date', 50),
    enabled: !!quoteId,
  });

  const { data: report } = useQuery({
    queryKey: ['drawer-report', quoteId],
    queryFn: async () => {
      const r = await base44.entities.QuoteReport.filter({ quote_id: quoteId });
      return r[0] || null;
    },
    enabled: !!quoteId,
  });

  const { data: actionPins = [] } = useQuery({
    queryKey: ['drawer-pins', quoteId],
    queryFn: () => base44.entities.ActionPin.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const leadId = quote?.lead_id;
  const { data: lead } = useQuery({
    queryKey: ['drawer-lead', leadId],
    queryFn: () => base44.entities.Lead.get(leadId),
    enabled: !!leadId,
  });

  if (!quote) return null;

  const tradeStartDates = quote.trade_start_dates || {};
  const scheduledTrades = Object.entries(tradeStartDates).filter(([, v]) => v);

  const nonOptionalServices = services.filter(s => !s.is_optional);
  const optionalServices = services.filter(s => s.is_optional);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />

      {/* Drawer */}
      <div className="relative w-full max-w-2xl bg-background shadow-2xl flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b bg-secondary text-secondary-foreground shrink-0">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono text-secondary-foreground/70">{quote.quote_number}</span>
              <StatusPill status={quote.status} />
            </div>
            <h2 className="text-lg font-bold truncate mt-0.5">{quote.customer_name}</h2>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="shrink-0 text-secondary-foreground hover:bg-white/10">
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">

          {/* Quote Details */}
          <Section title="Quote Details" icon={FileText}>
            {lead?.lead_number && <InfoRow label="Lead #" value={lead.lead_number} />}
            <InfoRow label="Customer" value={quote.customer_name} />
            <InfoRow label="Address" value={quote.customer_address} />
            <InfoRow label="Phone" value={quote.customer_phone} />
            <InfoRow label="Email" value={quote.customer_email} />
            <InfoRow label="Renovation Type" value={quote.renovation_type} />
            <InfoRow label="Sales Rep" value={quote.sales_rep_name} />
            <InfoRow label="Store" value={quote.store_name || quote.store_number} />
            <InfoRow label="Region" value={quote.region} />
            <InfoRow label="District" value={quote.district} />
            <InfoRow label="Quote Date" value={quote.quote_date ? format(new Date(quote.quote_date), 'MMM d, yyyy') : null} />
            <InfoRow label="Site Visit" value={quote.site_visit_date ? format(new Date(quote.site_visit_date), 'MMM d, yyyy') : null} />
          </Section>

          {/* Financials */}
          <Section title="Financials" icon={DollarSign} defaultOpen={false}>
            <InfoRow label="Service Total" value={formatCurrency(quote.service_total)} />
            <InfoRow label="Material Total" value={formatCurrency(quote.material_total)} />
            {quote.management_fee_enabled && <InfoRow label="Management Fee" value={formatCurrency(quote.management_fee)} />}
            {quote.condo_charge_enabled && <InfoRow label="Condo Charge" value={formatCurrency(quote.condo_charge)} />}
            {quote.permit_enabled && <InfoRow label="Permit" value={formatCurrency(quote.permit_amount)} />}
            <InfoRow label="Subtotal" value={formatCurrency(quote.subtotal)} />
            <InfoRow label={`Tax (${quote.tax_rate || 13}%)`} value={formatCurrency(quote.tax_amount)} />
            <div className="flex justify-between gap-3 pt-2 mt-1 border-t">
              <span className="text-sm font-bold">Total</span>
              <span className="text-sm font-bold text-primary">{formatCurrency(quote.total)}</span>
            </div>
            {report && (
              <div className="mt-3 pt-3 border-t space-y-1">
                <p className="text-xs font-semibold text-muted-foreground mb-2">Payments</p>
                {[1, 2, 3].map(n => {
                  const amt = report[`payment_${n}_amount`];
                  const date = report[`payment_${n}_date`];
                  const verified = report[`payment_${n}_verified`];
                  if (!amt) return null;
                  return (
                    <div key={n} className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Payment {n} ({n === 1 ? '40%' : n === 2 ? '40%' : '20%'})</span>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{formatCurrency(amt)}</span>
                        {date && <span className="text-muted-foreground">{format(new Date(date), 'MMM d, yyyy')}</span>}
                        {verified
                          ? <span className="flex items-center gap-0.5 text-emerald-600"><CheckCircle2 className="w-3 h-3" /> Verified</span>
                          : <span className="flex items-center gap-0.5 text-amber-600"><Clock className="w-3 h-3" /> Pending</span>
                        }
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Section>

          {/* Scheduling */}
          <Section title="Scheduling" icon={CalendarDays}>
            {scheduledTrades.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No trades scheduled yet.</p>
            ) : (
              <div className="space-y-1.5">
                {scheduledTrades.map(([trade, entry]) => {
                  const date = typeof entry === 'object' ? entry.date : entry;
                  const type = typeof entry === 'object' ? entry.type : 'tentative';
                  return (
                    <div key={trade} className="flex items-center justify-between text-xs py-1 border-b last:border-0">
                      <span className="font-medium">{trade}</span>
                      <div className="flex items-center gap-2">
                        <span>{date}</span>
                        <span className={`px-1.5 py-0.5 rounded-full text-xs ${type === 'confirmed' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                          {type}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Section>

          {/* Service Line Items */}
          <Section title={`Scope of Work (${nonOptionalServices.length} items)`} icon={HardHat} defaultOpen={false}>
            {nonOptionalServices.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No service items.</p>
            ) : (
              <div className="space-y-1.5">
                {nonOptionalServices.map(s => (
                  <div key={s.id} className="text-xs flex items-start justify-between gap-2 py-1.5 border-b last:border-0">
                    <div className="min-w-0">
                      <p className="font-medium">{s.line_item_name}</p>
                      {s.description && <p className="text-muted-foreground mt-0.5">{s.description}</p>}
                      {s.assigned_contractor_name && (
                        <p className="text-teal-600 mt-0.5 flex items-center gap-1"><User className="w-3 h-3" />{s.assigned_contractor_name}</p>
                      )}
                    </div>
                    <span className="shrink-0 font-medium">{formatCurrency(s.total_price)}</span>
                  </div>
                ))}
              </div>
            )}
            {optionalServices.length > 0 && (
              <div className="mt-3 pt-3 border-t">
                <p className="text-xs font-semibold text-muted-foreground mb-2">Optional Items</p>
                {optionalServices.map(s => (
                  <div key={s.id} className="text-xs flex items-start justify-between gap-2 py-1 border-b last:border-0 opacity-70">
                    <span>{s.line_item_name}</span>
                    <span className="shrink-0">{formatCurrency(s.total_price)}</span>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Materials */}
          <Section title={`Materials (${materials.length} items)`} icon={Package} defaultOpen={false}>
            {materials.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No materials.</p>
            ) : (
              <div className="space-y-1.5">
                {materials.map(m => (
                  <div key={m.id} className="text-xs flex items-start justify-between gap-2 py-1.5 border-b last:border-0">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{m.material}</p>
                      <div className="flex items-center gap-2 mt-0.5 text-muted-foreground">
                        <span>{m.source || 'N/A'}</span>
                        {m.eta && <span>ETA: {m.eta}</span>}
                        {m.online_order_status && m.online_order_status !== 'N/A' && (
                          <span className="px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-600">{m.online_order_status}</span>
                        )}
                        {m.received_on_site && <span className="text-emerald-600 flex items-center gap-0.5"><CheckCircle2 className="w-3 h-3" />On Site</span>}
                      </div>
                    </div>
                    <span className="shrink-0 font-medium">×{m.quantity}</span>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Action Pins */}
          {actionPins.length > 0 && (
            <Section title={`Pinned Actions (${actionPins.filter(p => p.is_active).length} active)`} icon={AlertTriangle} defaultOpen={true}>
              <div className="space-y-2">
                {actionPins.filter(p => p.is_active).map(pin => (
                  <div key={pin.id} className="text-xs bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    <p className="font-medium text-amber-800">{pin.message}</p>
                    <div className="flex items-center gap-2 mt-1 text-amber-600">
                      <span>By {pin.pinned_by_name || pin.pinned_by_email}</span>
                      {pin.target_roles?.length > 0 && <span>→ {pin.target_roles.join(', ')}</span>}
                      {pin.created_date && <span>{format(new Date(pin.created_date), 'MMM d, yyyy')}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Comments */}
          {comments.length > 0 && (
            <Section title={`Comments (${comments.length})`} icon={Activity} defaultOpen={false}>
              <div className="space-y-2">
                {comments.map(c => (
                  <div key={c.id} className="text-xs bg-muted/30 rounded-lg p-2.5">
                    <p className="text-foreground">{c.content}</p>
                    <div className="flex items-center gap-2 mt-1 text-muted-foreground">
                      <span>{c.author_name || c.author_email}</span>
                      {c.created_date && <span>{format(new Date(c.created_date), 'MMM d, h:mm a')}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Activity Log */}
          <Section title={`Activity Log (${activityLogs.length} events)`} icon={Activity} defaultOpen={false}>
            {activityLogs.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No activity recorded.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {activityLogs.map(log => {
                  const config = ACTION_CONFIG[log.action] || { label: log.action, color: 'bg-slate-100 text-slate-700' };
                  return (
                    <div key={log.id} className="flex items-start gap-2.5 py-1.5 border-b last:border-0">
                      <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-full mt-0.5 ${config.color}`}>
                        {config.label}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-foreground">{log.description}</p>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                          <span>{log.actor_name || log.actor_email}</span>
                          {log.created_date && <span>{format(new Date(log.created_date), 'MMM d, h:mm a')}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Section>

          {/* Notes */}
          {(quote.notes || quote.after_sold_notes) && (
            <Section title="Notes" icon={FileText} defaultOpen={false}>
              {quote.notes && (
                <div className="mb-3">
                  <p className="text-xs font-semibold text-muted-foreground mb-1">Quote Notes</p>
                  <p className="text-xs text-foreground">{quote.notes}</p>
                </div>
              )}
              {quote.after_sold_notes && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">After-Sold Notes</p>
                  <p className="text-xs text-foreground">{quote.after_sold_notes}</p>
                </div>
              )}
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}