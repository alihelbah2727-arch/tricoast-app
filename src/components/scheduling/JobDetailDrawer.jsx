import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { format, formatDistanceToNow } from 'date-fns';
import { formatLocalDate } from '@/lib/dateUtils';
import { X, User, FileText, Eye, DollarSign, CheckCircle2, Clock, Package, CalendarDays, Activity, HardHat, AlertTriangle, ChevronDown, ChevronRight, ShieldCheck, AlertCircle, MessageSquare, Send, Loader2, Image, ExternalLink, PenLine, UserCog, Save, PhoneCall, CalendarClock, Mail, ArrowRight, ClipboardList, KeyRound, PackagePlus } from 'lucide-react';
import JobMessagingThread from '@/components/scheduling/JobMessagingThread';
import JobCommunicationsPanel from '@/components/scheduling/JobCommunicationsPanel';
import JobSchedulePanel from '@/components/scheduling/JobSchedulePanel';
import JobInvoicesPanel from '@/components/scheduling/JobInvoicesPanel';
import MaterialRequestDialog from '@/components/quote/MaterialRequestDialog';
import DeliveryTimePromptDialog from '@/components/scheduling/DeliveryTimePromptDialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrency, computeTradeCosts, computeCondoCharge } from '@/lib/quoteUtils';
import StatusPill from '@/components/StatusPill';
import ContractDocumentPreview from '@/components/shared/ContractDocumentPreview';
import LeadProgressBar from '@/components/leads/LeadProgressBar';
import { HoverCard, HoverCardTrigger, HoverCardContent } from '@/components/ui/hover-card';
import { toast } from 'sonner';
import { getCriticalGates, schedulingErrorMessage } from '@/lib/schedulingGates';
import { useAllUsers } from '@/lib/useAllUsers';
import { refreshQuoteCaches } from '@/lib/refreshQuoteCaches';
import { resolveQuoteCity } from '@/lib/quoteCity';
import useJobAfsRollup from '@/lib/useJobAfsRollup';
import AfsChangesCard from '@/components/scheduling/AfsChangesCard';
import ScopeReviewAckStatus from '@/components/shared/ScopeReviewAckStatus';
import EscalationPreviewDialog from '@/components/escalations/EscalationPreviewDialog';
import { formatPersonName } from '@/lib/displayName';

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

