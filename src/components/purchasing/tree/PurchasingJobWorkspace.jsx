import React, { useState, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ExternalLink, CheckCircle2, Circle, AlertTriangle, ShieldCheck, Truck, Clock, Plus, Send, FileText, Loader2, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { fetchAllVendors } from '@/lib/vendorList';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { readinessColor, daysUntilStart, getJobStartDate } from '@/lib/purchasingChecklist';
import { CHECKLIST_STEPS } from '@/components/purchasing/PurchasingChecklist';
import { computePurchasingChecklistSteps } from '@/lib/purchasingChecklistSteps';
import { formatCurrency } from '@/lib/quoteUtils';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { buildPOHtml, resolvePOVendor } from '@/lib/buildPOHtml';
import JobMaterialOrdersChecklist from './JobMaterialOrdersChecklist';
import JobOrdersPanel from './JobOrdersPanel';
import JobMaterialsList from './JobMaterialsList';
import { useAfsChanges } from '@/lib/useAfsChanges';
import { splitChildOrders } from '@/lib/purchasingAfsMaterials';
import JobAttachmentsPanel from './JobAttachmentsPanel';
import PoIframeModal from './PoIframeModal';
import JobDiscussionPanel from '@/components/shared/JobDiscussionPanel';
import CreateStandalonePODialog from './CreateStandalonePODialog';
import SendPODialog from '@/components/materialorders/SendPODialog';
import POModalPreview from '@/components/materialorders/POModalPreview';
import PurchasingActionMenu from '@/components/purchasing/PurchasingActionMenu';
import { formatPersonName } from '@/lib/displayName';

function ReadinessBar({ pct, readyForStart, completedCount, totalCount, effective }) {
  const c = readinessColor(pct);
  const bar = { emerald: 'bg-emerald-500', blue: 'bg-blue-500', amber: 'bg-amber-500', red: 'bg-red-500' }[c];
  const trigger = (
    <div className="flex-1 flex items-center gap-3 cursor-help">
      <div className="flex-1 h-2.5 rounded-full bg-muted overflow-hidden">
        <div className={`h-full ${bar} transition-all`} style={{ width: `${pct}%` }} />
      </div>
      {completedCount != null && totalCount != null && (
        <span className="text-xs font-medium text-muted-foreground tabular-nums whitespace-nowrap">{completedCount}/{totalCount}</span>
      )}
      <span className="text-sm font-bold w-10 text-right tabular-nums">{pct}%</span>
    </div>
  );
  return (
    <div className="flex items-center gap-3">
      {effective ? (
        <TooltipProvider delayDuration={150} skipDelayDuration={0}>
          <Tooltip>
            <TooltipTrigger asChild>{trigger}</TooltipTrigger>
            <TooltipContent side="bottom" align="start" className="max-w-xs p-0 bg-card text-card-foreground border shadow-lg">
              <div className="px-3 py-2 border-b border-border">
                <div className="text-xs font-semibold">Material Orders Checklist</div>
                <div className="text-[10px] text-muted-foreground">{completedCount}/{totalCount} steps complete</div>
              </div>
              <ul className="py-1">
                {CHECKLIST_STEPS.map(s => {
                  const done = !!effective[s.key];
                  return (
                    <li key={s.key} className="flex items-center gap-2 px-3 py-1">
                      {done
                        ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        : <Circle className="w-3.5 h-3.5 text-muted-foreground/40 shrink-0" />}
                      <span className={`text-xs ${done ? 'text-foreground' : 'text-muted-foreground'}`}>{s.label}</span>
                    </li>
                  );
                })}
              </ul>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : trigger}
      {readyForStart ? (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
          <ShieldCheck className="w-3.5 h-3.5" /> Ready for Start
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
          <AlertTriangle className="w-3.5 h-3.5" /> Not Ready
        </span>
      )}
    </div>
  );
}

export default function PurchasingJobWorkspace({ job, canEdit, onSaveOverride, orders, childOrders = [], childQuoteByOrder = {} }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [poIframe, setPoIframe] = useState(null);
  const [showCreatePO, setShowCreatePO] = useState(false);
  const [createdPO, setCreatedPO] = useState(null);
  const [createdMaterials, setCreatedMaterials] = useState([]);
  const [sendOpen, setSendOpen] = useState(false);
  const [previewPO, setPreviewPO] = useState(null);
  const [sending, setSending] = useState(false);
  const sendPORef = useRef(null);

  const openPo = (orderId, title) => setPoIframe({ orderId, title });

  // Open the full PO page fast: seed the already-loaded quote + materials into
  // the query cache so the MaterialOrder page renders instantly, then navigate
  // (background revalidation fills in the rest). Avoids the iframe re-bootstrap.
  const openPOPage = (quoteId, quote, lineItems) => {
    if (quote) queryClient.setQueryData(['quote', quoteId], [quote]);
    if (lineItems) queryClient.setQueryData(['materialLines', quoteId], lineItems);
    navigate(`/material-order/${quoteId}`);
  };

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: fetchAllVendors,
  });
  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 500),
  });

  // AFS changes made after signing — their materials are listed with the
  // parent job's materials instead of on an AFS purchase order of their own.
  const { rows: afsRows } = useAfsChanges(job?.quote?.id);
  const { otherChildOrders } = splitChildOrders(childOrders, childQuoteByOrder);

  const vendorMap = useMemo(() => {
    const map = {};
    vendors.forEach(v => { map[v.id] = v; if (v.name) map[v.name] = v; });
    return map;
  }, [vendors]);

  const createdTotal = useMemo(() => createdMaterials.reduce((s, m) => s + ((m.unit_price || 0) * (m.quantity || 1)), 0), [createdMaterials]);
  const previewHtml = useMemo(() => {
    if (!previewPO) return '';
    const poMaterials = createdPO?.id === previewPO.id ? createdMaterials : [];
    if (!poMaterials.length) return '';
    const vendor = previewPO.vendor_name ? (vendorMap[previewPO.vendor_name] || { name: previewPO.vendor_name, email: previewPO.vendor_email || null, phone: null, address: null }) : null;
    return buildPOHtml(previewPO, poMaterials, null, vendor, previewPO.brand || 'TriCoast');
  }, [previewPO, createdPO, createdMaterials, vendorMap]);

  if (!job) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center text-muted-foreground p-8">
        <Circle className="w-10 h-10 text-muted-foreground/30 mb-3" />
        <p className="text-sm">Select a job from the tree to see its purchasing checklist.</p>
      </div>
    );
  }
  const { quote: q, checklist } = job;
  const start = getJobStartDate(q);
  const days = daysUntilStart(q);
  const contractors = (q.trade_contractors && Object.values(q.trade_contractors).filter(Boolean)) || [];

  const moChecklist = computePurchasingChecklistSteps({
    quote: q,
    report: job.report,
    materialOrder: orders[0],
    materialLineItems: job.lineItems,
    roughMaterialLists: job.roughLists,
  });

  const handleCreated = (po, mats) => {
    setCreatedPO(po);
    setCreatedMaterials(mats);
  };

  const sendPOEmail = async (toEmail, ccEmails, message, selectedStore, selectedVendor, customerAddress, brand) => {
    const po = sendPORef.current;
    if (!po) return;
    setSendOpen(false);
    setSending(true);
    try {
      const poMaterials = createdPO?.id === po.id ? createdMaterials : [];
      const effectiveVendor = resolvePOVendor(po, poMaterials, selectedVendor, vendorMap);
      const storeLabel = selectedStore ? ` — Store #${selectedStore.store_number} ${selectedStore.store_name}` : '';
      const messageBlock = message ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${message}</p>` : '';
      const vendorBlock = effectiveVendor ? `<p><strong>Vendor:</strong> ${effectiveVendor.name}${effectiveVendor.phone ? ` &middot; ${effectiveVendor.phone}` : ''}${effectiveVendor.email ? ` &middot; ${effectiveVendor.email}` : ''}</p>` : '';
      const brandLabel = (brand || po.brand) === 'Cerastone' ? 'Cera Stone' : 'Tri Coast Renovations';
      const body = `<p>Please find the attached Purchase Order <strong>${po.order_number}</strong> for <strong>${po.customer_name}</strong>.</p>${vendorBlock}${messageBlock}<p>Best regards,<br/>${brandLabel}<br/>+1 (888) 510-7366</p>`;
      const poHtml = buildPOHtml(
        { ...po, customer_address: customerAddress != null ? customerAddress : po.customer_address },
        poMaterials,
        selectedStore,
        effectiveVendor,
        brand || po.brand || 'TriCoast'
      );
      const recipients = [toEmail, ...ccEmails].filter(Boolean);
      if (effectiveVendor) {
        try {
          await base44.entities.MaterialOrder.update(po.id, { vendor_name: effectiveVendor.name, vendor_email: effectiveVendor.email || '' });
          queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
        } catch { /* non-fatal */ }
      }
      // The PO waits out its undo window: the backend marks the lines and the order
      // as sent when the email genuinely leaves, so an undo leaves them untouched.
      const res = await base44.functions.invoke('sendPOEmail', {
        to: recipients,
        subject: `Purchase Order ${po.order_number} — ${po.customer_name}${storeLabel} from ${brandLabel}`,
        body,
        po_html: poHtml,
        po_filename: `${po.order_number}.pdf`,
        quote_number: po.order_number,
        customer_name: po.customer_name,
        post_send: {
          material_ids: poMaterials.map(m => m.id).filter(Boolean),
          order_ids: po.id ? [po.id] : [],
          recipient: recipients.join(', '),
        },
      });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast.success(res?.data?.queued
        ? `PO queued for ${recipients.join(', ')} — ${res.data.delay_seconds ?? 45}s to undo`
        : `PO sent to ${recipients.join(', ')}`);
    } catch { toast.error('Failed to send PO'); } finally { setSending(false); }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Sticky header */}
      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b pb-3 mb-3 pt-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{q.quote_number || '—'}</span>
              <h3 className="font-bold text-base truncate">{q.customer_name}</h3>
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              {q.renovation_type}{q.customer_address ? ` · ${q.customer_address}` : ''}
              {otherChildOrders.length > 0 && (
                <span className="ml-2 inline-flex items-center gap-1 text-primary/80 font-medium">
                  +{otherChildOrders.length} add-on PO{otherChildOrders.length !== 1 ? 's' : ''}
                </span>
              )}
              {childOrders.length > otherChildOrders.length && (
                <span className="ml-2 inline-flex items-center gap-1 text-purple-700 font-medium">
                  {childOrders.length - otherChildOrders.length} AFS folded in
                </span>
              )}
            </div>
          </div>
          <div className="flex gap-1.5 shrink-0">
            {/* PO operations (send, download, Outlook draft, rough materials,
                online order date, materials arrived) used to require leaving the
                hub for the PO page — they are available right here instead. */}
            {canEdit && <PurchasingActionMenu quote={q} materialOrder={orders[0]} compact />}
            {canEdit && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                title="Create a standalone purchase order pre-filled with this job's details (not linked to the quote)"
                onClick={() => setShowCreatePO(true)}
              >
                <Plus className="w-3.5 h-3.5" /> Standalone PO
              </Button>
            )}
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => openPOPage(q.id, q, job.lineItems)}>
              <ExternalLink className="w-3.5 h-3.5" /> PO Page
            </Button>
          </div>
        </div>
        {/* Meta grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2.5 text-xs">
          <div><span className="text-muted-foreground">Consultant:</span> <span className="font-medium">{formatPersonName(q.sales_rep_name) || '—'}</span></div>
          <div><span className="text-muted-foreground">PM:</span> <span className="font-medium">{q.project_manager_name || '—'}</span></div>
          <div><span className="text-muted-foreground">Contractor:</span> <span className="font-medium truncate">{contractors[0] || '—'}{contractors.length > 1 ? ` +${contractors.length - 1}` : ''}</span></div>
          <div><span className="text-muted-foreground">Start:</span> <span className={`font-medium ${days !== null && days < 0 ? 'text-red-600' : ''}`}>{start || '—'}{days !== null ? ` (${days < 0 ? `${Math.abs(days)}d late` : `${days}d`})` : ''}</span></div>
        </div>
        {(q.customer_delivery_date || q.customer_delivery_time || q.customer_delivery_instructions) && (
          <div className="mt-2 flex items-start gap-2 text-xs">
            <Truck className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="text-muted-foreground">Delivery (set by Scheduling): </span>
              <span className="font-medium">{q.customer_delivery_date || '—'}</span>
              {q.customer_delivery_time && (
                <span className="inline-flex items-center gap-1 ml-2">
                  <Clock className="w-3 h-3 text-muted-foreground" />
                  <span className="font-medium">{q.customer_delivery_time}</span>
                </span>
              )}
              {q.customer_delivery_instructions && (
                <div className="text-muted-foreground italic mt-0.5">"{q.customer_delivery_instructions}"</div>
              )}
            </div>
          </div>
        )}
        <div className="mt-2.5">
          <ReadinessBar
            pct={moChecklist.pct}
            readyForStart={moChecklist.allDone}
            completedCount={moChecklist.completedCount}
            totalCount={CHECKLIST_STEPS.length}
            effective={moChecklist.effective}
          />
        </div>
      </div>

      {/* Newly created standalone PO confirmation card */}
      {createdPO && (
        <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5 mb-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-emerald-800">
              Standalone PO created: <span className="font-mono">{createdPO.order_number}</span>
            </div>
            <div className="text-[11px] text-emerald-700">
              {createdPO.customer_name} · {createdMaterials.length} item(s) · {formatCurrency(createdTotal)} · not linked to quote
            </div>
          </div>
          <div className="flex gap-1 shrink-0">
            <Button size="sm" variant="outline" className="h-7 px-2 gap-1 text-xs" onClick={() => setPreviewPO(createdPO)}>
              <FileText className="w-3.5 h-3.5" /> Preview
            </Button>
            <Button
              size="sm"
              className="h-7 px-2 gap-1 text-xs"
              disabled={sending}
              onClick={() => { sendPORef.current = createdPO; setSendOpen(true); }}
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Send to Vendor
            </Button>
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setCreatedPO(null); setCreatedMaterials([]); }}>
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Exceptions banner */}
      {checklist.exceptions > 0 && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span className="text-xs text-red-700 font-medium">{checklist.exceptions} blocking exception(s) — see Exceptions section.</span>
        </div>
      )}

      {/* Material Orders Purchasing Checklist (replaces the old readiness accordion) */}
      <div className="space-y-2 overflow-y-auto pr-1">
        <JobMaterialOrdersChecklist
          quote={q}
          report={job.report}
          materialOrder={orders[0]}
          materialLineItems={job.lineItems}
          roughMaterialLists={job.roughLists}
          canEdit={canEdit}
        />
        <JobMaterialsList lineItems={job.lineItems} afsRows={afsRows} />
        <JobOrdersPanel
          orders={orders}
          childOrders={childOrders}
          childQuoteByOrder={childQuoteByOrder}
          onEdit={(id) => {
            const allOrders = [...orders, ...childOrders];
            openPo(id, `Edit PO · ${allOrders.find(o => o.id === id)?.order_number || ''}`);
          }}
        />
        <JobAttachmentsPanel orders={orders} quoteId={q.id} quoteNumber={q.quote_number} canEdit={canEdit} />
        <JobDiscussionPanel quoteId={q.id} />
      </div>
      <PoIframeModal orderId={poIframe?.orderId} title={poIframe?.title} onClose={() => setPoIframe(null)} />

      <CreateStandalonePODialog
        open={showCreatePO}
        onClose={() => setShowCreatePO(false)}
        job={job}
        vendors={vendors}
        stores={storeCatalog}
        onCreated={handleCreated}
      />

      <SendPODialog
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        onSend={sendPOEmail}
        sending={sending}
        defaultEmail={sendPORef.current?.vendor_email || sendPORef.current?.customer_email || ''}
        poNumber={sendPORef.current?.order_number || ''}
        poDetails={sendPORef.current ? {
          quoteNumber: sendPORef.current.order_number,
          customerName: sendPORef.current.customer_name,
          total: createdTotal,
          itemCount: createdMaterials.length,
        } : null}
        vendors={vendors.filter(v => v.email)}
        stores={storeCatalog}
        defaultCustomerAddress={sendPORef.current?.customer_address || ''}
        showBrandPicker
        initialBrand={sendPORef.current?.brand || 'TriCoast'}
        onBuildPreview={(selectedStore, selectedVendor, customerAddress, brand) => {
          const po = sendPORef.current;
          if (!po) return '<p style="font-family:Arial;padding:24px;color:#888">No PO selected.</p>';
          const poMats = createdMaterials;
          if (!poMats.length) return '<p style="font-family:Arial;padding:24px;color:#888">No materials on this PO.</p>';
          return buildPOHtml(
            { ...po, customer_address: customerAddress != null ? customerAddress : po.customer_address },
            poMats,
            selectedStore,
            resolvePOVendor(po, poMats, selectedVendor, vendorMap),
            brand || po.brand || 'TriCoast'
          );
        }}
      />

      <POModalPreview
        open={!!previewPO}
        onClose={() => setPreviewPO(null)}
        poHtml={previewHtml}
        title={previewPO ? `PO — ${previewPO.order_number} (${previewPO.customer_name})` : ''}
      />
    </div>
  );
}