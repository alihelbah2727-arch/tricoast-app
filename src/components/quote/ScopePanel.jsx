import React, { useState, useRef, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import {
  FileText, HardHat, Plus, Trash2, ChevronDown, ChevronRight,
  Send, Upload, Image as ImageIcon, Loader2, UserCheck, Save, X, CalendarDays, AlertCircle, EyeOff, Download, CheckSquare, MessageSquare, Eye
} from 'lucide-react';
import JobCommunicationsPanel from '@/components/scheduling/JobCommunicationsPanel';
import { DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { CONSTRUCTION_ORDER, formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { getScopeDesc } from '@/lib/getScopeDesc';
import { buildScopePriceIndex, contractorScopePricePatch } from '@/lib/contractorScopePricing';
import { scopeDocServices } from '@/lib/afsScope';
import useAfsPricedServices from '@/lib/useAfsPricedServices';
import { afsOriginalServiceName } from '@/lib/afsTradePricing';
import SendScopeDialog from '@/components/quote/SendScopeDialog';
import { logScopeAudit } from '@/lib/scopeAuditLog';
import { isHeicFile, heicFileToPdf } from '@/lib/heicToPdf';
import AttachmentLightbox from '@/components/quote/AttachmentLightbox';
import TradeScheduleDialog from '@/components/quote/TradeScheduleDialog';
import ScheduleAllTradesDialog from '@/components/quote/ScheduleAllTradesDialog';
import AllOptionsDialog from '@/components/quote/AllOptionsDialog';
import ScopePreviewSendDialog from '@/components/quote/ScopePreviewSendDialog';
import { fetchPoAttachments, isImageFile } from '@/lib/jobAttachments';
import { toast } from 'sonner';


const _fmtPrice = (v) => `$${(Number(v) || 0).toFixed(2)}`;

function describeScopeChange(oldItem, newItem, trade, label) {
  const name = label || newItem.line_item_name || newItem.description || '';
  const oldPrice = oldItem?.scope_labour_prices?.[trade] ?? 0;
  const newPrice = newItem.scope_labour_prices?.[trade] ?? 0;
  const oldQty = oldItem?.quantity ?? 1;
  const newQty = newItem.quantity ?? 1;
  const parts = [];
  if (oldPrice !== newPrice) parts.push(`price ${_fmtPrice(oldPrice)} → ${_fmtPrice(newPrice)}`);
  if (oldQty !== newQty) parts.push(`qty ${oldQty} → ${newQty}`);
  if ((oldItem?.include_management_fee ?? false) !== (newItem.include_management_fee ?? false)) parts.push(`mgmt fee ${newItem.include_management_fee ? 'on' : 'off'}`);
  if ((oldItem?.is_hidden_from_subcontractor ?? false) !== (newItem.is_hidden_from_subcontractor ?? false)) parts.push(`hidden ${newItem.is_hidden_from_subcontractor ? 'on' : 'off'}`);
  if ((oldItem?.assigned_contractor_name || '') !== (newItem.assigned_contractor_name || '')) {
    parts.push(`contractor ${oldItem?.assigned_contractor_name || 'none'} → ${newItem.assigned_contractor_name || 'none'}`);
  }
  return `"${name}" ${parts.length ? parts.join('; ') : 'updated'}`;
}

const TRADE_COLORS = {
  Labour:     { hex: '#DC2626', bg: 'bg-red-50',     text: 'text-red-700',     border: 'border-red-200' },
  Plumbing:   { hex: '#7C3AED', bg: 'bg-violet-50',  text: 'text-violet-700',  border: 'border-violet-200' },
  Electrical: { hex: '#EA580C', bg: 'bg-orange-50',  text: 'text-orange-700',  border: 'border-orange-200' },
  HVAC:       { hex: '#1B8A4A', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
};

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

export default function ScopePanel({ quote, services, afsServices = [], onQuoteUpdate, onServicesSaved, isSalesRep = false, buildGeneralLabourHtml, onSendGeneralLabour, suggestedScheduleDate, autoOpenSchedule = false, autoOpenPreviewTrade = null, isScheduling = false, servicesLoadError, attachments = [], scopeLineItems = [], scopeReviews = [], refetchScopeLineItems = async () => {}, refetchAttachments = async () => {}, contractors: providedContractors = null, emailLogs: providedEmailLogs }) {
  const { user } = useAuth();
  const actor = { email: user?.email || '', name: user?.full_name || user?.display_name || user?.email || '' };
  const audit = (trade, action, description) => logScopeAudit({ quote, trade, action, description, actor });
  const queryClient = useQueryClient();
  // Record a scope send on the Quote so the Scheduling Actions green trade
  // chips light up no matter which surface the send originated from (the
  // Scope Documents panel here, or the Scheduling Actions menu itself).
  const recordScopeSent = async (tradeName, optionLabel, sentTo) => {
    try {
      const current = new Set(quote.scope_sent_trades || []);
      current.add(tradeName);
      const versions = { ...(quote.scope_sent_versions || {}) };
      const prior = Array.isArray(versions[tradeName]) ? versions[tradeName] : (versions[tradeName] ? [versions[tradeName]] : []);
      versions[tradeName] = [...prior, { option: optionLabel || '', sent_at: new Date().toISOString(), sent_to: sentTo || '' }];
      await base44.entities.Quote.update(quote.id, {
        scope_sent_trades: Array.from(current),
        scope_sent_versions: versions,
      });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quote', quote.id] });
    } catch (e) {
      console.error('Failed to record scope send', e);
    }
  };
  const [expandedTrade, setExpandedTrade] = useState(null);
  const [editItems, setEditItems] = useState({});
  const [savingTrade, setSavingTrade] = useState(null);
  const [sendScopeOpen, setSendScopeOpen] = useState(false);
  const [sendScopeTrade, setSendScopeTrade] = useState(null);
  const [sendScopeItems, setSendScopeItems] = useState([]);
  const sendScopeItemsRef = React.useRef([]);
  const [sendScopeConfig, setSendScopeConfig] = useState({ priceMode: 'full', showLineAmounts: true, showTotals: true });
  const [sendLineAmounts, setSendLineAmounts] = useState(false);
  const [commsOpen, setCommsOpen] = useState(true);

  // Communications thread (scope sends + inbound replies) for this quote —
  // shown to scheduling/admin so they can track contractor replies right
  // inside the Scope Documents by Trade panel.
  const canSeeComms = isScheduling || user?.role === 'admin' || user?.role === 'data_admin';
  // When the scheduling slide panel passes pre-fetched emailLogs (from the
  // batched service-role getScopePanelData call), use them directly and skip
  // the browser-side EmailLog.filter — that user-context call trips the
  // Scheduling role's per-minute rate limit on a fresh page load and silently
  // returns [], making the Communications thread vanish after a refresh.
  const { data: fetchedEmailLogs } = useQuery({
    queryKey: ['scope-panel-email-logs', quote.id],
    queryFn: () => base44.entities.EmailLog.filter({ quote_id: quote.id }, '-created_date', 200),
    enabled: !!quote.id && canSeeComms && providedEmailLogs === undefined,
  });
  const emailLogs = providedEmailLogs !== undefined ? providedEmailLogs : (fetchedEmailLogs || []);
  const scopeComms = emailLogs || [];
  const replyCount = scopeComms.filter(l => l.direction === 'inbound').length;

  const SEND_CONFIGS = [
    { label: 'Totals & Mgmt Fee', priceMode: 'full', showTotals: true, hideMgmtFee: false },
    { label: 'Totals Only', priceMode: 'full', showLineAmounts: false, showTotals: true, hideMgmtFee: true },
    { label: 'Mgmt Fee Only', priceMode: 'mgmt_only', showLineAmounts: false, showTotals: true, hideMgmtFee: false },
    { label: 'All Options (Preview)', priceMode: 'all', showLineAmounts: false, showTotals: true, isMultiOption: true, hideMgmtFee: false },
  ];

  const openSendDialog = (trade, config) => {
    const tradeItems = getTradeItems(trade);
    sendScopeItemsRef.current = tradeItems;
    setSendScopeItems(tradeItems);
    setSendScopeTrade(trade);
    setSendScopeConfig({ ...config, hideMgmtFeeFromItems: config.hideMgmtFee ?? false });
    setSendScopeOpen(true);
  };

  const [allOptionsOpen, setAllOptionsOpen] = useState(false);
  const [allOptionsTrade, setAllOptionsTrade] = useState(null);
  const [previewSendOpen, setPreviewSendOpen] = useState(!!autoOpenPreviewTrade);
  const [previewSendTrade, setPreviewSendTrade] = useState(autoOpenPreviewTrade || null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleTrade, setScheduleTrade] = useState(null);
  const [scheduleAllOpen, setScheduleAllOpen] = useState(autoOpenSchedule);
  const [localStartDates, setLocalStartDates] = useState(quote?.trade_start_dates || {});
  // Scheduling-only condo surcharge toggle, decoupled from the Quote Builder's
  // sales-side condo_charge_enabled. Until scheduling sets it, fall back to the
  // sales-side value so existing jobs keep their previous behaviour.
  const [condoEnabled, setCondoEnabled] = useState(
    quote?.scope_condo_charge_enabled ?? !!quote?.condo_charge_enabled
  );
  const [localMgmtFeeEnabled, setLocalMgmtFeeEnabled] = useState(!!quote?.management_fee_enabled);

  const getScheduleLabel = (trade) => {
    const entry = localStartDates[trade];
    if (!entry) return 'Schedule';
    const date = typeof entry === 'object' ? entry.date : entry;
    const type = typeof entry === 'object' ? entry.type : 'tentative';
    if (!date) return 'Schedule';
    return type === 'tentative' ? `~${date}` : date;
  };

  // Unified output options — govern screen preview, PDF generation, and Send
  // priceMode: 'full' | 'mgmt_only' | 'none'
  const [priceMode, setPriceMode] = useState('full');
  const [showLineAmounts, setShowLineAmounts] = useState(true);
  const [showTotals, setShowTotals] = useState(true);
  const [hideMgmtFeeFromItems, setHideMgmtFeeFromItems] = useState(false);
  const [attachQuotePdf, setAttachQuotePdf] = useState(false);

  // Derived booleans for convenience
  const showFinancials = priceMode !== 'none';
  const sendPriceMode = priceMode;
  const sendHideMgmtFeeFromItems = hideMgmtFeeFromItems;
  const sendAttachQuotePdf = attachQuotePdf;

  const [sendGenLabourOpen, setSendGenLabourOpen] = useState(false);
  const [sendGenLabourConfig, setSendGenLabourConfig] = useState({ priceMode: 'full', showTotals: true, hideMgmtFee: false });

  const [sendingReview, setSendingReview] = useState(null); // trade being sent for review
  const [sentReviews, setSentReviews] = useState(new Set()); // trades that have been sent this session

  const sendForAdminReview = async (trade) => {
    setSendingReview(trade);
    toast.success(`${trade} scope review request sent to admin`);
    try {
      const reviewerName = user?.full_name || user?.email || 'Scheduling';
      const appUrl = window.location.origin;
      const quoteLink = `${appUrl}/quote/${quote.id}`;

      // Create a ScopeReview entity record so it shows in Approvals dashboard
      await base44.entities.ScopeReview.create({
        quote_id: quote.id,
        quote_number: quote.quote_number || '',
        customer_name: quote.customer_name,
        customer_address: quote.customer_address || '',
        renovation_type: quote.renovation_type || '',
        trade,
        requested_by_email: user?.email || '',
        requested_by_name: reviewerName,
        status: 'Pending',
      });
      audit(trade, 'review_requested', `${reviewerName} requested admin review`);

      // Email all admins
      const allUsers = await base44.entities.User.filter({ role: 'admin' });
      if (allUsers.length) {
        const emailBody = `
<div style="font-family:Arial,sans-serif;max-width:700px;margin:0 auto;color:#222;">
  <div style="background:#1e3a5f;padding:20px;border-radius:8px 8px 0 0;">
    <h2 style="color:#fff;margin:0;font-size:18px;">📋 Scope Review Request</h2>
    <p style="color:#94b4d1;margin:4px 0 0;font-size:13px;">From Scheduling — action required</p>
  </div>
  <div style="border:1px solid #e2e8f0;border-top:none;border-radius:0 0 8px 8px;padding:24px;">
    <p style="margin:0 0 16px;"><strong>${reviewerName}</strong> is requesting your review of the <strong>${trade}</strong> scope for:</p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
      <tr><td style="padding:8px 12px;border:1px solid #e2e8f0;color:#666;width:140px;">Customer</td><td style="padding:8px 12px;border:1px solid #e2e8f0;font-weight:bold;">${quote.customer_name}</td></tr>
      <tr><td style="padding:8px 12px;border:1px solid #e2e8f0;color:#666;">Quote Number</td><td style="padding:8px 12px;border:1px solid #e2e8f0;">${quote.quote_number || '—'}</td></tr>
      <tr><td style="padding:8px 12px;border:1px solid #e2e8f0;color:#666;">Renovation</td><td style="padding:8px 12px;border:1px solid #e2e8f0;">${quote.renovation_type || '—'}</td></tr>
      <tr><td style="padding:8px 12px;border:1px solid #e2e8f0;color:#666;">Trade</td><td style="padding:8px 12px;border:1px solid #e2e8f0;font-weight:bold;color:#e05c20;">${trade}</td></tr>
      ${quote.customer_address ? `<tr><td style="padding:8px 12px;border:1px solid #e2e8f0;color:#666;">Address</td><td style="padding:8px 12px;border:1px solid #e2e8f0;">${quote.customer_address}</td></tr>` : ''}
    </table>
    <p style="margin:0 0 12px;">
      <a href="${quoteLink}" style="display:inline-block;background:#e05c20;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:bold;">Open Quote to Review →</a>
    </p>
    <p style="color:#666;font-size:12px;margin-top:20px;">Please go to the Approvals page → Scope Reviews tab to take action.</p>
  </div>
</div>`;
        await Promise.all(allUsers.map(admin =>
          base44.integrations.Core.SendEmail({
            to: admin.email,
            subject: `[Scope Review] ${trade} — ${quote.customer_name} (${quote.quote_number || 'Draft'})`,
            body: emailBody,
          })
        ));
      }

    } catch (e) {
      toast.error('Failed to send review request');
    } finally {
      setSendingReview(null);
      setSentReviews(prev => new Set([...prev, trade]));
    }
  };

  const [generatingPdfTrade, setGeneratingPdfTrade] = useState(null);
  const [uploadingTrade, setUploadingTrade] = useState(null);
  const [uploadTypeMap, setUploadTypeMap] = useState({}); // trade -> attachment_type
  const [selectedContractors, setSelectedContractors] = useState({});
  const [contractorAssignedAt, setContractorAssignedAt] = useState({});
  const [savingContractor, setSavingContractor] = useState(null);
  const [lightboxImages, setLightboxImages] = useState(null); // { images, index }
  const [photoSelectMode, setPhotoSelectMode] = useState({}); // trade -> boolean
  const [selectedPhotos, setSelectedPhotos] = useState({}); // trade -> Set of attachment ids
  const [downloadingPhotos, setDownloadingPhotos] = useState(null); // trade

  // Purchasing uploads PO documents (HD order confirmations) onto the job's
  // MaterialOrder records, so they never reached the scope view. Pull them in
  // so scheduling can bulk-select them next to the site photos.
  const { data: poAttachments = [] } = useQuery({
    queryKey: ['po-scope-attachments', quote?.id, quote?.quote_number],
    queryFn: () => fetchPoAttachments(quote.id, quote.quote_number),
    enabled: !!quote?.id,
  });
  const scopeAttachments = useMemo(
    () => [...attachments, ...poAttachments],
    [attachments, poAttachments],
  );

  const togglePhotoSelect = (trade, id) => {
    setSelectedPhotos(prev => {
      const set = new Set(prev[trade] || []);
      set.has(id) ? set.delete(id) : set.add(id);
      return { ...prev, [trade]: set };
    });
  };

  const downloadSelectedAsPdf = async (trade, allFiles) => {
    const ids = selectedPhotos[trade] || new Set();
    const selected = allFiles.filter(f => ids.has(f.id));
    if (selected.length === 0) { toast.error('No files selected'); return; }
    const imgs = selected.filter(isImageFile);
    const docs = selected.filter(f => !isImageFile(f));

    // Documents (PDFs, PO uploads) are downloaded as-is; pictures are compiled
    // into a single PDF exactly as before.
    docs.forEach(f => {
      const a = document.createElement('a');
      a.href = f.file_url;
      a.download = f.file_name || '';
      a.target = '_blank';
      a.rel = 'noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    });

    if (imgs.length === 0) {
      setPhotoSelectMode(prev => ({ ...prev, [trade]: false }));
      setSelectedPhotos(prev => ({ ...prev, [trade]: new Set() }));
      return;
    }

    setDownloadingPhotos(trade);
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 36;

      for (let i = 0; i < imgs.length; i++) {
        if (i > 0) pdf.addPage();
        const img = imgs[i];
        // Load image as data URL via fetch + blob
        const resp = await fetch(img.file_url);
        const blob = await resp.blob();
        const dataUrl = await new Promise(res => {
          const reader = new FileReader();
          reader.onloadend = () => res(reader.result);
          reader.readAsDataURL(blob);
        });
        const maxW = pageW - margin * 2;
        const maxH = pageH - margin * 2 - 30;
        pdf.addImage(dataUrl, 'JPEG', margin, margin + 20, maxW, maxH, undefined, 'FAST');
        pdf.setFontSize(9);
        pdf.setTextColor(100);
        pdf.text(img.file_name || `Image ${i + 1}`, margin, margin + 12);
      }
      pdf.save(`${quote.quote_number || 'quote'}-${trade}-photos.pdf`);
      setPhotoSelectMode(prev => ({ ...prev, [trade]: false }));
      setSelectedPhotos(prev => ({ ...prev, [trade]: new Set() }));
    } catch (e) {
      toast.error('Failed to generate PDF');
    } finally {
      setDownloadingPhotos(null);
    }
  };

  // When the scheduling slide panel passes subcontractors from the batched
  // service-role read, use them directly and skip the browser-side query —
  // the Scheduling role's own Subcontractor.filter trips the per-minute rate
  // limit and leaves the "Send Scope" contractor dropdown empty.
  const { data: queriedContractors = [] } = useQuery({
    queryKey: ['subcontractors-scope'],
    queryFn: () => base44.entities.Subcontractor.filter({ is_active: true }, null, 200),
    enabled: !providedContractors || providedContractors.length === 0,
  });
  const contractors = providedContractors && providedContractors.length > 0 ? providedContractors : queriedContractors;

  // Subcontractor-specific scope rates (managed in Service Catalog settings).
  // Assigning a contractor applies their custom price to the matching services;
  // services without a rate keep the standard catalog price.
  const { data: contractorScopePricePages } = useQuery({
    queryKey: ['subcontractor-scope-prices'],
    queryFn: () => base44.entities.SubcontractorScopePrice.list({ limit: 2000 }),
    staleTime: 5 * 60 * 1000,
  });
  const contractorPriceIndex = useMemo(
    () => buildScopePriceIndex(contractorScopePricePages?.items || contractorScopePricePages || []),
    [contractorScopePricePages],
  );

  // Fetch restricted installers to prevent assignment
  const { data: restrictedInstallers = [] } = useQuery({
    queryKey: ['restricted-installers'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
  });

  // Create set of restricted contractor names
  const restrictedNames = new Set(restrictedInstallers.map(i => i.name));

  // Fetch the live Services catalog so scope documents pull plumbing /
  // electrical / HVAC / labour descriptions from the catalog's current values
  // rather than the stale copies stamped onto each ServiceLineItem when the
  // quote was built. The per-trade `scope_description` override (edited by
  // scheduling) still wins — this only replaces the fallback trade fields.
  const { data: catalogServices = [] } = useQuery({
    queryKey: ['services-catalog'],
    queryFn: () => base44.entities.Services.list(null, 1000),
    staleTime: 5 * 60 * 1000,
  });

  const catalogByNumber = React.useMemo(() => {
    const map = new Map();
    catalogServices.forEach(s => {
      const num = s.service_number ? String(s.service_number) : '';
      if (!num) return;
      if (!map.has(num)) map.set(num, []);
      map.get(num).push(s);
    });
    return map;
  }, [catalogServices]);

  const findCatalogEntry = (serviceNumber, renovationType, region) => {
    const num = serviceNumber ? String(serviceNumber) : '';
    if (!num) return null;
    const entries = catalogByNumber.get(num);
    if (!entries || entries.length === 0) return null;
    if (entries.length === 1) return entries[0];
    return (
      entries.find(e => e.renovation_type === renovationType && e.region === region) ||
      entries.find(e => e.renovation_type === renovationType) ||
      entries.find(e => e.region === region) ||
      entries[0]
    );
  };

  const enrichWithCatalog = (s) => {
    if (!s || s._scopeOnly || s.is_custom || !s.service_number) return s;
    const renoType = s.source_renovation_type || quote?.renovation_type;
    const entry = findCatalogEntry(s.service_number, renoType, quote?.region);
    if (!entry) return s;
    return {
      ...s,
      plumbing_description: entry.plumbing_description ?? s.plumbing_description,
      electrical_description: entry.electrical_description ?? s.electrical_description,
      hvac_description: entry.hvac_description ?? s.hvac_description,
    };
  };

  // attachments / scopeLineItems / scopeReviews now come pre-fetched from
  // the SlidePanelContent batched backend call (getScopePanelData) to avoid the
  // per-user rate-limit burst that left the trade cards showing 0 items. The
  // refetch callbacks below trigger a single batched refetch that refreshes
  // all three together.

  // For each trade, find the latest review and its status
  const getScopeReviewStatus = (trade) => {
    const tradeReviews = scopeReviews.filter(r => r.trade === trade);
    if (tradeReviews.length === 0) return null;
    return tradeReviews.sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0];
  };

  const PLUMBING_MIN_LABOUR_FEE_NAME = 'Plumbing Minimum Labour Fee';
  const hasTubShowerAreaItem = services.some(s => !s.is_optional && s.line_item_name && (
    (s.service_type || '').toLowerCase().includes('tub') ||
    (s.category || '').toLowerCase().includes('tub') ||
    (s.line_item_name || '').toLowerCase().includes('tub/shower area')
  ));

  // On an AFS add-on, scope documents credit each trade at the ORIGINAL job's
  // trade price for the changed service rather than at the AFS line's own price.
  const scopeServices = useAfsPricedServices(quote, services);

  // Scope documents list the service scope only — AFS material changes are not
  // part of any trade's scope of work.
  const validServices = scopeDocServices(scopeServices)
    .filter(s => s.line_item_name && s.line_item_name.trim() !== '' && !s.is_optional &&
      !(s.line_item_name === PLUMBING_MIN_LABOUR_FEE_NAME && hasTubShowerAreaItem))
    .map(s => ({ ...s, category: s.category || s.service_type }))
    .sort((a, b) => {
      const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
      const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });

  const getTradeItems = (trade) => {
    const KNOWN_TRADES = ['Plumbing', 'Electrical', 'HVAC', 'Labour'];
    const fromServices = validServices.filter(s => {
      // 0. An AFS adjustment line belongs to the trade the ORIGINAL job credited
      //    for that service — never the Labour catch-all below.
      if (s._afs_original_trade_prices) return s._afs_original_trade_prices[trade] !== undefined;
      // 1. Explicit scope assignment wins
      if (s.assigned_scopes?.length > 0) return s.assigned_scopes.includes(trade);
      // 2. Non-zero scope_labour_prices routes the item to that trade
      if (s.scope_labour_prices?.[trade] > 0) return true;
      // 3. Exact category/service_type match
      const cat = s.service_type || s.category || '';
      if (cat === trade) return true;
      // 4. Labour is the catch-all: items with no price data and no recognized trade category
      if (trade === 'Labour') {
        const hasAnyPrice = KNOWN_TRADES.some(t => (s.scope_labour_prices?.[t] || 0) > 0);
        const isOtherTrade = ['Plumbing', 'Electrical', 'HVAC'].includes(cat);
        return !hasAnyPrice && !isOtherTrade;
      }
      return false;
    }).map(enrichWithCatalog);
    const fromScope = scopeLineItems.filter(s => s.trade === trade).map(s => ({ ...s, _scopeOnly: true }));
    // AFS change orders on this job: an adjustment line rides in the trade the
    // ORIGINAL job credited it to, so the credit is visible (and netted) here.
    // These rows are read-only — the change order owns them.
    const fromAfs = (afsServices || [])
      .filter(s => s._afs_original_trade_prices?.[trade] !== undefined)
      .map(s => ({ ...s, _afsChange: true }));
    return [...fromServices, ...fromScope, ...fromAfs];
  };

  // Everything the user can edit and save from this panel. AFS change-order
  // lines are informational here and are never written from the job's scope.
  const getWritableTradeItems = (trade) => getTradeItems(trade).filter(s => !s._afsChange);

  // getScopeDesc is imported from @/lib/getScopeDesc

  const getTradePrice = (s, trade) => {
    const scoped = s.scope_labour_prices?.[trade];
    // Respect an explicitly-set scope price — including 0 (consultants can zero
    // out a price). Only fall back to unit_price when no scope price was set.
    if (scoped !== undefined && scoped !== null && scoped !== '') return scoped;
    // AFS add-on lines credit the trade at the ORIGINAL job's trade price for the
    // same service, never at the AFS change-order line's own price.
    const afsOriginal = s._afs_original_trade_prices?.[trade];
    if (afsOriginal !== undefined) return afsOriginal;
    // Custom line items must never reflect their quote-builder unit_price in the
    // scope document — only the trade scope price applies.
    if (s.is_custom) return 0;
    return s.unit_price || 0;
  };

  // Base subtotal (no mgmt fee, no condo) of the General Labour card, mirroring
  // the "Subtotal" line shown on that card. Used as the base for the 10% condo
  // surcharge so the charge is consistent across all trade cards.
  const getLabourSubtotal = () => {
    const items = getTradeItems('Labour').filter(s => !s.is_hidden_from_subcontractor);
    const edits = (editItems['Labour'] || []).filter(s => !s.is_hidden_from_subcontractor);
    const displayItems = expandedTrade === 'Labour' && edits.length > 0 ? edits : items;
    return displayItems.reduce((sum, s) => sum + getTradePrice(s, 'Labour') * (s.quantity || 1), 0);
  };

  // Multiply scope price by quantity, applying 25% mgmt fee per item where flagged
  const getTradeTotal = (items, trade) => {
    // Exclude items hidden from the subcontractor so the card total matches the
    // printed/sent scope total (buildTradeScopeHtml applies the same filter).
    const visible = items.filter(s => !s.is_hidden_from_subcontractor);
    const subtotal = visible.reduce((sum, s) => {
      const base = getTradePrice(s, trade) * (s.quantity || 1);
      return sum + base + (s.include_management_fee ? base * 0.25 : 0);
    }, 0);
    // The condo surcharge lives only on the General Labour card, per business
    // rule — never on the other trade cards.
    if (!condoEnabled || trade !== 'Labour') return subtotal;
    return subtotal + getLabourSubtotal() * 0.10;
  };

  const parseScopeDesc = (s) => {
    if (!s.scope_description) return {};
    try { return typeof s.scope_description === 'string' ? JSON.parse(s.scope_description) : s.scope_description; } catch { return {}; }
  };

  const toggleExpand = (trade) => {
    if (expandedTrade === trade) {
      setExpandedTrade(null);
      return;
    }
    setExpandedTrade(trade);
    if (!editItems[trade]) {
      setEditItems(prev => ({ ...prev, [trade]: getWritableTradeItems(trade).map(s => ({ ...s })) }));
    }
    if (!selectedContractors[trade]) {
      const tradeItems = getWritableTradeItems(trade);
      const withContractor = tradeItems.find(s => s.assigned_contractor_name);
      if (withContractor) {
        const matched = contractors.find(c => c.name === withContractor.assigned_contractor_name);
        setSelectedContractors(prev => ({ ...prev, [trade]: matched || { name: withContractor.assigned_contractor_name } }));
      }
    }
  };

  const updateItem = (trade, idx, field, value) => {
    setEditItems(prev => {
      const arr = [...(prev[trade] || [])];
      arr[idx] = { ...arr[idx], [field]: value };
      return { ...prev, [trade]: arr };
    });
  };

  const addCustomItem = (trade) => {
    setEditItems(prev => ({
      ...prev,
      [trade]: [...(prev[trade] || []), { _custom: true, _scopeOnly: true, trade, line_item_name: '', description: '', quantity: 1, scope_labour_prices: { [trade]: 0 }, include_management_fee: false }],
    }));
  };

  const removeItem = async (trade, idx) => {
    const item = (editItems[trade] || [])[idx];
    // Remove from local edit state immediately
    const newEdits = (editItems[trade] || []).filter((_, i) => i !== idx);
    setEditItems(prev => ({ ...prev, [trade]: newEdits }));
    // If it's a persisted scope-only item, delete from DB and refetch to keep cache in sync
    if (item?._scopeOnly && item?.id && !item?._custom) {
      await base44.entities.ScopeLineItem.delete(item.id);
      audit(trade, 'removed', `"${item.line_item_name || item.description || ''}" removed (price ${_fmtPrice(item.scope_labour_prices?.[trade] || 0)})`);
      await refetchScopeLineItems();
    }
  };

  const saveItems = async (trade) => {
    setSavingTrade(trade);
    const items = (editItems[trade] || []).filter(s => !s._afsChange);
    const originals = Object.fromEntries(getWritableTradeItems(trade).filter(s => s.id).map(s => [s.id, s]));
    const chosen = selectedContractors[trade] || null;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const itemName = item.line_item_name || item.description || '';

      if (item._scopeOnly) {
        // Scope-only items: save to ScopeLineItem entity, never touch ServiceLineItem
        if (item.id && !item._custom) {
          await base44.entities.ScopeLineItem.update(item.id, {
            line_item_name: item.line_item_name || item.description || '',
            description: item.description,
            quantity: item.quantity,
            scope_labour_prices: item.scope_labour_prices,
            include_management_fee: item.include_management_fee ?? false,
            is_hidden_from_subcontractor: item.is_hidden_from_subcontractor ?? false,
            assigned_contractor_name: item.assigned_contractor_name || null,
          });
          audit(trade, 'updated', describeScopeChange(originals[item.id], item, trade, itemName));
        } else if (item._custom && item.description) {
          await base44.entities.ScopeLineItem.create({
            quote_id: quote.id,
            trade,
            line_item_name: item.line_item_name || item.description || '',
            description: item.description,
            quantity: item.quantity || 1,
            scope_labour_prices: item.scope_labour_prices || {},
            include_management_fee: item.include_management_fee ?? false,
            is_hidden_from_subcontractor: item.is_hidden_from_subcontractor ?? false,
            assigned_contractor_name: item.assigned_contractor_name || null,
          });
          audit(trade, 'added', `"${itemName}" added (price ${_fmtPrice(item.scope_labour_prices?.[trade] || 0)}, qty ${item.quantity || 1})`);
        }
      } else if (item.id) {
        // Regular service line items: update scope description, prices, and contractor
        const contractorName = item.assigned_contractor_name || (selectedContractors[trade]?.name || null);
        await base44.entities.ServiceLineItem.update(item.id, {
          scope_description: item.scope_description,
          scope_labour_prices: item.scope_labour_prices,
          quantity: item.quantity,
          assigned_contractor_name: contractorName,
          assigned_contractor_trade: contractorName ? trade : null,
          is_hidden_from_subcontractor: item.is_hidden_from_subcontractor ?? false,
        });
        audit(trade, 'updated', describeScopeChange(originals[item.id], item, trade, item.line_item_name || ''));
      }
    }



    if (chosen) setContractorAssignedAt(prev => ({ ...prev, [trade]: new Date().toISOString() }));

    // Refetch scope items and rebuild editItems with real IDs
    const refetchResult = await refetchScopeLineItems();
    const freshScopeItems = refetchResult?.data?.scopeLineItems || refetchResult?.data || [];
    const freshScopeOnly = freshScopeItems.filter(s => s.trade === trade).map(s => ({ ...s, _scopeOnly: true }));
    // Keep the edited regular items (they already have the saved scope_description values)
    const editedRegular = items.filter(s => !s._scopeOnly && s.id);
    setEditItems(prev => ({ ...prev, [trade]: [...editedRegular, ...freshScopeOnly] }));

    setSavingTrade(null);
    toast.success(`${trade} scope saved`);
    if (onServicesSaved) onServicesSaved();
  };

  const handleFileUpload = async (trade, e) => {
    const file = e.target.files?.[0];
    if (!file || !quote?.id) return;
    e.target.value = '';
    setUploadingTrade(trade);
    const attachmentType = uploadTypeMap[trade] || 'Photo';
    const uploadedFile = isHeicFile(file) ? await heicFileToPdf(file) : file;
    const { file_url } = await base44.integrations.Core.UploadFile({ file: uploadedFile });
    await base44.entities.QuoteAttachment.create({
      quote_id: quote.id,
      trade,
      attachment_type: attachmentType,
      file_name: uploadedFile.name,
      file_url,
      file_type: uploadedFile.type,
      file_size: uploadedFile.size,
    });
    audit(trade, 'attachment_added', `${attachmentType} "${uploadedFile.name}" attached`);
    refetchAttachments();
    setUploadingTrade(null);
  };

  const deleteAttachment = async (file) => {
    await base44.entities.QuoteAttachment.delete(file.id);
    audit(file?.trade || '', 'attachment_removed', `${file?.file_name || 'Attachment'} removed`);
    refetchAttachments();
  };

  const buildScopeHtmlForTrade = (trade, itemsOverride) => {
    const items = itemsOverride || getTradeItems(trade);
    return buildTradeScopeHtml(quote, items, trade, {
      showPrices: priceMode === 'full',
              showMgmtFeeOnly: priceMode === 'mgmt_only',
              showLineAmounts: priceMode !== 'none' && showLineAmounts,
              showTotals: priceMode !== 'none' && showTotals,
              hideMgmtFeeFromItems,
              mgmtFeeEnabled: priceMode !== 'none' && localMgmtFeeEnabled,
              contractor: selectedContractors[trade] || null,
              contractorAssignedAt: contractorAssignedAt[trade] || null,
            });
          };

          const printScope = async (trade, itemsOverride) => {
            const items = itemsOverride || getTradeItems(trade);
            const html = buildTradeScopeHtml(quote, items, trade, {
              showPrices: priceMode === 'full',
              showMgmtFeeOnly: priceMode === 'mgmt_only',
              showLineAmounts: priceMode !== 'none' && showLineAmounts,
              showTotals: priceMode !== 'none' && showTotals,
              hideMgmtFeeFromItems,
              mgmtFeeEnabled: priceMode !== 'none' && localMgmtFeeEnabled,
      contractor: selectedContractors[trade] || null,
      contractorAssignedAt: contractorAssignedAt[trade] || null,
    });
    setGeneratingPdfTrade(trade);
    try {
      const res = await base44.functions.invoke('getTradeScopePdfUrl', {
        html_content: html,
        quote_number: quote.quote_number,
        trade,
      });
      if (res.data?.file_url) {
        window.open(res.data.file_url, '_blank');
      } else {
        toast.error('Failed to generate PDF');
      }
    } catch (e) {
      toast.error('PDF generation failed');
    } finally {
      setGeneratingPdfTrade(null);
    }
  };

  const handleToggleMgmtFee = async () => {
    const newValue = !localMgmtFeeEnabled;
    setLocalMgmtFeeEnabled(newValue);
    if (onQuoteUpdate) await onQuoteUpdate({ management_fee_enabled: newValue });

    // Bulk-update all service line items and scope line items for this quote
    const serviceUpdates = services.map(s =>
      base44.entities.ServiceLineItem.update(s.id, { include_management_fee: newValue })
    );
    const scopeUpdates = scopeLineItems.map(s =>
      base44.entities.ScopeLineItem.update(s.id, { include_management_fee: newValue })
    );
    await Promise.all([...serviceUpdates, ...scopeUpdates]);

    // Refresh local edit state ONLY for the currently expanded trade
    // This prevents collapsed trades from losing their data
    if (expandedTrade) {
      setEditItems(prev => {
        if (!prev[expandedTrade]) return prev;
        return {
          ...prev,
          [expandedTrade]: prev[expandedTrade].map(item => ({ ...item, include_management_fee: newValue })),
        };
      });
    }

    audit('', 'mgmt_fee_toggled', newValue ? 'Enabled MGMT fee across all scope items' : 'Disabled MGMT fee across all scope items');
    toast.success(newValue ? 'MGMT fee applied to all scope items' : 'MGMT fee removed from all scope items');
  };

  return (
    <div className="mt-8 overflow-hidden">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between mb-3 gap-3">
        <div className="flex items-center gap-3">
          <HardHat className="w-5 h-5 text-secondary" />
          <h3 className="text-base font-bold text-foreground">Scope Documents by Trade</h3>
        </div>
        <div className="flex items-center gap-2">

          <Button size="sm" className="gap-1.5 text-xs h-8 bg-teal-600 hover:bg-teal-700 text-white border-0" onClick={() => setScheduleAllOpen(true)}>
            <CalendarDays className="w-3.5 h-3.5" /> Schedule Job
          </Button>
        </div>
      </div>

      {!isSalesRep && (
        <div className="mb-4 flex items-center gap-4">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
            <Checkbox checked={localMgmtFeeEnabled} onCheckedChange={handleToggleMgmtFee} />
            Include MGMT fee
          </label>
        </div>
      )}

      {servicesLoadError && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Scope items failed to load (rate limit or network error). The list below may appear empty as a result.
          </span>
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => {
            refetchScopeLineItems();
            if (onServicesSaved) onServicesSaved();
          }}>
            <Loader2 className="w-3 h-3" /> Retry
          </Button>
        </div>
      )}

      <div className="space-y-3">
        {TRADES.map(trade => {
            const items = getTradeItems(trade);
            const edits = editItems[trade] || [];
            const afsItems = items.filter(s => s._afsChange);
            const colors = TRADE_COLORS[trade];
            const isExpanded = expandedTrade === trade;
            const tradeAttachments = scopeAttachments.filter(a => a.trade === trade);
            const contractor = selectedContractors[trade];
            // Use live edit state for total when expanded so new/edited items reflect immediately
            const displayItems = isExpanded && edits.length > 0 ? [...edits, ...afsItems] : items;
            const total = getTradeTotal(displayItems, trade);

          const latestReview = getScopeReviewStatus(trade);
          return (
            <div key={trade} className={`border rounded-xl bg-white shadow-sm overflow-hidden transition-all duration-200 ${isExpanded ? 'shadow-md' : ''}`}>
              <div
                className="flex items-center justify-between p-4 cursor-pointer hover:bg-muted/20 transition-colors min-w-0 gap-2"
                onClick={() => toggleExpand(trade)}
              >
                <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                  <span className={`px-2.5 py-1 rounded-md text-xs font-bold shrink-0 ${colors.bg} ${colors.text} ${colors.border} border`}>
                    {trade}
                  </span>
                  <span className="text-xs text-muted-foreground shrink-0">{items.length} item{items.length !== 1 ? 's' : ''}</span>
                  {latestReview?.status === 'Approved' && (
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                      ✓ Approved
                    </span>
                  )}
                  {latestReview?.status === 'Pending' && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                      In Review
                    </span>
                  )}
                  {latestReview?.status === 'Rejected' && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200 shrink-0">
                      Rejected
                    </span>
                  )}
                  {showFinancials && showTotals && total > 0 && (
                    <span className="text-xs font-semibold text-foreground shrink-0">
                      {formatCurrency(total)}
                      {localMgmtFeeEnabled && !isSalesRep && <span className="ml-1 text-muted-foreground font-normal">includes 25% MGMT</span>}
                    </span>
                  )}
                  {tradeAttachments.length > 0 && (
                    <span className="text-xs text-muted-foreground shrink-0">📎 {tradeAttachments.length}</span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0" onClick={e => e.stopPropagation()}>
                  {!isScheduling && (
                  <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" disabled={items.length === 0}>
                      <Send className="w-3.5 h-3.5" /> Send <ChevronDown className="w-3 h-3 ml-0.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {SEND_CONFIGS.map(cfg => (
                      <DropdownMenuItem key={cfg.label} onClick={() => {
                        if (cfg.isMultiOption) {
                          setAllOptionsTrade(trade);
                          setAllOptionsOpen(true);
                        } else {
                          openSendDialog(trade, cfg);
                        }
                      }}>
                        {cfg.label}
                      </DropdownMenuItem>
                    ))}
                    {trade === 'Labour' && buildGeneralLabourHtml && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => {
                          setSendGenLabourConfig({ priceMode: 'full', showTotals: true, hideMgmtFee: false });
                          setSendGenLabourOpen(true);
                        }}>
                          General Labour
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                  </DropdownMenu>
                  )}
                  {(isScheduling || user?.role === 'admin') && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 text-xs h-8"
                      disabled={items.length === 0}
                      onClick={() => { setPreviewSendTrade(trade); setPreviewSendOpen(true); }}
                      title={`Preview ${trade} scope versions and send`}
                    >
                      <Eye className="w-3.5 h-3.5" /> Preview
                    </Button>
                  )}
                  {(isScheduling || user?.role === 'admin') && (
                    <Button
                      size="sm"
                      variant="outline"
                      className={`gap-1.5 text-xs h-8 transition-colors ${
                        sentReviews.has(trade)
                          ? 'border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-50'
                          : 'border-amber-300 text-amber-700 hover:bg-amber-50'
                      }`}
                      onClick={() => sendForAdminReview(trade)}
                      disabled={sendingReview === trade}
                    >
                      {sendingReview === trade
                        ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        : sentReviews.has(trade)
                          ? '✓ Sent'
                          : 'Request Review'
                      }
                    </Button>
                  )}
                  {localStartDates[trade] && (
                    <span
                      className="text-xs px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-700 cursor-pointer hover:bg-teal-100 transition-colors"
                      title="Click to reschedule this trade individually"
                      onClick={() => { setScheduleTrade(trade); setScheduleOpen(true); }}
                    >
                      {getScheduleLabel(trade)}
                    </span>
                  )}
                  {isExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground ml-1" /> : <ChevronRight className="w-4 h-4 text-muted-foreground ml-1" />}
                </div>
              </div>

              {!isExpanded && items.length > 0 && (
                <div className="px-4 pb-3 border-t">
                  <ul className="mt-2 space-y-1">
                    {items.slice(0, 3).map((s, i) => {
                      const price = getTradePrice(s, trade) * (s.quantity || 1);
                      const displayPrice = localMgmtFeeEnabled ? price * 1.25 : price;
                      return (
                        <li key={i} className="flex justify-between text-xs min-w-0 overflow-hidden">
                          <span className="text-muted-foreground truncate min-w-0">• {getScopeDesc(s, trade) || s.line_item_name}</span>
                          {showFinancials && showLineAmounts && displayPrice !== 0 && (
                            <span className={`shrink-0 font-medium ml-2 ${displayPrice < 0 ? 'text-red-600' : 'text-foreground'}`}>{formatCurrency(displayPrice)}</span>
                          )}
                        </li>
                      );
                    })}
                    {items.length > 3 && <li className="text-xs text-muted-foreground/60">+{items.length - 3} more — click to expand</li>}
                  </ul>
                  {trade === 'Labour' && showFinancials && (() => {
                    const tradeRows = ['Plumbing', 'Electrical', 'HVAC'].map(t => {
                      const tItems = getTradeItems(t);
                      if (tItems.length === 0) return null;
                      const base = tItems.reduce((sum, s) => sum + getTradePrice(s, t) * (s.quantity || 1), 0);
                      const mgmt = localMgmtFeeEnabled
                        ? tItems.reduce((sum, s) => sum + getTradePrice(s, t) * (s.quantity || 1) * 0.25, 0)
                        : tItems.reduce((sum, s) => {
                            const b = getTradePrice(s, t) * (s.quantity || 1);
                            return sum + (s.include_management_fee ? b * 0.25 : 0);
                          }, 0);
                      if (base === 0 && mgmt === 0) return null;
                      return { trade: t, base, mgmt };
                    }).filter(Boolean);
                    if (tradeRows.length === 0) return null;
                    return (
                      <div className="mt-2 pt-2 border-t border-dashed space-y-1.5">
                        <div className="text-xs text-muted-foreground font-semibold mb-1">Trade Scope Totals</div>
                        {tradeRows.map(({ trade: t, base, mgmt }) => {
                          const c = TRADE_COLORS[t];
                          return (
                            <div key={t} className="space-y-0.5">
                              <div className="flex justify-between items-center text-xs">
                                <span className="flex items-center gap-1.5">
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${c.bg} ${c.text}`}>{t}</span>
                                  <span className="text-muted-foreground">Labour</span>
                                </span>
                                <span className="font-medium text-foreground">{formatCurrency(base)}</span>
                              </div>
                              {mgmt > 0 && (
                                <div className="flex justify-between items-center text-xs pl-6">
                                  <span className="text-muted-foreground">MGMT Fee (25%)</span>
                                  <span className="font-medium text-orange-600">{formatCurrency(mgmt)}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {isExpanded && (
                <div className="border-t bg-muted/10 p-4 space-y-4 overflow-hidden w-full">
                  <div className="space-y-2 w-full">
                    <div className="grid grid-cols-12 gap-1 text-xs font-semibold text-muted-foreground px-1 min-w-0">
                      <div className="col-span-9 min-w-0 truncate">Description</div>
                      <div className="col-span-1 text-center truncate">Qty</div>
                      {showFinancials && <div className="col-span-1 text-center truncate">Price</div>}
                      {showFinancials && showLineAmounts && <div className="col-span-1 text-right truncate">Total</div>}
                    </div>
                    {(edits.length > 0 ? edits : items.filter(s => !s._afsChange)).map((item, idx) => {
                      const unitPrice = getTradePrice(item, trade);
                      const qty = item.quantity || 1;
                      const itemMgmtFee = item.include_management_fee ?? false;
                      const displayUnitPrice = itemMgmtFee ? unitPrice * 1.25 : unitPrice;
                      const displayTotal = displayUnitPrice * qty;
                      const lineContractors = contractors.filter(c => c.trade === trade || c.trade === 'Multiple' || !c.trade);
                      return (
                        <div key={idx} className={`rounded-lg p-2 border space-y-1.5 w-full min-w-0 ${item._scopeOnly ? 'bg-amber-50 border-amber-200' : 'bg-white border-border/50'}`}>
                          {item._scopeOnly && <div className="text-xs text-amber-600 font-medium">Reporting only — not in quote builder</div>}
                          <div className="grid grid-cols-12 gap-1 items-start min-w-0 w-full">
                            <div className="hidden">
                              <textarea
                                value={item.line_item_name}
                                onChange={e => updateItem(trade, idx, 'line_item_name', e.target.value)}
                                placeholder="Line item name"
                                rows={2}
                                className="w-full min-h-[2.25rem] px-2 py-1 rounded-md border border-input bg-transparent text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
                              />
                            </div>
                            <div className="col-span-9 min-w-0 overflow-hidden">
                             <textarea
                               value={item._scopeOnly ? (item.description || '') : (parseScopeDesc(item)[trade] ?? (getScopeDesc(item, trade)))}
                               onChange={e => {
                                 if (item._scopeOnly) {
                                   updateItem(trade, idx, 'description', e.target.value);
                                 } else {
                                   const parsed = parseScopeDesc(item);
                                   parsed[trade] = e.target.value;
                                   updateItem(trade, idx, 'scope_description', JSON.stringify(parsed));
                                 }
                               }}
                                placeholder="Scope description"
                                rows={2}
                                className="w-full min-h-[2.25rem] px-2 py-1 rounded-md border border-input bg-transparent text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
                              />
                            </div>
                            <div className="col-span-1 min-w-0">
                              <Input
                                type="number"
                                min="1"
                                value={item.quantity === '' ? '' : qty}
                                onChange={e => updateItem(trade, idx, 'quantity', e.target.value === '' ? '' : (parseInt(e.target.value) || 1))}
                                onBlur={e => updateItem(trade, idx, 'quantity', parseInt(e.target.value) || 1)}
                                className="h-7 text-xs text-center w-full px-1"
                              />
                            </div>
                            {showFinancials && (
                              <div className="col-span-1 min-w-0">
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={item.scope_labour_prices?.[trade] ?? unitPrice}
                                  onChange={e => {
                                    const newPrice = parseFloat(e.target.value) || 0;
                                    updateItem(trade, idx, 'scope_labour_prices', { ...(item.scope_labour_prices || {}), [trade]: newPrice });
                                  }}
                                  className="h-7 text-xs text-center w-full px-1"
                                />
                              </div>
                            )}
                            {showFinancials && showLineAmounts && (
                              <div className={`col-span-1 text-right text-xs font-medium truncate min-w-0 ${displayTotal < 0 ? 'text-red-600' : 'text-foreground'}`}>
                                {formatCurrency(displayTotal)}
                              </div>
                            )}
                          </div>
                          {/* Per-line contractor assignment */}
                          <div className="flex items-center gap-2 pl-1">
                            <UserCheck className="w-3 h-3 text-muted-foreground shrink-0" />
                            <select
                              className="flex-1 text-xs border border-input rounded px-1.5 py-1 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
                              value={item.assigned_contractor_name || ''}
                              onChange={e => updateItem(trade, idx, 'assigned_contractor_name', e.target.value || null)}
                            >
                              <option value="">— Assign contractor —</option>
                              {lineContractors
                                .filter(c => !restrictedNames.has(c.name))
                                .map(c => (
                                  <option key={c.name} value={c.name}>{c.name}</option>
                                ))}
                              {lineContractors.filter(c => restrictedNames.has(c.name)).length > 0 && (
                                <option disabled>— Non-compliant contractors hidden —</option>
                              )}
                            </select>
                          </div>
                          {/* Per-item MGMT fee toggle + breakdown */}
                          {showFinancials && unitPrice > 0 && (
                            <div className="flex items-center justify-between pl-1 pt-0.5">
                              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                                <Checkbox
                                  checked={!!itemMgmtFee}
                                  onCheckedChange={val => updateItem(trade, idx, 'include_management_fee', !!val)}
                                />
                                <span>MGMT Fee (25%)</span>
                              </label>
                              {itemMgmtFee && (
                                <span className="text-[11px] font-medium text-orange-600">
                                  +{formatCurrency(unitPrice * qty * 0.25)} → {formatCurrency(unitPrice * qty * 1.25)}
                                </span>
                              )}
                            </div>
                          )}
                          <div className="flex items-center justify-between pl-1">
                            <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                              <Switch
                                checked={!!item.is_hidden_from_subcontractor}
                                onCheckedChange={val => updateItem(trade, idx, 'is_hidden_from_subcontractor', !!val)}
                              />
                              <span className="flex items-center gap-1"><EyeOff className="w-3 h-3" /> Hide from subcontractor</span>
                            </label>
                            <button className="text-destructive hover:text-destructive/80" onClick={() => removeItem(trade, idx)}>
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {afsItems.length > 0 && (
                      <div className="space-y-1.5">
                        {afsItems.map((item, idx) => {
                          const price = getTradePrice(item, trade);
                          const qty = item.quantity || 1;
                          return (
                            <div key={`afs-${item.id || idx}`} className="rounded-lg p-2 border border-dashed border-primary/40 bg-primary/5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs font-medium text-foreground break-words">
                                    {afsOriginalServiceName(item.line_item_name) || item.line_item_name}
                                  </p>
                                  <p className="text-[11px] text-muted-foreground">
                                    AFS change{item.afs_quote_number ? ` · ${item.afs_quote_number}` : ''} — {price < 0 ? 'credit' : 'addition'}
                                  </p>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className={`text-xs font-semibold ${price < 0 ? 'text-red-600' : 'text-foreground'}`}>
                                    {formatCurrency(price * qty)}
                                  </p>
                                  {showFinancials && qty !== 1 && (
                                    <p className="text-[10px] text-muted-foreground">{qty} × {formatCurrency(price)}</p>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <Button variant="outline" size="sm" className="gap-2 w-full text-xs" onClick={() => addCustomItem(trade)}>
                      <Plus className="w-3.5 h-3.5" /> Add Line Item
                    </Button>
                  </div>

                  {showFinancials && showTotals && (() => {
                    const visibleEdits = [...edits, ...afsItems].filter(item => !item.is_hidden_from_subcontractor);
                    const baseTotal = visibleEdits.reduce((sum, item) => {
                      const p = getTradePrice(item, trade);
                      const qty = item.quantity || 1;
                      return sum + p * qty;
                    }, 0);
                    const mgmtTotal = visibleEdits.reduce((sum, item) => {
                      const p = getTradePrice(item, trade);
                      const qty = item.quantity || 1;
                      return sum + (item.include_management_fee ? p * qty * 0.25 : 0);
                    }, 0);
                    const hstRate = quote.tax_rate || 13;
                    // 10% of this card's Subtotal — the figure shown just above.
                    const condoCharge = (condoEnabled && trade === 'Labour')
                      ? baseTotal * 0.10
                      : 0;
                    const hstAmount = (baseTotal + mgmtTotal + condoCharge) * (hstRate / 100);
                    const grandTotal = baseTotal + mgmtTotal + condoCharge + hstAmount;
                    return (
                      <div className="border-t pt-2 space-y-1">
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>Subtotal</span>
                          <span>{formatCurrency(baseTotal)}</span>
                        </div>
                        {mgmtTotal > 0 && !isSalesRep && (
                          <div className="flex justify-between text-xs text-muted-foreground">
                            <span>Management Fee (25%)</span>
                            <span>{formatCurrency(mgmtTotal)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>HST ({hstRate}%)</span>
                          <span>{formatCurrency(hstAmount)}</span>
                        </div>
                        {trade === 'Labour' && (
                          <>
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <Checkbox
                                  checked={condoEnabled}
                                  onCheckedChange={async (checked) => {
                                    setCondoEnabled(!!checked);
                                    if (onQuoteUpdate) await onQuoteUpdate({ scope_condo_charge_enabled: !!checked });
                                  }}
                                />
                                Condo Surcharge (10% of subtotal)
                              </label>
                              {condoEnabled && condoCharge > 0 && (
                                <span>{formatCurrency(condoCharge)}</span>
                              )}
                            </div>
                          </>
                        )}
                        <div className="flex justify-between text-xs font-semibold text-foreground border-t pt-1">
                           <span>Scope Total</span>
                           <span>{formatCurrency(grandTotal)}</span>
                         </div>
                        </div>
                        );
                        })()}

                  <div className="border-t pt-3">
                    <label className="text-xs font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5" /> Assigned Contractor
                      {savingContractor === trade && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
                    </label>
                    <div className="space-y-1">
                    <select
                      className="w-full text-xs border border-input rounded-md px-2 py-1.5 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
                      value={selectedContractors[trade]?.name || ''}
                      onChange={async e => {
                        const chosen = contractors.find(c => c.name === e.target.value) || null;
                        setSelectedContractors(prev => ({ ...prev, [trade]: chosen }));
                        if (chosen) setContractorAssignedAt(prev => ({ ...prev, [trade]: new Date().toISOString() }));
                        else setContractorAssignedAt(prev => { const n = { ...prev }; delete n[trade]; return n; });

                        // Also update editItems so Save Changes persists the contractor
                        setEditItems(prev => {
                          const arr = prev[trade] || [];
                          return {
                            ...prev,
                            [trade]: arr.map(item => ({
                              ...item,
                              assigned_contractor_name: chosen?.name || null,
                              ...(chosen ? contractorScopePricePatch(contractorPriceIndex, chosen.name, item, trade) : {}),
                            })),
                          };
                        });

                        const tradeItems = getWritableTradeItems(trade);
                        if (tradeItems.length > 0) {
                          setSavingContractor(trade);
                          await Promise.all(tradeItems.map((s) => {
                            if (s._scopeOnly && s.id) {
                              return base44.entities.ScopeLineItem.update(s.id, {
                                assigned_contractor_name: chosen?.name || null,
                              });
                            } else if (s.id) {
                              return base44.entities.ServiceLineItem.update(s.id, {
                                assigned_contractor_name: chosen?.name || null,
                                assigned_contractor_trade: chosen ? trade : null,
                                // Apply this contractor's custom scope rate when one is set
                                ...(chosen ? contractorScopePricePatch(contractorPriceIndex, chosen.name, s, trade) : {}),
                              });
                            }
                            return Promise.resolve();
                          }));
                          setSavingContractor(null);
                          audit(trade, 'contractor_assigned', chosen ? `Assigned ${chosen.name} to ${trade}` : `Removed contractor from ${trade}`);
                          toast.success(chosen ? `${chosen.name} assigned to ${trade}` : `${trade} contractor removed`);
                        }
                      }}
                    >
                      <option value="">— Select contractor —</option>
                      {contractors
                        .filter(c => (c.trade === trade || c.trade === 'Multiple') && !restrictedNames.has(c.name))
                        .map(c => (
                           <option key={c.name} value={c.name}>{c.name}</option>
                         ))}
                        {contractors.filter(c => (c.trade === trade || c.trade === 'Multiple') && restrictedNames.has(c.name)).length > 0 && (
                        <option disabled>— Non-compliant contractors hidden —</option>
                        )}
                        </select>
                        {contractors.filter(c => (c.trade === trade || c.trade === 'Multiple') && restrictedNames.has(c.name)).length > 0 && (
                      <p className="text-xs text-red-600 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        {contractors.filter(c => (c.trade === trade || c.trade === 'Multiple') && restrictedNames.has(c.name)).length} non-compliant subcontractor(s) cannot be assigned
                      </p>
                    )}
                    </div>
                    {contractor && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        {contractor.email && <div>{contractor.email}</div>}
                        {contractor.phone && <div>{contractor.phone}</div>}
                        {contractorAssignedAt[trade] && (
                          <div className="mt-0.5 text-muted-foreground/70">Assigned: {format(new Date(contractorAssignedAt[trade]), 'MMM d, yyyy h:mm a')}</div>
                        )}
                      </div>
                    )}
                  </div>

                  {(() => {
                    const allPhotos = [...tradeAttachments, ...scopeAttachments.filter(a => a.trade !== trade)];
                    const imageFiles = allPhotos.filter(isImageFile);
                    const isSelecting = !!photoSelectMode[trade];
                    const selectedSet = selectedPhotos[trade] || new Set();
                    return (
                      <div className="border-t pt-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <ImageIcon className="w-3.5 h-3.5" /> Site Photos &amp; Documents
                          </label>
                          {allPhotos.length > 0 && (
                            isSelecting ? (
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs text-muted-foreground">{selectedSet.size} selected</span>
                                <Button size="sm" variant="outline" className="h-6 text-xs px-2 gap-1"
                                  onClick={() => downloadSelectedAsPdf(trade, allPhotos)}
                                  disabled={selectedSet.size === 0 || downloadingPhotos === trade}
                                >
                                  {downloadingPhotos === trade ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                                  Download Selected
                                </Button>
                                <Button size="sm" variant="ghost" className="h-6 text-xs px-2"
                                  onClick={() => { setPhotoSelectMode(prev => ({ ...prev, [trade]: false })); setSelectedPhotos(prev => ({ ...prev, [trade]: new Set() })); }}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <Button size="sm" variant="outline" className="h-6 text-xs px-2 gap-1"
                                onClick={() => setPhotoSelectMode(prev => ({ ...prev, [trade]: true }))}
                              >
                                <CheckSquare className="w-3 h-3" /> Select to Download
                              </Button>
                            )
                          )}
                        </div>

                        {/* Upload controls */}
                        <div className="flex items-center gap-2">
                          <select
                            className="text-xs border border-input rounded px-2 py-1.5 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
                            value={uploadTypeMap[trade] || 'Photo'}
                            onChange={e => setUploadTypeMap(prev => ({ ...prev, [trade]: e.target.value }))}
                          >
                            <option value="Photo">Site Photo</option>
                            <option value="Drawing">Permit / Drawing</option>
                            <option value="Other">Other Document</option>
                          </select>
                          <label className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border cursor-pointer transition-colors ${uploadingTrade === trade ? 'opacity-50 pointer-events-none' : 'hover:bg-muted/40 border-input'}`}>
                            {uploadingTrade === trade ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                            {uploadingTrade === trade ? 'Uploading...' : 'Upload File'}
                            <input type="file" className="hidden" accept="image/*,.pdf,.doc,.docx" onChange={e => handleFileUpload(trade, e)} />
                          </label>
                        </div>

                        {/* Trade-specific files */}
                        {tradeAttachments.length > 0 && (
                          <div>
                            <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide mb-1">{trade} Files</p>
                            <div className="grid grid-cols-3 gap-2">
                              {tradeAttachments.map((file, fileIdx) => {
                                const isImg = file.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|heic|heif)$/i.test(file.file_name);
                                const isPdf = file.file_type === 'application/pdf' || /\.pdf$/i.test(file.file_name);
                                const isSelected = selectedSet.has(file.id);
                                return (
                                  <div key={file.id} className={`relative group rounded-lg overflow-hidden border transition-colors ${isSelecting && isImageFile(file) ? (isSelected ? 'border-primary ring-2 ring-primary/40' : 'border-border/50 hover:border-primary/50') : 'border-border/50 hover:border-primary/50'}`}>
                                    <button
                                      className="w-full text-left"
                                      onClick={() => isSelecting ? togglePhotoSelect(trade, file.id) : setLightboxImages({ images: tradeAttachments, index: fileIdx })}
                                    >
                                      {isImg ? (
                                        <img src={file.file_url} alt={file.file_name} className="w-full h-16 object-cover group-hover:opacity-90 transition-opacity" />
                                      ) : (
                                        <div className="w-full h-16 bg-muted/40 flex flex-col items-center justify-center gap-1">
                                          <ImageIcon className="w-4 h-4 text-muted-foreground" />
                                          <span className="text-[10px] text-muted-foreground truncate px-1 w-full text-center">{isPdf ? '📄' : '📎'} {file.file_name}</span>
                                        </div>
                                      )}
                                    </button>
                                    {isSelecting && (
                                      <div className={`absolute top-1 left-1 w-4 h-4 rounded border-2 flex items-center justify-center ${isSelected ? 'bg-primary border-primary' : 'bg-white/80 border-gray-400'}`}>
                                        {isSelected && <span className="text-white text-[9px] font-bold">✓</span>}
                                      </div>
                                    )}
                                    {!isSelecting && file.attachment_type && (
                                      <span className="absolute top-1 left-1 text-[9px] bg-black/50 text-white px-1 py-0.5 rounded font-medium">
                                        {file.attachment_type}
                                      </span>
                                    )}
                                    {!isSelecting && (
                                      <button
                                        onClick={() => deleteAttachment(file)}
                                        className="absolute top-1 right-1 hidden group-hover:flex items-center justify-center w-5 h-5 bg-destructive text-white rounded-full text-xs"
                                        title="Remove"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* All other quote attachments (not tagged to this trade) */}
                        {(() => {
                          const otherAttachments = scopeAttachments.filter(a => a.trade !== trade);
                          if (otherAttachments.length === 0) return tradeAttachments.length === 0 ? <p className="text-xs text-muted-foreground italic">No files attached yet.</p> : null;
                          return (
                            <div>
                              <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide mb-1">All Quote Attachments</p>
                              <div className="grid grid-cols-3 gap-2">
                                {otherAttachments.map((file, fileIdx) => {
                                  const isImg = file.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|heic|heif)$/i.test(file.file_name);
                                  const isPdf = file.file_type === 'application/pdf' || /\.pdf$/i.test(file.file_name);
                                  const isSelected = selectedSet.has(file.id);
                                  return (
                                    <div key={file.id} className={`relative group rounded-lg overflow-hidden border border-dashed transition-colors ${isSelecting && isImageFile(file) ? (isSelected ? 'border-primary ring-2 ring-primary/40' : 'border-border/50 hover:border-primary/50') : 'border-border/50 hover:border-primary/30'}`}>
                                      <button
                                        className="w-full text-left"
                                        onClick={() => isSelecting ? togglePhotoSelect(trade, file.id) : setLightboxImages({ images: otherAttachments, index: fileIdx })}
                                      >
                                        {isImg ? (
                                          <img src={file.file_url} alt={file.file_name} className="w-full h-16 object-cover opacity-80 group-hover:opacity-100 transition-opacity" />
                                        ) : (
                                          <div className="w-full h-16 bg-muted/20 flex flex-col items-center justify-center gap-1">
                                            <ImageIcon className="w-4 h-4 text-muted-foreground/60" />
                                            <span className="text-[10px] text-muted-foreground truncate px-1 w-full text-center">{isPdf ? '📄' : '📎'} {file.file_name}</span>
                                          </div>
                                        )}
                                      </button>
                                      {isSelecting && (
                                        <div className={`absolute top-1 left-1 w-4 h-4 rounded border-2 flex items-center justify-center ${isSelected ? 'bg-primary border-primary' : 'bg-white/80 border-gray-400'}`}>
                                          {isSelected && <span className="text-white text-[9px] font-bold">✓</span>}
                                        </div>
                                      )}
                                      {!isSelecting && file.trade && (
                                        <span className="absolute top-1 left-1 text-[9px] bg-black/40 text-white px-1 py-0.5 rounded font-medium">
                                          {file.trade}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}

                  <div className="flex justify-end gap-2 border-t pt-3">
                    <Button size="sm" className="gap-1.5 text-xs" onClick={() => saveItems(trade)} disabled={savingTrade === trade}>
                      {savingTrade === trade ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      {savingTrade === trade ? 'Saving...' : 'Save Changes'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {canSeeComms && (
        <div className="mt-4 border rounded-xl bg-white shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setCommsOpen(v => !v)}
            className="w-full flex items-center justify-between p-4 hover:bg-muted/20 transition-colors"
          >
            <span className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-secondary" />
              <span className="text-sm font-bold text-foreground">Communications</span>
              {replyCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                  {replyCount} repl{replyCount !== 1 ? 'ies' : 'y'}
                </span>
              )}
            </span>
            {commsOpen ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
          </button>
          {commsOpen && (
            <div className="border-t p-4">
              <JobCommunicationsPanel emailLogs={scopeComms} quote={quote} />
            </div>
          )}
        </div>
      )}

      {sendScopeTrade && (
        <SendScopeDialog
          open={sendScopeOpen}
          onOpenChange={setSendScopeOpen}
          trade={sendScopeTrade}
          quoteId={quote.id}
          quoteNumber={quote.quote_number}
          contractors={contractors}
          priceMode={sendScopeConfig.priceMode}
          hideMgmtFeeFromItems={hideMgmtFeeFromItems}
          attachQuotePdf={attachQuotePdf}
          showLineAmounts={sendScopeConfig.showLineAmounts !== undefined ? sendScopeConfig.showLineAmounts : sendLineAmounts}
          onShowLineAmountsChange={sendScopeConfig.showLineAmounts === undefined ? setSendLineAmounts : undefined}
          showTotals={sendScopeConfig.showTotals}
          getScopeHtml={() => {
            const items = sendScopeItemsRef.current.length > 0 ? sendScopeItemsRef.current : sendScopeItems;
            const effectiveShowLineAmounts = sendScopeConfig.showLineAmounts !== undefined ? sendScopeConfig.showLineAmounts : sendLineAmounts;
            return buildTradeScopeHtml(quote, items, sendScopeTrade, {
              showPrices: sendScopeConfig.priceMode === 'full',
              showMgmtFeeOnly: sendScopeConfig.priceMode === 'mgmt_only',
              showLineAmounts: effectiveShowLineAmounts,
              showTotals: sendScopeConfig.showTotals,
              hideMgmtFeeFromItems: sendScopeConfig.hideMgmtFeeFromItems ?? hideMgmtFeeFromItems,
              mgmtFeeEnabled: localMgmtFeeEnabled,
              contractor: selectedContractors[sendScopeTrade] || null,
              contractorAssignedAt: contractorAssignedAt[sendScopeTrade] || null,
            });
          }}
          getExtraScopeHtml={(extraTrade, modeCfg) => {
            const items = getTradeItems(extraTrade);
            return buildTradeScopeHtml(quote, items, extraTrade, {
              showPrices: modeCfg.priceMode === 'full',
              showMgmtFeeOnly: modeCfg.priceMode === 'mgmt_only',
              showLineAmounts: modeCfg.showLineAmounts,
              showTotals: modeCfg.showTotals,
              hideMgmtFeeFromItems,
              mgmtFeeEnabled: localMgmtFeeEnabled,
              contractor: selectedContractors[extraTrade] || null,
              contractorAssignedAt: contractorAssignedAt[extraTrade] || null,
            });
          }}
          onSent={({ toEmail }) => { audit(sendScopeTrade, 'sent', `Scope sent to ${toEmail}`); recordScopeSent(sendScopeTrade, sendScopeConfig.label, toEmail); }}
        />
      )}

      {sendGenLabourOpen && buildGeneralLabourHtml && (
        <SendScopeDialog
          open={sendGenLabourOpen}
          onOpenChange={setSendGenLabourOpen}
          trade="Labour"
          quoteId={quote.id}
          quoteNumber={quote.quote_number}
          contractors={contractors}
          priceMode={sendGenLabourConfig.priceMode}
          hideMgmtFeeFromItems={sendGenLabourConfig.hideMgmtFee ?? false}
          attachQuotePdf={false}
          showLineAmounts={false}
          showTotals={sendGenLabourConfig.showTotals}
          getScopeHtml={() => buildGeneralLabourHtml()}
          onSent={({ toEmail }) => { audit('Labour', 'sent', `General Labour scope sent to ${toEmail}`); recordScopeSent('Labour', 'General Labour', toEmail); }}
        />
      )}

      {lightboxImages && (
        <AttachmentLightbox
          attachments={lightboxImages.images}
          startIndex={lightboxImages.index}
          onClose={() => setLightboxImages(null)}
        />
      )}

      {scheduleTrade && (
        <TradeScheduleDialog
          open={scheduleOpen}
          onOpenChange={setScheduleOpen}
          trade={scheduleTrade}
          quote={{ ...quote, trade_start_dates: localStartDates }}
          onSaved={(newDates) => {
            setLocalStartDates(newDates);
            const entry = newDates?.[scheduleTrade];
            const date = typeof entry === 'object' ? entry?.date : entry;
            audit(scheduleTrade, 'scheduled', date ? `${entry?.type === 'confirmed' ? 'Confirmed' : 'Tentative'} start: ${date}` : 'Schedule cleared');
          }}
        />
      )}

      <ScheduleAllTradesDialog
        open={scheduleAllOpen}
        onOpenChange={setScheduleAllOpen}
        quote={quote}
        suggestedDate={suggestedScheduleDate}
        hideSendScopes={isScheduling}
        onSaved={(newDates) => {
          setLocalStartDates(newDates);
          const scheduled = Object.entries(newDates || {})
            .filter(([, v]) => v)
            .map(([t, v]) => `${t}: ${typeof v === 'object' ? v.date : v}`)
            .join(', ');
          audit('', 'sched_all', scheduled ? `Job scheduled — ${scheduled}` : 'Job schedule updated');
        }}
      />

      {allOptionsTrade && (
        <AllOptionsDialog
          open={allOptionsOpen}
          onOpenChange={setAllOptionsOpen}
          trade={allOptionsTrade}
          quoteId={quote.id}
          quote={quote}
          contractors={contractors}
          items={getTradeItems(allOptionsTrade)}
          attachments={attachments}
        />
      )}

      {previewSendTrade && (
        <ScopePreviewSendDialog
          open={previewSendOpen}
          onOpenChange={setPreviewSendOpen}
          trade={previewSendTrade}
          quote={quote}
          items={(editItems[previewSendTrade] && editItems[previewSendTrade].length > 0) ? editItems[previewSendTrade] : getTradeItems(previewSendTrade)}
          allServiceLineItems={scopeServices}
          contractors={contractors}
          attachments={scopeAttachments}
          getTradeItems={getTradeItems}
          defaultContractorName={selectedContractors[previewSendTrade]?.name || ''}
          onSent={({ toEmail, versionLabel }) => {
            audit(previewSendTrade, 'sent', `Scope sent to ${toEmail} (${versionLabel})`);
            recordScopeSent(previewSendTrade, versionLabel, toEmail);
          }}
        />
      )}
    </div>
  );
}