export default function JobDetailDrawer({ quote, onClose, autoOpenSchedule, inline = false }) {
  const quoteId = quote?.id;
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [editingPM, setEditingPM] = useState(false);
  const [pmName, setPmName] = useState(quote?.project_manager_name || '');
  const [pmEmail, setPmEmail] = useState(quote?.project_manager_email || '');
  const [savingPM, setSavingPM] = useState(false);
  const [jobStartDate, setJobStartDate] = useState(quote?.job_start_date || '');
  const [savingJobStart, setSavingJobStart] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState(quote?.customer_delivery_date || '');
  const [savingDelivery, setSavingDelivery] = useState(false);
  const [showMaterialRequest, setShowMaterialRequest] = useState(false);
  const [previewContractDoc, setPreviewContractDoc] = useState(null);
  const [editingDeliveryTime, setEditingDeliveryTime] = useState(false);
  const [previewEscalation, setPreviewEscalation] = useState(null);

  // Keep local scheduling fields in sync when the live quote prop updates
  // (e.g. after "Schedule Job Start" sets job_start_date on the server).
  useEffect(() => {
    if (!savingJobStart) setJobStartDate(quote?.job_start_date || '');
  }, [quote?.job_start_date, savingJobStart]);
  useEffect(() => {
    if (!savingDelivery) setDeliveryDate(quote?.customer_delivery_date || '');
  }, [quote?.customer_delivery_date, savingDelivery]);

  const { data: services = [] } = useQuery({
    queryKey: ['drawer-services', quoteId],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const { data: scopeLineItems = [] } = useQuery({
    queryKey: ['drawer-scope-line-items', quoteId],
    queryFn: () => base44.entities.ScopeLineItem.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const { data: contractLogs = [] } = useQuery({
    queryKey: ['drawer-contract-logs', quoteId],
    queryFn: () => base44.entities.SignedContractUploadLog
      ? base44.entities.SignedContractUploadLog.filter({ quote_id: quoteId }, '-uploaded_date', 20)
      : Promise.resolve([]),
    enabled: !!quoteId,
  });

  // Every signed contract document on file for this job — the uploads logged by
  // the sales rep plus the contract link stored on the quote itself.
  const contractDocs = useMemo(() => {
    const docs = contractLogs
      .filter(log => log.file_url)
      .map(log => ({
        id: `log-${log.id}`,
        url: log.file_url,
        name: log.file_name || 'Signed contract',
        file_type: log.file_type,
        meta: log.uploaded_date ? format(new Date(log.uploaded_date), 'MMM d, yyyy') : 'Signed contract',
      }));
    if (quote?.signed_contract_url && !docs.some(d => d.url === quote.signed_contract_url)) {
      docs.push({
        id: 'quote-signed-contract',
        url: quote.signed_contract_url,
        name: 'Signed contract (on file)',
        meta: quote.signed_contract_uploaded_date
          ? formatLocalDate(quote.signed_contract_uploaded_date)
          : 'Signed contract',
      });
    }
    return docs;
  }, [contractLogs, quote?.signed_contract_url, quote?.signed_contract_uploaded_date]);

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

  const { data: report } = useQuery({
    queryKey: ['drawer-report', quoteId],
    queryFn: async () => {
      const r = await base44.entities.QuoteReport.filter({ quote_id: quoteId });
      return r[0] || null;
    },
    enabled: !!quoteId,
  });

  // Critical scheduling gates: Payment 1 verified + Contract signed.
  const schedulingGate = getCriticalGates({ quote, p1Verified: !!report?.payment_1_verified });

  // AFS change orders made on this job, with their financial roll-up.
  const afs = useJobAfsRollup(quote);

  const { data: actionPins = [] } = useQuery({
    queryKey: ['drawer-pins', quoteId],
    queryFn: () => base44.entities.ActionPin.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  // Project managers for the assignment dropdown. The built-in User entity is
  // RLS-restricted to each user's own record for non-admins (scheduling role),
  // so a direct User.filter returns nothing for them. useAllUsers goes through
  // the service-role listAllUsers helper and returns the full directory; we then
  // filter to project_manager client-side so the dropdown populates for everyone.
  const { data: allUsersRaw = [] } = useAllUsers(null, { enabled: true });
  const allUsers = useMemo(
    () => allUsersRaw
      .filter(u => (u.role || '').toLowerCase() === 'project_manager')
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
    [allUsersRaw]
  );

  const handleSavePM = async () => {
    setSavingPM(true);
    try {
      await base44.functions.invoke('updateSchedulingStep', {
        quote_id: quoteId,
        fields: { project_manager_name: pmName, project_manager_email: pmEmail },
      });
      refreshQuoteCaches(queryClient);
      setEditingPM(false);
    } catch (e) {
      toast.error(schedulingErrorMessage(e, 'Failed to assign PM'));
    }
    setSavingPM(false);
  };

  const handleSaveDeliveryTime = async (time, instructions, timeEnd) => {
    setSavingDelivery(true);
    try {
      await base44.functions.invoke('updateSchedulingStep', {
        quote_id: quoteId,
        fields: {
          customer_delivery_time: time || null,
          customer_delivery_time_end: timeEnd || null,
          customer_delivery_instructions: instructions || null,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success(time ? 'Delivery time saved' : 'Delivery time cleared');
    } catch (e) {
      toast.error(schedulingErrorMessage(e, 'Failed to save delivery time'));
    }
    setSavingDelivery(false);
  };

  const leadId = quote?.lead_id;
  const { data: lead } = useQuery({
    queryKey: ['drawer-lead', leadId],
    queryFn: () => base44.entities.Lead.get(leadId),
    enabled: !!leadId,
  });

  const { data: leadActivities = [] } = useQuery({
    queryKey: ['drawer-lead-activities', leadId],
    queryFn: () => base44.entities.LeadActivity.filter({ lead_id: leadId }, '-created_date', 50),
    enabled: !!leadId,
  });

  const { data: customerQuotes = [] } = useQuery({
    queryKey: ['drawer-customer-quotes', quote?.customer_id],
    queryFn: () => base44.entities.Quote.filter({ customer_id: quote.customer_id }, '-created_date', 20),
    enabled: !!quote?.customer_id,
  });

  const { data: emailLogs = [] } = useQuery({
    queryKey: ['drawer-email-logs', quoteId],
    queryFn: () => base44.entities.EmailLog.filter({ quote_id: quoteId }, '-created_date', 50),
    enabled: !!quoteId,
  });

  const { data: materialOrder } = useQuery({
    queryKey: ['drawer-material-order', quoteId],
    queryFn: async () => {
      const mos = await base44.entities.MaterialOrder.filter({ quote_id: quoteId });
      return mos[0] || null;
    },
    enabled: !!quoteId,
  });

  // Sync customer delivery date from the quote when it changes
  useEffect(() => {
    setDeliveryDate(quote?.customer_delivery_date || '');
  }, [quote?.customer_delivery_date]);

  const { data: escalations = [] } = useQuery({
    queryKey: ['drawer-escalations', quoteId],
    queryFn: () => base44.entities.Escalation.filter({ linked_quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const { data: scopeReviews = [] } = useQuery({
    queryKey: ['drawer-scope-reviews', quoteId],
    queryFn: () => base44.entities.ScopeReview.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const { data: attachments = [] } = useQuery({
    queryKey: ['drawer-attachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  // Home Depot order attachments stored on linked MaterialOrder records
  const { data: hdOrderAttachments = [] } = useQuery({
    queryKey: ['drawer-hd-attachments', quoteId, quote?.quote_number],
    queryFn: async () => {
      const [byQid, byNum] = await Promise.all([
        base44.entities.MaterialOrder.filter({ quote_id: quoteId }),
        quote?.quote_number ? base44.entities.MaterialOrder.filter({ order_number: quote.quote_number }) : Promise.resolve([]),
      ]);
      const seen = new Set();
      const all = [];
      [...byQid, ...byNum].forEach(mo => {
        (mo.hd_order_attachments || []).forEach(att => {
          if (!att?.url) return;
          const key = att.url + '|' + (att.name || '') + '|' + (att.section || '');
          if (seen.has(key)) return;
          seen.add(key);
          all.push({ url: att.url, name: att.name || att.url, section: att.section });
        });
      });
      return all;
    },
    enabled: !!quoteId,
  });

  const { data: warranties = [] } = useQuery({
    queryKey: ['drawer-warranties', quoteId, quote?.quote_number],
    queryFn: async () => {
      const results = await Promise.all([
        quote?.quote_number ? base44.entities.Warranty.filter({ quote_number: quote.quote_number }) : Promise.resolve([]),
        base44.entities.Warranty.filter({ linked_quote_id: quoteId }),
      ]);
      // Merge and deduplicate by id
      const all = [...results[0], ...results[1]];
      const seen = new Set();
      return all.filter(w => { if (seen.has(w.id)) return false; seen.add(w.id); return true; });
    },
    enabled: !!quoteId,
  });

  // Unique contractors assigned across all service line items
  const assignedContractors = services
    .filter(s => s.assigned_contractor_name)
    .reduce((acc, s) => {
      const key = `${s.assigned_contractor_name}-${s.assigned_contractor_trade || ''}`;
      if (!acc[key]) acc[key] = { name: s.assigned_contractor_name, trade: s.assigned_contractor_trade, items: [] };
      acc[key].items.push(s.line_item_name);
      return acc;
    }, {});
  const contractorList = Object.values(assignedContractors);

  if (!quote) return null;

  const tradeStartDates = quote.trade_start_dates || {};
  const scheduledTrades = Object.entries(tradeStartDates).filter(([, v]) => v);

  const nonOptionalServices = services.filter(s => !s.is_optional);
  const optionalServices = services.filter(s => s.is_optional);

  return (
    <div className={inline
      ? 'relative flex flex-col min-h-0 max-h-[calc(100vh-190px)] overflow-hidden border border-border rounded-xl bg-background'
      : 'fixed inset-0 z-50 flex justify-end'}>
      {/* Backdrop (panel mode only) */}
      {!inline && <div className="absolute inset-0 bg-black/40" onClick={onClose} />}

      {/* Panel */}
      <div className={inline
        ? 'relative w-full flex flex-col flex-1 min-h-0 overflow-hidden'
        : 'relative w-full max-w-2xl bg-background shadow-2xl flex flex-col h-full overflow-hidden'}>
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b bg-secondary text-secondary-foreground shrink-0">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <span className="text-xs font-mono text-secondary-foreground/70">{quote.quote_number}</span>
              <StatusPill status={quote.status} />
            </div>
            <h2 className="text-lg font-bold truncate">{quote.customer_name}</h2>
            <div className="mt-3">
              <LeadProgressBar
                lead={{ status: quote.status === 'Sold' || quote.status === 'Sold Paid in Full' ? 'Sold' : 'In Progress', id: leadId }}
                quote={quote}
                report={report}
                materialOrder={materialOrder}
              />
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="shrink-0 text-secondary-foreground hover:bg-white/10">
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">

          {/* Quote Details */}
          <Section title="Lead Details" icon={FileText}>
            {lead?.lead_number && <InfoRow label="Lead #" value={lead.lead_number} />}
            {lead?.booking_id && <InfoRow label="Booking ID" value={lead.booking_id} />}
            <InfoRow label="Customer" value={quote.customer_name} />
            <InfoRow label="Address" value={quote.customer_address} />
            <InfoRow label="City" value={resolveQuoteCity(quote, lead)} />
            <InfoRow label="Phone" value={quote.customer_phone} />
            <InfoRow label="Email" value={quote.customer_email} />
            <InfoRow label="Renovation Type" value={quote.renovation_type} />
            <InfoRow
              label="Sales Rep"
              value={
                quote.sales_rep_name || quote.sales_rep_email ? (
                  <HoverCard openDelay={200} closeDelay={150}>
                    <HoverCardTrigger asChild>
                      <span className="cursor-help underline decoration-dotted underline-offset-2 hover:text-primary transition-colors">
                        {quote.sales_rep_name || quote.sales_rep_email}
                      </span>
                    </HoverCardTrigger>
                    <HoverCardContent className="w-64">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center text-sm font-semibold shrink-0">
                            {(quote.sales_rep_name || '?').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold truncate">{quote.sales_rep_name || 'Sales Rep'}</div>
                            <div className="text-xs text-muted-foreground">Sales Representative</div>
                          </div>
                        </div>
                        {quote.sales_rep_email && (
                          <a href={`mailto:${quote.sales_rep_email}`} className="flex items-center gap-2 text-xs text-muted-foreground hover:text-primary transition-colors">
                            <Mail className="w-3 h-3 shrink-0" />
                            <span className="truncate">{quote.sales_rep_email}</span>
                          </a>
                        )}
                        {quote.sales_rep_phone && (
                          <a href={`tel:${quote.sales_rep_phone}`} className="flex items-center gap-2 text-xs text-muted-foreground hover:text-primary transition-colors">
                            <PhoneCall className="w-3 h-3 shrink-0" />
                            <span>{quote.sales_rep_phone}</span>
                          </a>
                        )}
                        {!quote.sales_rep_email && !quote.sales_rep_phone && (
                          <div className="text-xs text-muted-foreground">No additional contact details available.</div>
                        )}
                      </div>
                    </HoverCardContent>
                  </HoverCard>
                ) : null
              }
            />
            <div className="flex justify-between gap-3 py-1.5 border-b items-start">
              <span className="text-xs text-muted-foreground shrink-0 flex items-center gap-1"><UserCog className="w-3 h-3" />Project Manager</span>
              <div className="text-right">
                {editingPM ? (
                  <div className="space-y-1.5 text-left">
                    <select
                      className="w-full text-xs border border-input rounded-md px-2 py-1 bg-background"
                      value={pmEmail}
                      onChange={e => {
                        const selected = allUsers.find(u => u.email === e.target.value);
                        setPmEmail(e.target.value);
                        setPmName(selected?.full_name || '');
                      }}
                    >
                      <option value="">— Unassigned —</option>
                      {allUsers.map(u => (
                        <option key={u.id} value={u.email}>{formatPersonName(u.full_name) || u.email}</option>
                      ))}
                    </select>
                    <div className="flex gap-1 justify-end">
                      <button onClick={() => setEditingPM(false)} className="text-xs text-muted-foreground hover:text-foreground px-2 py-0.5 border rounded">Cancel</button>
                      <button onClick={handleSavePM} disabled={savingPM} className="text-xs bg-primary text-primary-foreground px-2 py-0.5 rounded hover:bg-primary/90 flex items-center gap-1 disabled:opacity-50">
                        <Save className="w-3 h-3" />{savingPM ? 'Saving…' : 'Save'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    {quote.project_manager_name ? (
                      <span className="text-xs font-medium text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <User className="w-3 h-3" />{quote.project_manager_name}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">Unassigned</span>
                    )}
                    {(user?.role === 'admin' || user?.role === 'scheduling') && schedulingGate.gatesMet && (
                      <button onClick={() => { setPmName(quote.project_manager_name || ''); setPmEmail(quote.project_manager_email || ''); setEditingPM(true); }} className="text-xs text-muted-foreground hover:text-primary transition-colors underline underline-offset-2">Edit</button>
                    )}
                    {(user?.role === 'admin' || user?.role === 'scheduling') && !schedulingGate.gatesMet && (
                      <span className="text-xs text-amber-600" title={schedulingGate.reason}>🔒</span>
                    )}
                  </div>
                )}
              </div>
            </div>
            {contractorList.length > 0 && (
              <div className="flex justify-between gap-3 py-1.5 border-b">
                <span className="text-xs text-muted-foreground shrink-0 flex items-center gap-1"><HardHat className="w-3 h-3" />Contractor{contractorList.length > 1 ? 's' : ''}</span>
                <div className="text-right space-y-0.5">
                  {contractorList.map((c, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 justify-end">
                      <span className="text-xs font-medium text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <User className="w-3 h-3" />{c.name}
                      </span>
                      {c.trade && <span className="text-xs text-muted-foreground">{c.trade}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <InfoRow
              label="Store"
              value={(() => {
                const name = quote.store_name || lead?.store_name;
                const num = quote.store_number || lead?.store_number;
                if (name && num) return `${name} (#${num})`;
                return name || num || null;
              })()}
            />
            <InfoRow label="Region" value={quote.region} />
            <InfoRow label="District" value={quote.district} />
            <InfoRow label="Quote Date" value={quote.quote_date ? formatLocalDate(quote.quote_date) : null} />
            <InfoRow label="Site Visit" value={quote.site_visit_date ? formatLocalDate(quote.site_visit_date) : null} />
            <InfoRow label="Lead Created" value={lead?.created_date ? format(new Date(lead.created_date), 'MMM d, yyyy') : null} />
            <InfoRow
              label="Sold Date"
              value={
                (quote.status === 'Sold' || quote.status === 'Sold Paid in Full')
                  ? (() => {
                      const soldDate = quote.sold_date || quote.updated_date;
                      return soldDate ? formatLocalDate(soldDate) : null;
                    })()
                  : null
              }
            />
          </Section>

          {/* Job Access Info — from the linked Lead */}
          {lead && (lead.buzz_code || lead.lockbox_code || lead.parking_instructions || lead.secondary_contact) ? (
            <Section title="Job Access Info" icon={KeyRound} defaultOpen={true}>
              <InfoRow label="Buzz Code" value={lead.buzz_code} />
              <InfoRow label="Lockbox Code" value={lead.lockbox_code} />
              <InfoRow label="Secondary Contact" value={lead.secondary_contact} />
              <InfoRow label="Parking Instructions" value={lead.parking_instructions} />
            </Section>
          ) : null}

          {/* Financials — hidden from data_admin and consultants */}
          {user?.role !== 'data_admin' && user?.role !== 'user' && (
          <Section title="Financials" icon={DollarSign} defaultOpen={false}>
            {(() => {
              // Scheduling's condo toggle (falls back to the sales-side one) adds
              // 10% of the Labour scope subtotal.
              const condoEnabled = quote.scope_condo_charge_enabled ?? !!quote.condo_charge_enabled;
              const condoAmount = computeCondoCharge(services, scopeLineItems, condoEnabled);
              const computedMgmtFee = quote.management_fee_enabled
                ? ((quote.management_fee || 0) > 0
                  ? quote.management_fee
                  : services.reduce((sum, s) => {
                      if (!s.include_management_fee) return sum;
                      const scopeTotal = Object.values(s.scope_labour_prices || {}).reduce((a, v) => a + (v || 0), 0);
                      const base = scopeTotal > 0 ? scopeTotal : (s.unit_price || 0);
                      return sum + base * 0.25 * (s.quantity || 1);
                    }, 0))
                : 0;
              return (
                <>
                  <InfoRow label="Service Total" value={formatCurrency(quote.service_total)} />
                  <InfoRow label="Material Total" value={formatCurrency(quote.material_total)} />
                  {quote.management_fee_enabled && <InfoRow label="Management Fee" value={formatCurrency(computedMgmtFee)} />}
                  {condoAmount > 0 && <InfoRow label="Condo Charge (10% Labour)" value={formatCurrency(condoAmount)} />}
                  {quote.permit_enabled && <InfoRow label="Permit" value={formatCurrency(quote.permit_amount)} />}
                  <InfoRow label="Subtotal" value={formatCurrency(quote.subtotal)} />
                  <InfoRow label={`Tax (${quote.tax_rate || 13}%)`} value={formatCurrency(quote.tax_amount)} />
                  <div className="flex justify-between gap-3 pt-2 mt-1 border-t">
                    <span className="text-sm font-bold">Total</span>
                    <span className="text-sm font-bold text-primary">{formatCurrency(quote.total)}</span>
                  </div>
                  {/* AFS change orders roll into this job's contract value. */}
                  {afs.count > 0 && (
                    <>
                      <InfoRow
                        label={`AFS Changes (${afs.count})`}
                        value={<span className={afs.afsTotal < 0 ? 'text-red-600' : ''}>{formatCurrency(afs.afsTotal)}</span>}
                      />
                      <div className="flex justify-between gap-3 pt-2 mt-1 border-t">
                        <span className="text-sm font-bold">Total incl. AFS</span>
                        <span className="text-sm font-bold text-primary">{formatCurrency(afs.contractTotal)}</span>
                      </div>
                    </>
                  )}
                </>
              );
            })()}
            {/* Margin Calculation */}
            {(() => {
              const { totalScopeCosts } = computeTradeCosts(services, scopeLineItems, quote.scope_condo_charge_enabled ?? !!quote.condo_charge_enabled);
              const material = quote.material_total || 0;
              const hdFee = (quote.subtotal || 0) * 0.12;
              const additionalHdFee = (quote.subtotal || 0) * 0.0125;
              const profit = (quote.subtotal || 0) - totalScopeCosts - material - hdFee - additionalHdFee;
              const margin = quote.subtotal > 0 ? (profit / quote.subtotal) * 100 : null;
              const marginColor = margin === null ? 'text-muted-foreground' : margin >= 30 ? 'text-emerald-600' : margin >= 15 ? 'text-amber-600' : 'text-red-500';
              return (
                <div className="mt-3 pt-3 border-t space-y-1">
                  <InfoRow label="HD Fees (13.25%)" value={<span className="text-muted-foreground">−{formatCurrency(hdFee + additionalHdFee)}</span>} />
                  <InfoRow label="Trade Costs" value={<span className="text-muted-foreground">−{formatCurrency(totalScopeCosts)}</span>} />
                  <InfoRow label="Est. Net Profit" value={formatCurrency(profit)} />
                  <div className="flex justify-between gap-3 pt-1 mt-1 border-t">
                    <span className="text-xs font-semibold">Margin</span>
                    <span className={`text-xs font-bold ${marginColor}`}>{margin !== null ? `${margin.toFixed(1)}%` : '—'}</span>
                  </div>
                </div>
              );
            })()}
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
                        {date && <span className="text-muted-foreground">{formatLocalDate(date)}</span>}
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
          )}

          {/* AFS changes stay part of this job, with their own records intact */}
          <AfsChangesCard parentQuote={quote} changes={afs.afsQuotes} />

          {/* Contract Details */}
          <Section title="Contract" icon={PenLine} defaultOpen={false}>
            <InfoRow
              label="Rep Signature"
              value={quote.rep_signature
                ? <span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 className="w-3 h-3" /> Signed{quote.rep_signature_date ? ` · ${formatLocalDate(quote.rep_signature_date)}` : ''}</span>
                : <span className="flex items-center gap-1 text-amber-600"><Clock className="w-3 h-3" /> Awaiting</span>
              }
            />
            <InfoRow
              label="Customer Signature"
              value={(quote.customer_signature || quote.customer_signature_date)
                ? <span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 className="w-3 h-3" /> Signed{quote.customer_signature_date ? ` · ${formatLocalDate(quote.customer_signature_date)}` : ''}</span>
                : <span className="flex items-center gap-1 text-amber-600"><Clock className="w-3 h-3" /> Awaiting</span>
              }
            />
            {quote.customer_printed_name && <InfoRow label="Signed By (Printed)" value={quote.customer_printed_name} />}
            <InfoRow
              label="Signed Contract"
              value={quote.signed_contract_url
                ? (
                  <span className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setPreviewContractDoc(contractDocs.find(d => d.id === 'quote-signed-contract') || { url: quote.signed_contract_url, name: 'Signed contract' })}
                      className="flex items-center gap-1 text-primary underline underline-offset-2"
                    >
                      <Eye className="w-3 h-3" /> Preview
                    </button>
                    <a href={quote.signed_contract_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary underline underline-offset-2"><ExternalLink className="w-3 h-3" /> View Contract</a>
                  </span>
                )
                : <span className="text-muted-foreground">Not uploaded</span>
              }
            />
            {quote.signed_contract_uploaded_by && <InfoRow label="Uploaded By" value={quote.signed_contract_uploaded_by} />}
            {quote.signed_contract_uploaded_date && <InfoRow label="Upload Date" value={formatLocalDate(quote.signed_contract_uploaded_date)} />}
            <InfoRow
              label="Documentation Status"
              value={
                <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${
                  quote.documentation_status === 'complete' ? 'bg-emerald-100 text-emerald-700' :
                  quote.documentation_status === 'flagged' ? 'bg-red-100 text-red-700' :
                  'bg-amber-100 text-amber-700'
                }`}>{quote.documentation_status || 'pending'}</span>
              }
            />
            {quote.documentation_notes && <InfoRow label="Doc Notes" value={quote.documentation_notes} />}

            {contractDocs.length > 0 && (
              <div className="mt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                  Contract Documents ({contractDocs.length})
                </p>
                <div className="space-y-1.5">
                  {contractDocs.map((doc) => (
                    <div key={doc.id} className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate">{doc.name}</p>
                          <p className="text-[10px] text-muted-foreground">{doc.meta}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => setPreviewContractDoc(doc)}>
                          <Eye className="w-3 h-3" /> Preview
                        </Button>
                        <a href={doc.url} target="_blank" rel="noopener noreferrer">
                          <Button variant="ghost" size="sm" className="h-7 px-2"><ExternalLink className="w-3 h-3" /></Button>
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Section>

          {/* Scheduling */}
          <Section title="Scheduling" icon={CalendarDays}>
            {/* Delivery Date (customer-requested) */}
            <div className="flex items-center justify-between gap-3 py-1.5 border-b mb-2">
              <span className="text-xs text-muted-foreground shrink-0 flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5" />Delivery Date
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  className="text-xs border border-input rounded px-2 py-1 bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
                  value={deliveryDate}
                  disabled={!schedulingGate.gatesMet || (user?.role !== 'admin' && user?.role !== 'scheduling')}
                  title={!schedulingGate.gatesMet ? schedulingGate.reason : undefined}
                  onChange={e => {
                    const newDate = e.target.value;
                    setDeliveryDate(newDate);
                    if (newDate === (quote?.customer_delivery_date || '')) return;
                    setSavingDelivery(true);
                    (async () => {
                      try {
                        await base44.functions.invoke('updateSchedulingStep', { quote_id: quoteId, fields: { customer_delivery_date: newDate || null } });
                        queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
                        if (newDate) {
                          try { await base44.functions.invoke('notifyCustomerDeliveryDate', { quoteId, deliveryDate: newDate }); }
                          catch { /* notification is best-effort */ }
                        }
                        toast.success(newDate ? 'Delivery date saved' : 'Delivery date cleared');
                        // Prompt for the delivery time window whenever the delivery
                        // date changes — a first entry and an edit alike — so the
                        // window always matches the date just saved.
                        if (newDate) {
                          setEditingDeliveryTime(true);
                        }
                      } catch (e2) {
                        toast.error(schedulingErrorMessage(e2, 'Failed to save delivery date'));
                      }
                      setSavingDelivery(false);
                    })();
                  }}
                />
                {savingDelivery && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
              </div>
            </div>
            {/* Delivery Time (customer-requested) — clickable to adjust */}
            <div className="flex items-center justify-end gap-1.5 -mt-1 mb-1 text-[11px]">
              {schedulingGate.gatesMet && (user?.role === 'admin' || user?.role === 'scheduling') ? (
                <button
                  type="button"
                  onClick={() => setEditingDeliveryTime(true)}
                  disabled={savingDelivery}
                  title={schedulingGate.gatesMet ? 'Adjust delivery time' : schedulingGate.reason}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary transition-colors disabled:opacity-50"
                >
                  <Clock className="w-3 h-3" />
                  {quote?.customer_delivery_time || 'Set time'}
                  <PenLine className="w-2.5 h-2.5 opacity-60" />
                </button>
              ) : quote?.customer_delivery_time ? (
                <span className="inline-flex items-center gap-1 text-muted-foreground" title="Customer delivery time">
                  <Clock className="w-3 h-3" /> {quote.customer_delivery_time}
                </span>
              ) : null}
            </div>
            {/* Delivery instructions — shown under the delivery time */}
            {quote?.customer_delivery_instructions && (
              <div className="flex justify-end -mt-1 mb-2 text-[11px] text-muted-foreground" title="Customer delivery instructions">
                <span className="text-right max-w-[80%]">{quote.customer_delivery_instructions}</span>
              </div>
            )}
            {/* Job Start Date */}
            <div className="flex items-center justify-between gap-3 py-1.5 border-b mb-2">
              <span className="text-xs text-muted-foreground shrink-0">Job Start Date</span>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  className="text-xs border border-input rounded px-2 py-1 bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
                  value={jobStartDate}
                  disabled={!schedulingGate.gatesMet || !deliveryDate || (user?.role !== 'admin' && user?.role !== 'scheduling')}
                  title={!schedulingGate.gatesMet ? schedulingGate.reason : undefined}
                  onChange={e => setJobStartDate(e.target.value)}
                  onBlur={async () => {
                    if (jobStartDate === (quote?.job_start_date || '')) return;
                    setSavingJobStart(true);
                    try {
                      await base44.functions.invoke('updateSchedulingStep', { quote_id: quoteId, fields: { job_start_date: jobStartDate || null } });
                      if (jobStartDate) {
                        try {
                          const res = await base44.functions.invoke('notifyJobStartDate', { quoteId, startDate: jobStartDate });
                          toast.success(res?.data?.message || 'Saved — Purchasing notified');
                        } catch {
                          toast.success('Job start date saved');
                        }
                      } else {
                        toast.success('Job start date cleared');
                      }
                      // The Schedule Job/Scopes panel reads the same field, so
                      // refresh every quote view, not just this drawer.
                      refreshQuoteCaches(queryClient);
                    } catch (e) {
                      toast.error(schedulingErrorMessage(e, 'Failed to save job start date'));
                    }
                    setSavingJobStart(false);
                  }}
                />
                {savingJobStart && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
              </div>
            </div>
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

          {/* Construction Schedule (Gantt) */}
          <Section title="Construction Schedule" icon={CalendarDays} defaultOpen={!!autoOpenSchedule}>
            <JobSchedulePanel quote={quote} onSaved={() => queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] })} />
          </Section>

          {/* Pending Scope Reviews */}
          {scopeReviews.length > 0 && (
            <Section title={`Scope Reviews (${scopeReviews.length})`} icon={ClipboardList} defaultOpen={true}>
              <div className="space-y-2">
                {scopeReviews.map(r => (
                  <div key={r.id} className={`text-xs rounded-lg p-2.5 border ${
                    r.status === 'Pending' ? 'bg-orange-50 border-orange-200' :
                    r.status === 'Approved' ? 'bg-emerald-50 border-emerald-200' :
                    'bg-red-50 border-red-200'
                  }`}>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold">{r.trade} Scope</span>
                      <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${
                        r.status === 'Pending' ? 'bg-orange-100 text-orange-700' :
                        r.status === 'Approved' ? 'bg-emerald-100 text-emerald-700' :
                        'bg-red-100 text-red-700'
                      }`}>{r.status}</span>
                    </div>
                    {r.requested_by_name && <p className="text-muted-foreground">Requested by {r.requested_by_name}</p>}
                    {r.admin_notes && <p className="mt-1 italic text-muted-foreground">Notes: {r.admin_notes}</p>}
                    {r.reviewed_by_email && <p className="mt-0.5 text-muted-foreground/70">Reviewed by {r.reviewed_by_email}</p>}
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Scope review acknowledgements — Scheduling, PM and Subcontractor each confirm */}
          <div className="px-4 py-2">
            <ScopeReviewAckStatus quote={quote} />
          </div>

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
            <div className="flex justify-end mb-2">
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1 text-orange-700 border-orange-200 hover:bg-orange-50"
                onClick={() => setShowMaterialRequest(true)}
              >
                <PackagePlus className="w-3 h-3" /> Request Material
              </Button>
            </div>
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

          {/* Contractor Messaging Thread */}
          <Section title="Contractor Messages" icon={MessageSquare} defaultOpen={true}>
            <JobMessagingThread quoteId={quoteId} quoteNumber={quote.quote_number} />
          </Section>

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

          {/* Escalations */}
          <Section title={`Escalations (${escalations.length})`} icon={AlertCircle} defaultOpen={true}>
            {escalations.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No escalations for this job.</p>
            ) : (
              <div className="space-y-2">
                {escalations.map(e => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => setPreviewEscalation(e)}
                    title="Open this escalation"
                    className={`w-full text-left text-xs rounded-lg p-2.5 border transition-shadow hover:shadow-sm ${e.status === 'Open' || e.status === 'In Progress' ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'}`}>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold">{e.title}</span>
                      <div className="flex items-center gap-1">
                        <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${
                          e.priority === 'Critical' ? 'bg-red-100 text-red-700' :
                          e.priority === 'High' ? 'bg-orange-100 text-orange-700' :
                          e.priority === 'Medium' ? 'bg-amber-100 text-amber-700' :
                          'bg-slate-100 text-slate-600'
                        }`}>{e.priority}</span>
                        <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${
                          e.status === 'Open' ? 'bg-red-100 text-red-700' :
                          e.status === 'In Progress' ? 'bg-amber-100 text-amber-700' :
                          'bg-emerald-100 text-emerald-700'
                        }`}>{e.status}</span>
                        <Eye className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      </div>
                    </div>
                    {e.description && <p className="text-muted-foreground mt-0.5 line-clamp-2">{e.description}</p>}
                    {e.assigned_to && <p className="mt-1 text-slate-500">Assigned: {e.assigned_to}</p>}
                    {e.date_raised &&                 <p className="mt-0.5 text-slate-400">Raised: {formatLocalDate(e.date_raised)}</p>}
                    {e.resolution_notes && <p className="mt-1 text-emerald-700 italic">Resolution: {e.resolution_notes}</p>}
                  </button>
                ))}
              </div>
            )}
          </Section>

          {/* Invoices — finance & admin only */}
          {['admin', 'finance'].includes(user?.role) && (
            <Section title="Invoices" icon={DollarSign} defaultOpen={false}>
              <JobInvoicesPanel quote={quote} report={report} />
            </Section>
          )}

          {/* Warranties */}
          <Section title={`Warranties (${warranties.length})`} icon={ShieldCheck} defaultOpen={true}>
            {warranties.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No warranties for this job.</p>
            ) : (
              <div className="space-y-2">
                {warranties.map(w => (
                  <div key={w.id} className={`text-xs rounded-lg p-2.5 border ${w.status === 'Claimed' ? 'bg-amber-50 border-amber-200' : w.status === 'Active' ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold">{w.warranty_type} Warranty</span>
                      <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${
                        w.status === 'Active' ? 'bg-emerald-100 text-emerald-700' :
                        w.status === 'Claimed' ? 'bg-amber-100 text-amber-700' :
                        w.status === 'Expired' ? 'bg-slate-100 text-slate-600' :
                        'bg-red-100 text-red-700'
                      }`}>{w.status}</span>
                    </div>
                    {w.start_date && w.end_date && (
                      <p className="text-muted-foreground">{formatLocalDate(w.start_date)} → {formatLocalDate(w.end_date)}</p>
                    )}
                    {w.claim_description && <p className="mt-1 text-amber-700">Claim: {w.claim_description}</p>}
                    {w.notes && <p className="mt-0.5 text-muted-foreground italic">{w.notes}</p>}
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Photos & Drawings */}
          {(() => {
            const leadPhotos = [
              ...(lead?.project_photos || []).map(p => ({ url: p.url, name: p.name || 'Lead Photo' })),
              ...(lead?.project_photo_urls || []).map(url => ({ url, name: 'Lead Photo' })),
            ];
            const quotePhotos = attachments.map(a => ({ url: a.file_url || a.url, name: a.file_name || a.label || 'Attachment', type: a.attachment_type }));
            const poInfoFiles = hdOrderAttachments.map(a => ({ url: a.url, name: `PO Info · ${a.name || 'HD Order Doc'}`, type: 'HD Order' }));
            const allPhotos = [...leadPhotos, ...quotePhotos, ...poInfoFiles].filter(p => p.url);
            if (allPhotos.length === 0) return null;
            return (
              <Section title={`Photos & Drawings (${allPhotos.length})`} icon={Image} defaultOpen={false}>
                <div className="grid grid-cols-3 gap-2">
                  {allPhotos.map((photo, idx) => {
                    const tag = photo.type === 'Drawing' ? { label: 'Drawing', Icon: PenLine, cls: 'bg-blue-600' } :
                                photo.type === 'Material' ? { label: 'Material', Icon: Package, cls: 'bg-amber-600' } :
                                photo.type === 'Photo' ? { label: 'Photo', Icon: Image, cls: 'bg-emerald-600' } :
                                photo.type === 'HD Order' ? { label: 'HD', Icon: FileText, cls: 'bg-slate-600' } : null;
                    return (
                    <a
                      key={idx}
                      href={photo.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="relative group rounded-lg overflow-hidden border bg-muted aspect-square block"
                      title={photo.name}
                    >
                      <img
                        src={photo.url}
                        alt={photo.name}
                        className="w-full h-full object-cover group-hover:opacity-80 transition-opacity"
                        onError={e => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'flex'; }}
                      />
                      <div className="hidden absolute inset-0 items-center justify-center bg-muted flex-col gap-1 p-2">
                        <ExternalLink className="w-4 h-4 text-muted-foreground" />
                        <span className="text-[10px] text-muted-foreground text-center truncate w-full">{photo.name}</span>
                      </div>
                      {tag && (
                        <span className={`absolute top-1 left-1 inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-medium text-white ${tag.cls}`}>
                          <tag.Icon className="w-2.5 h-2.5" />{tag.label}
                        </span>
                      )}
                      <div className="absolute bottom-0 inset-x-0 bg-black/50 text-white text-[10px] px-1.5 py-0.5 truncate opacity-0 group-hover:opacity-100 transition-opacity">
                        {photo.name}
                      </div>
                    </a>
                    );
                  })}
                </div>
              </Section>
            );
          })()}

          {/* Lead Project Overview */}
          {customerQuotes.length > 0 && (
            <Section title={`Project Overview (${customerQuotes.length} quotes)`} icon={FileText} defaultOpen={false}>
              <div className="space-y-2">
                {customerQuotes.map(q => (
                  <div key={q.id} className={`text-xs rounded-lg p-2.5 border ${q.id === quoteId ? 'bg-primary/5 border-primary/30' : 'bg-muted/30 border-border/50'}`}>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono font-semibold text-primary">{q.quote_number}</span>
                      <div className="flex items-center gap-1.5">
                        <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${
                          q.status === 'Sold' || q.status === 'Sold Paid in Full' ? 'bg-emerald-100 text-emerald-700' :
                          q.status === 'Cancelled' || q.status === 'Merged' ? 'bg-slate-100 text-slate-600' :
                          'bg-amber-100 text-amber-700'
                        }`}>{q.status}</span>
                        {q.id === quoteId && <span className="text-[10px] text-primary font-medium">Current</span>}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>{q.renovation_type || '—'}</span>
                      <span className="font-medium text-foreground">{formatCurrency(q.total)}</span>
                    </div>
                    <div className="flex items-center justify-between mt-0.5">
                      {q.quote_date ? <p className="text-muted-foreground/70">{formatLocalDate(q.quote_date)}</p> : <span />}
                      {q.signed_contract_url && (
                        <button
                          type="button"
                          onClick={() => setPreviewContractDoc({
                            url: q.signed_contract_url,
                            name: `Signed contract · ${q.quote_number || ''}`.trim(),
                          })}
                          className="text-[10px] text-primary hover:underline inline-flex items-center gap-0.5"
                        >
                          <Eye className="w-2.5 h-2.5" /> Preview contract
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Lead Activity Log */}
          {leadActivities.length > 0 && (
            <Section title={`Lead Activity (${leadActivities.length})`} icon={Clock} defaultOpen={false}>
              <div className="relative">
                <div className="absolute left-3 top-0 bottom-0 w-px bg-border" />
                <div className="space-y-3">
                  {leadActivities.map(a => {
                    const icons = {
                      phone_call: <PhoneCall className="w-3.5 h-3.5 text-blue-500" />,
                      follow_up: <CalendarClock className="w-3.5 h-3.5 text-amber-500" />,
                      email: <Mail className="w-3.5 h-3.5 text-purple-500" />,
                      status_change: <ArrowRight className="w-3.5 h-3.5 text-emerald-500" />,
                      note: <MessageSquare className="w-3.5 h-3.5 text-muted-foreground" />,
                    };
                    return (
                      <div key={a.id} className="flex gap-3 pl-1">
                        <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center shrink-0 relative z-10 border-2 border-background">
                          {icons[a.type] || <MessageSquare className="w-3 h-3" />}
                        </div>
                        <div className="flex-1 bg-muted/30 rounded-lg px-3 py-2 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-medium">{a.title || a.type}</p>
                            <span className="text-[10px] text-muted-foreground shrink-0">
                              {a.created_date ? formatDistanceToNow(new Date(a.created_date), { addSuffix: true }) : ''}
                            </span>
                          </div>
                          {a.notes && <p className="text-xs text-muted-foreground mt-0.5">{a.notes}</p>}
                          <p className="text-[10px] text-muted-foreground/60 mt-0.5">by {a.actor_name || a.actor_email}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Section>
          )}

          {/* Communications — outbound sends + inbound replies thread */}
          <Section title={`Communications (${emailLogs.length})`} icon={MessageSquare} defaultOpen={true}>
            <JobCommunicationsPanel emailLogs={emailLogs} quote={quote} />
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

      <MaterialRequestDialog
        open={showMaterialRequest}
        onClose={() => setShowMaterialRequest(false)}
        quote={quote}
        onSubmitted={() => queryClient.invalidateQueries({ queryKey: ['drawer-materials', quoteId] })}
      />

      <DeliveryTimePromptDialog
        open={editingDeliveryTime}
        onOpenChange={(v) => !v && setEditingDeliveryTime(false)}
        quote={quote}
        startDate={jobStartDate}
        deliveryDate={deliveryDate || quote?.customer_delivery_date || ''}
        onSaved={(t, instr, tEnd) => handleSaveDeliveryTime(t, instr, tEnd)}
      />

      <ContractDocumentPreview doc={previewContractDoc} onClose={() => setPreviewContractDoc(null)} />

      <EscalationPreviewDialog
        escalation={previewEscalation}
        open={!!previewEscalation}
        onOpenChange={(v) => !v && setPreviewEscalation(null)}
      />
    </div>
  );
}