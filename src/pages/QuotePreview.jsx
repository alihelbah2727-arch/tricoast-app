import SoldReviewBanner from '@/components/quote/SoldReviewBanner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { uploadQuoteVersionSnapshot } from '@/lib/quoteVersionSnapshot';
import { fetchCompleteRecords } from '@/lib/kpiFetch';
import React, { useRef, useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ArrowLeft, Printer, Send, FileSignature, Loader2, Download, ChevronDown, UserPlus, Eye, Upload, Edit, Check, X, Link2, Mail, Languages, GitBranch, RotateCcw } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { formatCurrency, CONSTRUCTION_ORDER, calculateQuoteTotals } from '@/lib/quoteUtils';
import { pickMergedTotals } from '@/lib/mergedQuoteTotals';
import { buildContractHTML } from '@/lib/contractUtils';
import { buildContractHtmlForQuote } from '@/lib/buildContractHtmlForQuote';
import { CERA_STONE_LOGO_URL, isTileInstall, buildTileInstallContractHTML } from '@/lib/tileInstallContract';
import { buildMergedGroups } from '@/lib/mergedQuoteGroups';
import { sectionGroups } from '@/lib/quoteSectionsDisplay';
import { renovationTotals } from '@/lib/quoteSectionTotals';
import { evaluateDocumentationStatus, canMarkSoldWithImages, SOLD_REQUIRES_IMAGE_MESSAGE, canSendContractWithImages, CONTRACT_REQUIRES_IMAGE_MESSAGE } from '@/lib/attachmentUtils';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import { scopeDocServices, scopeDocMaterials } from '@/lib/afsScope';
import { getScopeDesc } from '@/lib/getScopeDesc';
import { isHiddenFlooringAdditionalLine } from '@/lib/quotePreviewVisibility';
import { translateQuoteToFrench, buildFrenchData } from '@/lib/quoteFrench';
import { useToast } from '@/components/ui/use-toast';
import { quoteSendBlock } from '@/lib/quoteSendRules';
import { format } from 'date-fns';
import { fr as frLocale } from 'date-fns/locale';
import { useAuth } from '@/lib/AuthContext';
import { useLanguage } from '@/lib/LanguageContext';
import { labelFr, hasLabelFr } from '@/lib/i18n/labelTable';
import { buildCatalogFrenchMap, isFrenchQuote } from '@/lib/catalogFrench';
import ScopePanel from '@/components/quote/ScopePanel';
import ScopeOfWorkPDF from '@/components/quote/ScopeOfWorkPDF';
import ContractPDF from '@/components/quote/ContractPDF';
import AfsContractPreview from '@/components/quote/AfsContractPreview';
import SendEmailDialog from '@/components/quote/SendEmailDialog';
import RepSignatureDialog from '@/components/quote/RepSignatureDialog';
import PaymentVerificationBanner from '@/components/quote/PaymentVerificationBanner';
import ContractAccessCodePanel from '@/components/quote/ContractAccessCodePanel';
import MaterialAfsSidePanel from '@/components/quote/MaterialAfsSidePanel';
import useUndoableSend from '@/lib/useUndoableSend';
import { createSentVersionLink, getLatestSentVersionUrl } from '@/lib/quoteVersionLink';
import { getSignLink, getCustomerLink } from '@/lib/signLink';
import UndoSendBar from '@/components/email/UndoSendBar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { formatPersonName } from '@/lib/displayName';

const getTaxLabel = (region) => {
  if (region === 'Alberta' || region === 'Calgary' || region === 'Edmonton') return 'GST';
  if (region === 'British Columbia') return 'PST+GST';
  return 'HST';
};

// `customerView` (new UI): show only the quotation sheet, with none of the buttons, banners or
// panels around it. Used by the quote editor's "Customer view" pop-up.
export default function QuotePreview({ id: propId, embedded, onExit, customerView = false }) {
  const { id: paramId } = useParams();
  const id = propId || paramId;
  const navigate = useNavigate();
  // When rendered inside the dashboard modal, route changes would navigate the
  // whole app away — fall back to the modal's exit handler instead.
  const go = (path) => (embedded ? (onExit ? onExit(path) : undefined) : navigate(path));
  const approveMode = new URLSearchParams(window.location.search).get('approve') === 'true';
  const autoContract = new URLSearchParams(window.location.search).get('contract') === 'true';
  // New UI: the quote editor's Send menu opens this screen with ?send=quote or ?send=contract,
  // and the matching send window opens by itself once the quote has loaded.
  const autoSend = new URLSearchParams(window.location.search).get('send');
  const { user } = useAuth();
  const { t: ti } = useLanguage();
  const { toast } = useToast();
  const isSalesRep = user?.role === 'user';
  const surfaceSmsResults = (smsResults) => {
    if (!Array.isArray(smsResults) || smsResults.length === 0) return;
    const ok = smsResults.filter(r => r.success).length;
    const failed = smsResults.filter(r => !r.success);
    if (failed.length === 0) {
      toast({ title: `Text sent to ${ok} number${ok > 1 ? 's' : ''}` });
    } else if (ok === 0) {
      toast({ title: `Text failed: ${failed[0].error}`, variant: 'destructive' });
    } else {
      toast({ title: `Text sent to ${ok}, failed ${failed.length}`, description: failed[0].error, variant: 'destructive' });
    }
  };
  const printRef = useRef(null);
  // Counts automatic refetch attempts when the quote query settles empty —
  // rides out the brief window where a just-saved AFS add-on isn't readable
  // yet so the preview doesn't spin forever on a cached empty result.
  const quoteFetchAttempts = useRef(0);
  const queryClient = useQueryClient();

  const { data: quotes = [], isLoading: quoteLoading, isError: quoteError, error: quoteErr, refetch: refetchQuote } = useQuery({
    queryKey: ['quote', id],
    queryFn: async () => [await base44.entities.Quote.get(id)],
    enabled: !!id && !!user,
    staleTime: 60000,
    retry: false,
  });

  const { data: services = [], isFetched: servicesFetched } = useQuery({
    queryKey: ['serviceLines', id],
    queryFn: () => fetchCompleteRecords('ServiceLineItem', { quote_id: id }),
    select: (rows) => rows.filter((s) => s.service_type !== 'AFS Service Archive'),
    enabled: !!quotes[0],
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['materialLines', id],
    queryFn: () => fetchCompleteRecords('MaterialLineItem', { quote_id: id }),
    select: (rows) => rows.filter((m) => m.source !== 'AFS Archive'),
    enabled: !!quotes[0],
  });

  const { data: attachments = [] } = useQuery({
    queryKey: ['attachments', id],
    queryFn: () => fetchCompleteRecords('QuoteAttachment', { quote_id: id }),
    enabled: !!quotes[0],
  });

  const { data: scopeLineItems = [] } = useQuery({
    queryKey: ['scopeLineItems', id],
    queryFn: () => fetchCompleteRecords('ScopeLineItem', { quote_id: id }),
    enabled: !!quotes[0],
  });



  // Fetch Services entity to map service_number → line_item_name
  const { data: catalogData = [] } = useQuery({
    queryKey: ['preview-service-catalog', services.map(s => s.service_number || s.line_item_name).sort().join(',')],
    queryFn: () => fetchCompleteRecords('Services', { $or: [
      { service_number: { $in: services.map(s => s.service_number).filter(Boolean) } },
      { line_item: { $in: services.map(s => s.line_item_name).filter(Boolean) } },
    ] }),
    enabled: services.length > 0,
    staleTime: 5 * 60 * 1000,
  });

  // Fetch ServiceDependency rules so we can identify dependent (child) line items
  // that depend on a parent — hidden from the Full Kitchen Renovation scope preview.
  const { data: dependencyData = [] } = useQuery({
    queryKey: ['activeServiceDependencies'],
    queryFn: () => fetchCompleteRecords('ServiceDependency', { is_active: true }),
    staleTime: 5 * 60 * 1000,
  });
  // Build map: service_number (string) → line_item name
  const serviceNumberToLineItemName = useMemo(() => {
    const map = {};
    catalogData.forEach(item => {
      if (item.service_number != null && item.line_item) {
        map[String(item.service_number)] = item.line_item;
      }
    });
    return map;
  }, [catalogData]);

  // Canonical service-number format used by the dependency rules and the line
  // items (10.10.XXX). The Services catalog also contains reversed-format
  // duplicates (e.g. 101.10.10) for the same line-item names; without filtering
  // those out, the line_item → service_number map below gets clobbered by the
  // reversed entry, which breaks the dependent-item parent matching and hides
  // real line items like pot lights from the preview.
  const isCanonicalServiceNumber = (sn) => /^10\.10\.\d+$/.test(String(sn));

  const { data: reportData = [] } = useQuery({
    queryKey: ['quoteReport', id],
    queryFn: () => fetchCompleteRecords('QuoteReport', { quote_id: id }),
  });

  const { data: quoteViews = [] } = useQuery({
    queryKey: ['quoteViews', id],
    queryFn: () => base44.entities.QuoteView.filter({ quote_id: id }),
  });
  const report = reportData[0] || {};

  const quote = quotes[0];

  // An add-on (child) quote is paid for through its parent job's add-on payment,
  // so its own report never gets P1 verified. Read the parent's report so the
  // payment banner reflects the payment actually collected for this add-on.
  const parentQuoteId = quote?.parent_quote_id || null;
  const { data: parentReportData = [] } = useQuery({
    queryKey: ['quoteReport', parentQuoteId],
    queryFn: () => fetchCompleteRecords('QuoteReport', { quote_id: parentQuoteId }),
    enabled: !!parentQuoteId,
  });
  const parentReport = parentReportData[0] || null;

  // Auto-retry when the query settles with no quote (a just-saved AFS add-on
  // may not be readable for a moment). A few quick refetches clear the
  // spinner without the user needing to refresh; after that, the loading
  // block below offers a manual retry button.
  useEffect(() => {
    quoteFetchAttempts.current = 0;
  }, [id]);
  useEffect(() => {
    if (quote || quoteLoading || quoteError) return;
    if (quoteFetchAttempts.current >= 3) return;
    const t = setTimeout(() => {
      quoteFetchAttempts.current += 1;
      refetchQuote();
    }, 1200);
    return () => clearTimeout(t);
  }, [quote, quoteLoading, quoteError, refetchQuote]);

  // AFS add-on quotes are adjusted via their preview + the AFS configurator,
  // not the Quote Builder — builder-entry controls are hidden for them.
  const isAfsAddon = !!quote?.parent_quote_id && quote?.renovation_type === 'AFS Add-on';

  const mergedFromIds = quote?.merged_from_quote_ids || [];
  const { data: sourceQuotes = [] } = useQuery({
    queryKey: ['sourceQuotes', mergedFromIds.join(',')],
    queryFn: () => base44.entities.Quote.filter({ id: { $in: mergedFromIds } }),
    enabled: mergedFromIds.length > 0,
  });

  // Combined renovation-type label for the Scope of Work title — lists all merged source
  // types (with #N suffixes for duplicates) joined by " + "; falls back to the single type.
  const mergedRenoLabel = (() => {
    if (!quote) return '';
    const valid = sourceQuotes.filter(Boolean);
    if (valid.length === 0) return quote.renovation_type || '';
    const counts = {};
    valid.forEach(sq => { const rt = sq.renovation_type || quote.renovation_type || 'Other'; counts[rt] = (counts[rt] || 0) + 1; });
    const idx = {};
    return valid.map(sq => {
      const rt = sq.renovation_type || quote.renovation_type || 'Other';
      if (counts[rt] > 1) { idx[rt] = (idx[rt] || 0) + 1; return `${rt} #${idx[rt]}`; }
      return rt;
    }).join(' + ');
  })();

  const [frenchMode, setFrenchMode] = useState(false);
  const [frenchMap, setFrenchMap] = useState({});
  const [translatingFr, setTranslatingFr] = useState(false);

  // Document labels: reviewed French wording first (deterministic, no network),
  // then the translated map for anything customer-specific, else the original.
  const t = (s) => {
    if (s == null || !frenchMode) return s;
    const v = String(s).trim();
    return hasLabelFr(v) ? labelFr(v) : (frenchMap[v] || s);
  };

  const dateText = (d, enFmt = 'MMMM d, yyyy', frFmt = 'd MMMM yyyy') =>
    (d ? format(new Date(d), frenchMode ? frFmt : enFmt, frenchMode ? { locale: frLocale } : undefined) : '');

  // Machine translation of the free text the catalog does not cover (notes, custom
  // line items). Reviewed catalog French always wins over it, so the document is
  // readable in French the instant the mode is on.
  const frTranslationStarted = useRef(false);
  const ensureFrenchTranslation = async () => {
    if (frTranslationStarted.current) return;
    frTranslationStarted.current = true;
    setTranslatingFr(true);
    try {
      const map = await translateQuoteToFrench({ quote, services, materials, sourceQuotes, mergedRenoLabel });
      setFrenchMap(map);
      toast({ title: 'French translation ready' });
    } catch {
      toast({ title: 'French translation failed', variant: 'destructive' });
    } finally {
      setTranslatingFr(false);
    }
  };

  const handleToggleFrench = () => setFrenchMode((on) => !on);

  // Reviewed French wording already stored on the Services catalog (line item
  // names, section titles and every description field) — it is used before the
  // machine translation, so a Quebec document matches the catalog exactly.
  // Declared before frenchData on purpose: frenchData reads it while rendering.
  const catalogFrench = useMemo(() => buildCatalogFrenchMap(catalogData), [catalogData]);

  // French-translated data copies for the document builders (scope / contract / scope PDF).
  const frenchData = useMemo(
    () => buildFrenchData({ quote, services, materials, sourceQuotes, mergedRenoLabel }, frenchMap, catalogFrench),
    [quote, services, materials, sourceQuotes, mergedRenoLabel, frenchMap, catalogFrench]
  );

  // A Quebec quote — or one marked with a French customer — opens in French right
  // away: the reviewed catalog wording is already available, so the preview, scope
  // and contract do not wait on a translation call. Fires once per quote id; the
  // user can still toggle back to English.
  const autoFrenchApplied = useRef('');
  useEffect(() => {
    if (!quote?.id) return;
    if (!isFrenchQuote(quote)) return;
    if (autoFrenchApplied.current === quote.id) return;
    autoFrenchApplied.current = quote.id;
    setFrenchMode(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote?.id, quote?.customer_language, quote?.region]);

  // Machine-translate the wording the catalog does not cover once the line items
  // have loaded — the preview opens before they arrive.
  useEffect(() => {
    if (!frenchMode || !quote?.id) return;
    if (services.length === 0 && materials.length === 0) return;
    if (Object.keys(frenchMap).length > 0) return;
    ensureFrenchTranslation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frenchMode, quote?.id, services.length, materials.length]);

  const [mgmtFeeEnabled, setMgmtFeeEnabled] = useState(null);
  const [savingFee, setSavingFee] = useState(false);
  const [sending, setSending] = useState(false);
  // Sends from this page are queued behind an Undo Send window, so the sender sees
  // the real countdown and can pull a quote back before it reaches the customer.
  // Owns quote-link sends here (it can restore the message as a draft). Contract,
  // purchase-order and scope sends are handled by the app-wide bar instead.
  const undo = useUndoableSend({ excludeKinds: ['contract', 'purchase_order', 'scope'] });

  const handleUndoQuoteSend = async () => {
    const res = await undo.cancel('Undo Send');
    if (res?.cancelled) {
      toast({ title: 'Quote email cancelled', description: 'It was never submitted, so the customer did not receive it.' });
    } else {
      toast({ title: 'Could not cancel', description: res?.message || 'This email has already been submitted and cannot be recalled.', variant: 'destructive' });
    }
  };
  const [showQuoteDialog, setShowQuoteDialog] = useState(false);
  const [showQuoteLinkDialog, setShowQuoteLinkDialog] = useState(false);
  const [sendingPDFLink, setSendingPDFLink] = useState(false);
  const [showRepSigDialog, setShowRepSigDialog] = useState(false);
  const [showContractLinkDialog, setShowContractLinkDialog] = useState(false);
  const [sendingContractLink, setSendingContractLink] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [openingQuoteInOutlook, setOpeningQuoteInOutlook] = useState(false);
  const [openingContractInOutlook, setOpeningContractInOutlook] = useState(false);

  const [showRepSignFirstDialog, setShowRepSignFirstDialog] = useState(false);
  const [showUploadContractDialog, setShowUploadContractDialog] = useState(false);
  const [uploadingContract, setUploadingContract] = useState(false);
  const [contractUploadFile, setContractUploadFile] = useState(null);
  const [approvingQuote, setApprovingQuote] = useState(false);
  const [rejectingQuote, setRejectingQuote] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [showAfsPanel, setShowAfsPanel] = useState(false);

  const handleApproveQuote = async () => {
    setApprovingQuote(true);
    await base44.entities.Quote.update(id, {
      approval_status: 'approved',
      approved_by: user?.email,
      // New UI fix (2026-12-14, Test Lab QA06): record when it was approved. This used to
      // overwrite approval_requested_at (when the consultant asked) and leave approved_at empty,
      // so no approved quote on live has an approval date and the waiting time is lost.
      approved_at: new Date().toISOString(),
    });
    queryClient.invalidateQueries({ queryKey: ['quote', id] });
    setApprovingQuote(false);
    toast({ title: 'Quote approved successfully' });
    if (quote?.sales_rep_email) {
      base44.functions.invoke('notifyApprovalDecision', {
        requester_email: quote.sales_rep_email,
        decision: 'approved',
        item_type: 'Quote',
        item_label: quote.quote_number || '',
        customer_name: quote.customer_name,
        reviewed_by: user?.full_name || user?.email,
        link_url: `${window.location.origin}/quote-preview/${id}`,
      }).catch(() => {});
    }
    go('/approvals');
  };

  const handleRejectQuote = async () => {
    setRejectingQuote(true);
    await base44.entities.Quote.update(id, {
      approval_status: 'rejected',
      approval_notes: rejectNote,
      approved_by: user?.email,
    });
    queryClient.invalidateQueries({ queryKey: ['quote', id] });
    setRejectingQuote(false);
    setShowRejectDialog(false);
    toast({ title: 'Quote rejected' });
    if (quote?.sales_rep_email) {
      base44.functions.invoke('notifyApprovalDecision', {
        requester_email: quote.sales_rep_email,
        decision: 'rejected',
        item_type: 'Quote',
        item_label: quote.quote_number || '',
        customer_name: quote.customer_name,
        notes: rejectNote,
        reviewed_by: user?.full_name || user?.email,
        link_url: `${window.location.origin}/quote-preview/${id}`,
      }).catch(() => {});
    }
    go('/approvals');
  };

  const handleInviteCustomer = async () => {
    if (!quote?.customer_email) {
      toast({ title: 'No customer email on this quote', variant: 'destructive' });
      return;
    }
    setInviting(true);
    try {
      await base44.users.inviteUser(quote.customer_email, 'user');
      toast({ title: `Invitation sent to ${quote.customer_email}` });
    } catch (err) {
      toast({ title: err.message || 'Failed to send invitation', variant: 'destructive' });
    } finally {
      setInviting(false);
    }
  };

  const [openSections, setOpenSections] = useState({
    customer: true,
    scope: true,
    materials: true,
    totals: true,
  });

  // Custom labels for merged source quote headers — keyed by source quote ID
  const [mergedLabels, setMergedLabels] = useState({});
  const [editingLabelId, setEditingLabelId] = useState(null);

  // Resolve the display label for a source quote, given the auto-generated headerLabel fallback
  const getMergedLabel = (sqId, fallback) => mergedLabels[sqId] !== undefined ? mergedLabels[sqId] : fallback;

  useEffect(() => {
    if (quote) setMgmtFeeEnabled(quote.management_fee_enabled ?? false);
  }, [quote?.id]);

  const autoContractOpened = useRef(false);
  useEffect(() => {
    if (autoContract && quote && !autoContractOpened.current) {
      autoContractOpened.current = true;
      if (quote.signed_contract_url) {
        window.open(quote.signed_contract_url, '_blank');
      } else {
        const srcQuote = frenchMode ? frenchData.quote : quote;
        const srcServices = frenchMode ? frenchData.services : services;
        const srcMaterials = frenchMode ? frenchData.materials : materials;
        const srcSources = (frenchMode ? frenchData.sourceQuotes : sourceQuotes).filter(Boolean);
        // Tile installs print the Cera Stone contract with one full payment at signing.
        const html = isTileInstall(srcQuote)
          ? buildTileInstallContractHTML(srcQuote, srcServices, srcMaterials, null, srcSources)
          : buildContractHTML(srcQuote, srcServices, srcMaterials, null, srcSources);
        const w = window.open('', '_blank');
        w.document.write(html);
        w.document.close();
        setTimeout(() => w.print(), 250);
      }
    }
  }, [autoContract, quote?.id]);



  const handleSaveRepSignature = async (dataUrl, date) => {
    await base44.entities.Quote.update(id, { rep_signature: dataUrl, rep_signature_date: date });
    queryClient.invalidateQueries({ queryKey: ['quote', id] });
    setShowRepSigDialog(false);
    toast({ title: 'Signature saved — opening contract send dialog' });
    setShowContractLinkDialog(true);
    // If the customer already signed, the contract is now fully signed — freeze
    // the signed PDF immediately so later Quote Builder edits can't change it.
    if (quote?.customer_signature) {
      base44.functions.invoke('getContractPdfUrl', { quote_id: id }).catch(() => {});
    }
  };

  const sendContractLink = async (recipients, customMessage, _attachments = [], cc = [], sms = {}) => {
    if (!canSendContractWithImages(attachments, quote)) {
      toast({ title: CONTRACT_REQUIRES_IMAGE_MESSAGE, variant: 'destructive' });
      return;
    }
    setShowContractLinkDialog(false);
    setSendingContractLink(true);
    // The signing link carries the server-issued token the contract page and the
    // signature itself require, so it is fetched rather than assembled here.
    let signingUrl = '';
    try {
      signingUrl = await getSignLink(id);
    } catch (e) {
      setSendingContractLink(false);
      setShowContractLinkDialog(true);
      toast({ title: 'Could not create the signing link', description: e?.message || 'Please try again.', variant: 'destructive' });
      return;
    }

    const signingButtonHtml = `
      <div style="text-align:center; margin: 24px 0;">
        <a href="${signingUrl}" style="display:inline-block; padding:14px 32px; background:#F26522; color:white; text-decoration:none; border-radius:8px; font-weight:700; font-size:16px; letter-spacing:0.3px;">
          ✍️ Sign Your Contract
        </a>
      </div>
    `;

    try {
      const safeMessage = (customMessage || '').replace(/\n/g, '<br/>');
      const formattedCustomMessage = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;margin-bottom:24px;">${safeMessage}</div>`;

      const emailBody = `${formattedCustomMessage}${signingButtonHtml}`;

      const sendRes = await base44.functions.invoke('sendContractPDF', {
        to: recipients,
        subject: `Please Sign Your Contract – ${quote.renovation_type} – ${quote.quote_number}`,
        verbiage: emailBody,
        quoteNumber: quote.quote_number,
        quote_id: quote.id,
        customer_name: quote.customer_name,
        cc,
        send_sms: sms.sendSms,
        sms_phones: sms.smsPhones,
        sms_link: signingUrl,
      });
      // The contract waits out its undo window. Its text message, its delivery-log row
      // and the "Sent" stamp on the quote all happen when the email genuinely leaves —
      // an undo takes the whole send back, so none of that is done here.
      if (sendRes?.data?.queued) {
        toast({
          title: `Contract queued for ${recipients.join(', ')}`,
          description: `${sendRes.data.delay_seconds ?? 45} seconds to undo — the text message goes out with it.`,
        });
      } else {
        surfaceSmsResults(sendRes?.data?.sms_results);
        if (!['Sold', 'Sold Paid in Full', 'Cancelled'].includes(quote.status)) {
          await base44.entities.Quote.update(id, { status: 'Sent' });
        }
        toast({ title: `Contract sent to ${recipients.join(', ')}` });
      }
    } catch (err) {
      const msg = err?.response?.data?.error || err?.message || 'Failed to send contract';
      toast({ title: msg, variant: 'destructive' });
      console.error('sendContractLink error:', err);
    } finally {
      setSendingContractLink(false);
    }
  };

  const toggleMgmtFee = async (val) => {
    setMgmtFeeEnabled(val);
    setSavingFee(true);
    const newTotals = calculateQuoteTotals(services, materials, val, quote.materials_markup_pct, quote.tax_rate, quote.condo_charge_enabled, scopeLineItems, quote.contingency_enabled || false, quote.contingency_amount || 0, quote.permit_enabled || false, quote.permit_amount || 0, quote.renovation_type);
    await base44.entities.Quote.update(id, {
      management_fee_enabled: val,
      management_fee: newTotals.managementFee,
      subtotal: newTotals.subtotal,
      tax_amount: newTotals.taxAmount,
      total: newTotals.total,
      monthly_loan_estimate: newTotals.monthlyLoan,
    });
    setSavingFee(false);
  };

  // Build reverse map: line_item_name → service_number. Only keep canonical
  // 10.10.XXX entries so reversed-format catalog duplicates (101.10.10, …)
  // don't overwrite the correct number for a given line-item name — otherwise
  // the dependent-item fallback resolves to the wrong service number and real
  // items like pot lights get hidden from the preview.
  const lineItemNameToServiceNumber = useMemo(() => {
    const map = {};
    catalogData.forEach(item => {
      if (item.service_number != null && item.line_item && isCanonicalServiceNumber(item.service_number)) {
        map[item.line_item] = String(item.service_number);
      }
    });
    return map;
  }, [catalogData]);

  // Dependency rules: child service_number → list of required parent service_numbers.
  // A dependent (child) line item is hidden from the scope only when its required
  // parent is NOT on the quote — when the parent IS present (e.g. Electrical Permit),
  // the child (pot lights, mirror rough-in, …) is a real, separately-charged line
  // item and must appear in the preview.
  const dependencyParentMap = useMemo(() => {
    const map = {};
    dependencyData.forEach(d => {
      if (d.is_active === false || !d.service_number) return;
      const child = String(d.service_number);
      if (!map[child]) map[child] = [];
      if (d.depends_on_service_number) map[child].push(String(d.depends_on_service_number));
    });
    return map;
  }, [dependencyData]);

  // Set of service_numbers present on this quote. Resolves each line item's
  // number via the catalog fallback when service_number wasn't persisted, so a
  // parent (e.g. Electrical Permit) whose line item has no stored service_number
  // is still recognised as present and its dependent children (pot lights, …)
  // are not wrongly hidden from the preview.
  const quoteServiceNumbers = useMemo(() => {
    const set = new Set();
    services.forEach(s => {
      const sNum = s.service_number || lineItemNameToServiceNumber[s.line_item_name];
      if (sNum) set.add(String(sNum));
    });
    return set;
  }, [services, lineItemNameToServiceNumber]);

  // Returns true if a service line item is a dependent (child) that should be
  // hidden — only when none of its required parents are on the quote. Resolves the
  // service_number directly, falling back to the line-item-name → service-number map.
  const isDependentService = (s) => {
    const sNum = s.service_number || lineItemNameToServiceNumber[s.line_item_name_en || s.line_item_name];
    if (!sNum) return false;
    const parents = dependencyParentMap[String(sNum)];
    if (!parents || parents.length === 0) return false;
    return !parents.some(p => quoteServiceNumbers.has(p));
  };



  // For merged quotes, use stored totals (condo charge is a sum of source quotes, not recalculable).
  // For regular quotes, recalculate fresh from live service/material data.
  const getFreshTotals = () => {
    if (!quote) return { subtotal: 0, taxAmount: 0, total: 0, monthlyLoan: 0, serviceTotal: 0, materialTotal: 0, managementFee: 0, taxAmount: 0 };
    const calculated = calculateQuoteTotals(
      services, materials,
      quote.management_fee_enabled,
      quote.materials_markup_pct,
      quote.tax_rate,
      quote.condo_charge_enabled,
      scopeLineItems,
      quote.contingency_enabled || false,
      quote.contingency_amount || 0,
      quote.permit_enabled || false,
      quote.permit_amount || 0,
      quote.renovation_type
    );
    const isMerged = (quote.merged_from_quote_ids || []).length > 0;
    if (!isMerged) return calculated;
    // A merged quote is worth what its own line items add up to (plus the source
    // jobs' permit/contingency money); the source sum is only a fallback when the
    // merged quote has no lines at all. See lib/mergedQuoteTotals.js.
    const valid = (sourceQuotes || []).filter(Boolean);
    const sum = (field) => valid.reduce((s, sq) => s + (sq[field] || 0), 0);
    const combined = valid.length > 0
      ? {
        serviceTotal: sum('service_total'), materialTotal: sum('material_total'),
        managementFee: sum('management_fee'), condoCharge: sum('condo_charge'),
        subtotal: sum('subtotal'), taxAmount: sum('tax_amount'), total: sum('total'),
      }
      : {
        serviceTotal: quote.service_total || 0, materialTotal: quote.material_total || 0,
        managementFee: quote.management_fee || 0, condoCharge: quote.condo_charge || 0,
        subtotal: quote.subtotal || 0, taxAmount: quote.tax_amount || 0, total: quote.total || 0,
      };
    const resolved = { ...calculated, ...pickMergedTotals(calculated, combined) };
    return { ...resolved, monthlyLoan: (resolved.total || 0) > 0 ? resolved.total * 0.00899 : 0 };
  };

  // Returns the best available description for a service line item
  const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';

  // Scope line item text (falls back to the line item name when it has no
  // description). A line item name that exists in the catalog takes the catalog's
  // reviewed French; free text still goes through the translated map.
  const tItem = (s) => {
    const raw = getDesc(s);
    if (!frenchMode || !raw) return raw;
    return catalogFrench[String(raw).trim()] || t(raw);
  };

  // Same as tItem, but resolves the trade's own scope document wording, so an
  // edit saved against a trade in Scheduling shows up here for that trade.
  const tItemFor = (s, trade) => {
    const raw = getScopeDesc(s, trade) || getDesc(s);
    if (!frenchMode || !raw) return raw;
    return catalogFrench[String(raw).trim()] || t(raw);
  };

  // Format description text with bullet points (converts lines starting with - or • to proper bullets)
  const formatDescription = (desc) => {
    if (!desc) return null;
    const lines = desc.split('\n').filter(l => l.trim() !== '');
    const hasBullets = lines.some(line => line.trim().startsWith('-') || line.trim().startsWith('•'));

    if (hasBullets) {
      return (
        <div className="text-[11px] text-gray-600 leading-relaxed space-y-0.5">
          {lines.map((line, idx) => {
            const isBullet = line.trim().startsWith('-') || line.trim().startsWith('•');
            if (isBullet) {
              return (
                <div key={idx} className="flex gap-1.5">
                  <span className="text-primary font-bold mt-0.5">•</span>
                  <span>{line.replace(/^[-•]\s*/, '').trim()}</span>
                </div>
              );
            }
            return <div key={idx}>{line}</div>;
          })}
        </div>
      );
    }

    return (
      <div className="text-[11px] text-gray-600 leading-relaxed flex gap-1.5">
        <span className="text-primary font-bold mt-0.5 shrink-0">•</span>
        <span className="whitespace-pre-wrap">{desc}</span>
      </div>
    );
  };

  const buildScopeHTML = (sourceQuotesOverride, opts = {}, data = {}) => {
    const { hideTotals = false, hideMaterialPricing = false, plainCurrency = false } = opts;
    // The printed / downloaded copy shows amounts without a dollar sign.
    const money = (n) => plainCurrency
      ? Number(n || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : `$${Number(n || 0).toFixed(2)}`;
    const Q = data.quote || quote;
    const SV = data.services || services;
    const MA = data.materials || materials;
    const SQ = data.sourceQuotes || sourceQuotes;
    const MRL = data.mergedRenoLabel || mergedRenoLabel;
    const mergedSources = sourceQuotesOverride || SQ.filter(Boolean);
    // Scope documents carry the service scope only — AFS material changes
    // ('AFS Adjustment' lines) are omitted.
    // French copies keep the English catalog values in `*_en`, so section
    // grouping, construction order and the exclusions below never depend on the
    // language the document is generated in; only the display text is French.
    const tradeKeyOf = (s) => s.service_type_en || s.service_type || s.category_en || s.category;
    const tradeLabelOf = (items, key) => items[0]?.service_type || items[0]?.category || key;
    // The printed scope document uses each trade's saved scope wording, matching
    // the Scope Documents editor in Scheduling.
    const docDescOf = (s) => {
      const trade = s.service_type || s.category_en || s.category;
      const raw = getScopeDesc(s, trade) || getDesc(s);
      if (!frenchMode || !raw) return raw;
      return catalogFrench[String(raw).trim()] || t(raw);
    };

    const sortedServices = scopeDocServices(SV)
      .filter(s => {
        if (!s.line_item_name || (s.line_item_name_en || s.line_item_name) === 'Plumbing Minimum Labour Fee' || s.is_optional) return false;
        if (!s.category && !s.service_type && !s.is_custom) return false;
        if (isDependentService(s)) return false;
        // Flooring & Wall Install: "additional …" dependency wording never shows.
        if (isHiddenFlooringAdditionalLine(s, tradeKeyOf(s))) return false;
        return true;
        })
        .sort((a, b) => {
        const aIdx = CONSTRUCTION_ORDER.indexOf(tradeKeyOf(a));
        const bIdx = CONSTRUCTION_ORDER.indexOf(tradeKeyOf(b));
        return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
        });

    const grouped = {};
    sortedServices.forEach(s => {
      const key = tradeKeyOf(s) || 'Custom';
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(s);
    });

    const validMats = scopeDocMaterials(MA).filter(m => m.material && !m.is_optional);

    // If merged quote, group first by source_renovation_type, then by service type
    const isMergedQuote = (Q.merged_from_quote_ids || []).length > 0;
    // Each trade renders as a navy band with the scope wording beneath it, the
    // same way the on-screen preview lays a trade out.
    const tradeBlockHtml = (items) => {
      const rows = items.map((s, i) => `<div style="padding:8px 12px; background:${i % 2 === 0 ? 'white' : '#f8f9fa'}; border-bottom:${i < items.length - 1 ? '1px solid #f0f0f0' : 'none'};">${docDescOf(s)}</div>`).join('');
      return `<div style="margin-bottom:12px;"><div style="background:#1B2A4A; color:white; padding:6px 12px; border-radius:4px 4px 0 0; font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.3px;">${t(tradeLabelOf(items, items[0]?.service_type || items[0]?.category))}</div><div style="border:1px solid #e5e7eb; border-top:none; border-radius:0 0 4px 4px; overflow:hidden;">${rows}</div></div>`;
    };
    let serviceGroupsHtml = '';
    if (isMergedQuote) {
      const validSources = mergedSources.filter(Boolean);
      const renoLabelMap = {};
      validSources.forEach(sq => {
        const rt = sq.renovation_type || Q.renovation_type || '';
        if (rt && !(rt in renoLabelMap)) renoLabelMap[rt] = getMergedLabel(sq.id, rt);
      });
      const groupedByReno = {};
      const renoOrder = [];
      sortedServices.forEach(s => {
        const key = s.source_renovation_type || Q.renovation_type || 'Other';
        if (!groupedByReno[key]) { groupedByReno[key] = []; renoOrder.push(key); }
        groupedByReno[key].push(s);
      });
      serviceGroupsHtml = renoOrder.map(renoType => {
        const headerLabel = renoLabelMap[renoType] || renoType;
        const renoServices = groupedByReno[renoType];
        const renoGrouped = {};
        renoServices.forEach(s => {
          const key = tradeKeyOf(s);
          if (!renoGrouped[key]) renoGrouped[key] = [];
          renoGrouped[key].push(s);
        });
        const innerHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(renoGrouped)])]
          .filter(key => renoGrouped[key])
          .map(key => tradeBlockHtml(renoGrouped[key])).join('');
        return `<div style="font-size:13px; font-weight:800; color:white; background:#F26522; padding:6px 14px; border-radius:6px; margin:18px 0 10px 0;">${headerLabel}</div>${innerHtml}`;
      }).join('');
    } else {
      // One band per renovation section when the quote holds more than one
      const tradeBlocks = (items) => {
        const byTrade = {};
        items.forEach(s => {
          const key = tradeKeyOf(s) || 'Custom';
          if (!byTrade[key]) byTrade[key] = [];
          byTrade[key].push(s);
        });
        return [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(byTrade)])]
          .filter(key => byTrade[key])
          .map(key => tradeBlockHtml(byTrade[key])).join('');
      };
      const secGroups = sectionGroups(sortedServices);
      serviceGroupsHtml = secGroups.length
        ? secGroups.map(g => `<div style="font-size:13px; font-weight:800; color:white; background:#F26522; padding:6px 14px; border-radius:6px; margin:18px 0 10px 0;">${t(g.label)}</div>` + tradeBlocks(g.items)).join('')
        : tradeBlocks(sortedServices);
    }

    const allowanceTableHtml = (rows) => {
      const th = (label, align) => `<th style="background:#1B2A4A; color:white; text-align:${align}; padding:8px 12px; font-size:11px;">${t(label)}</th>`;
      const body = rows.map((m, i) => {
        const unit = (m.unit_price || 0) !== 0 ? (m.unit_price || 0) : (m.material_allowance || 0);
        const priceCell = hideMaterialPricing || unit === 0 ? '—' : money(unit);
        const totalCell = hideMaterialPricing ? '—' : money(unit * (m.quantity || 1));
        return `<tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'};">
          <td style="padding:8px 12px; font-size:12px; border-bottom:1px solid #eee;">${t(m.material)}</td>
          <td style="padding:8px 12px; font-size:11px; color:#666; border-bottom:1px solid #eee;">${m.description ? t(m.description) : ''}</td>
          <td style="padding:8px 12px; font-size:12px; text-align:right; border-bottom:1px solid #eee;">${m.quantity || 1}</td>
          <td style="padding:8px 12px; font-size:12px; text-align:right; border-bottom:1px solid #eee;">${priceCell}</td>
          <td style="padding:8px 12px; font-size:12px; text-align:right; border-bottom:1px solid #eee; font-weight:600;">${totalCell}</td>
        </tr>`;
      }).join('');
      return `<table style="width:100%; border-collapse:collapse;"><thead><tr>${th('Material', 'left')}${th('Description', 'left')}${th('Qty', 'right')}${th('Price / Allowance', 'right')}${th('Total', 'right')}</tr></thead><tbody>${body}</tbody></table>`;
    };

    const allowancesHtml = (() => {
      if (validMats.length === 0) return '';
      const heading = `<div style="font-weight:700; margin:14px 0 6px 0;">${t('Material Allowances')}</div>`;
      if ((Q.merged_from_quote_ids || []).length === 0) {
        const matSections = sectionGroups(validMats);
        if (!matSections.length) return heading + allowanceTableHtml(validMats);
        return heading + matSections.map(g =>
          `<div style="font-size:12px; font-weight:800; color:white; background:#F26522; padding:5px 12px; border-radius:4px; margin:14px 0 8px 0;">${t(g.label)}</div>` + allowanceTableHtml(g.items)
        ).join('');
      }
      // Merged quote — one table per source renovation type
      const renoLabelMap = {};
      mergedSources.forEach(sq => {
        const rt = sq.renovation_type || Q.renovation_type || '';
        if (rt && !(rt in renoLabelMap)) renoLabelMap[rt] = getMergedLabel(sq.id, rt);
      });
      const groupedByReno = {};
      const renoOrder = [];
      validMats.forEach(m => {
        const key = m.source_renovation_type || Q.renovation_type || 'Other';
        if (!groupedByReno[key]) { groupedByReno[key] = []; renoOrder.push(key); }
        groupedByReno[key].push(m);
      });
      return heading + renoOrder.map(renoType => {
        const chunk = groupedByReno[renoType];
        if (chunk.length === 0) return '';
        const headerLabel = renoLabelMap[renoType] || renoType;
        return `<div style="margin-bottom:14px;"><div style="background:#F26522; color:white; padding:5px 12px; border-radius:4px 4px 0 0; font-size:12px; font-weight:800;">${headerLabel}</div>${allowanceTableHtml(chunk)}</div>`;
      }).join('');
    })();

    const notesHtml = Q.notes ? `<div style="margin:20px 0; padding:12px; border:1px solid #ddd; background:#f9f9f9; font-size:14px;"><strong>${t('Notes')}:</strong><br>${Q.notes.replace(/\n/g, '<br>')}</div>` : '';
    const afterSoldNotesHtml = Q.after_sold_notes ? `<div style="margin:20px 0; padding:12px; border:1px solid #f59e0b; background:#fffbeb; font-size:14px;"><strong>${t('After Sold Notes')}:</strong><br>${Q.after_sold_notes.replace(/\n/g, '<br>')}</div>` : '';

    // Always recalculate to ensure correct tax
    const freshTotals = getFreshTotals();
    const taxRate = Q.tax_rate || 13;
    const taxLabel = getTaxLabel(Q.region);
    const subtotal = freshTotals.subtotal;
    const taxAmount = freshTotals.taxAmount;
    const total = freshTotals.total;
    const monthly = freshTotals.monthlyLoan;
    const quoteDate = dateText(Q.quote_date);

    const optionalServiceItems = SV.filter(s => s.is_optional && s.line_item_name);
    const optionalMaterialItems = MA.filter(m => m.is_optional && m.material);
    const optionalServicesListHtml = optionalServiceItems.length > 0
      ? optionalServiceItems.map(s => {
          const itemMonthly = s.unit_price > 0 ? s.unit_price * 0.00899 : 0;
          return `<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;background:white;border-radius:4px;border:1px solid #d9eeff;margin-top:4px;font-size:11px;"><div style="flex:1;"><div style="color:#555;">${t(s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name)}</div>${itemMonthly > 0 ? `<div style="font-size:10px;color:#666;margin-top:2px;">~${money(itemMonthly)}/mo</div>` : ''}</div>${s.unit_price > 0 ? `<div style="text-align:right;margin-left:12px;white-space:nowrap;"><div style="font-weight:700;color:#1B2A4A;">${money(s.unit_price)}</div></div>` : ''}</div>`;
        }).join('')
      : '';
    const optionalMaterialsListHtml = optionalMaterialItems.map(m => {
      const matTotal = (m.unit_price || 0) * (m.quantity || 1);
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;background:white;border-radius:4px;border:1px solid #d9eeff;margin-top:4px;font-size:11px;"><div style="flex:1;"><div style="color:#555;">${m.material}${m.description ? ' – ' + m.description : ''}</div><div style="font-size:10px;color:#666;margin-top:2px;">${t('Optional material — not included in total')}</div></div>${matTotal > 0 ? `<div style="text-align:right;margin-left:12px;white-space:nowrap;"><div style="font-weight:700;color:#1B2A4A;">${money(matTotal)}</div></div>` : ''}</div>`;
    }).join('');
    const optionalTotal = optionalServiceItems.reduce((sum, s) => sum + (s.unit_price || 0), 0)
      + optionalMaterialItems.reduce((sum, m) => sum + (m.unit_price || 0) * (m.quantity || 1), 0);
    const optionalMonthly = optionalTotal > 0 ? optionalTotal * 0.00899 : 0;
    const optionalHtml = (optionalServiceItems.length > 0 || optionalMaterialItems.length > 0 || Q.optional_line_items)
      ? `<div style="margin:20px 0; padding:12px; border:1px solid #a0c8f0; background:#f0f8ff; font-size:14px; border-radius:6px;"><strong>${t('Optional Line Items')}</strong>${optionalServicesListHtml}${optionalMaterialsListHtml}${Q.optional_line_items ? `<div style="margin-top:8px;">${Q.optional_line_items.replace(/\n/g, '<br>')}</div>` : ''}${optionalTotal > 0 ? `<div style="display:flex;justify-content:space-between;margin-top:12px; padding-top:10px; border-top:1px solid #a0c8f0; font-size:12px; font-weight:800; color:#1B2A4A;"><span>${t('Optional Items Subtotal')}</span><span>${money(optionalTotal)}</span></div>` : ''}${optionalMonthly > 0 ? `<div style="margin-top:12px; padding-top:10px; border-top:1px solid #a0c8f0;"><div style="font-size:11px; color:#1B2A4A; font-weight:600; margin-bottom:4px;">${t('Project Monthly Loan Estimate')}</div><div style="font-size:12px; color:#1B2A4A; font-weight:700;">${money(optionalMonthly)} ${t('per month for 60 months at 8.99% APR')}</div></div>` : ''}</div>`
      : '';

    // Signatures — shown exactly as the preview shows them once a signature exists.
    const signatureCard = (title, inner) => `<div style="background:#f8f9fa; border-radius:8px; padding:14px;"><div style="font-size:10px; text-transform:uppercase; color:#888; font-weight:600; margin-bottom:8px;">${title}</div>${inner}</div>`;
    const signaturesHtml = (Q.customer_signature || Q.rep_signature) ? `<div style="margin-top:28px; padding-top:16px; border-top:2px solid #eee;">
      <div style="font-size:13px; font-weight:700; color:#1B2A4A; margin-bottom:14px;">${t('Contract Signatures')}</div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
        ${signatureCard(t('Customer Signature'), Q.signed_contract_url
          ? `<div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; padding:10px;"><div style="font-size:11px; color:#15803d; font-weight:600; margin-bottom:4px;">✓ ${t('Manual signed contract uploaded')}</div>${Q.signed_contract_uploaded_by ? `<div style="font-size:10px; color:#555;">${t('By')}: ${Q.signed_contract_uploaded_by}</div>` : ''}${Q.signed_contract_uploaded_date ? `<div style="font-size:10px; color:#555;">${t('Date')}: ${Q.signed_contract_uploaded_date}</div>` : ''}</div>`
          : Q.customer_signature
            ? `<div style="border:2px solid #16a34a; border-radius:6px; padding:8px; background:#f0fdf4; display:inline-block;"><img src="${Q.customer_signature}" alt="Customer Signature" style="max-height:70px; max-width:100%; display:block; background:white;" /></div>${Q.customer_printed_name ? `<div style="font-size:11px; color:#333; margin-top:6px; font-style:italic;"><span style="color:#888;">${t('Printed name')}:</span> ${Q.customer_printed_name}</div>` : ''}${Q.customer_signature_date ? `<div style="font-size:10px; color:#555; margin-top:2px;">${t('Signed')}: ${Q.customer_signature_date}</div>` : ''}`
            : `<div style="font-size:11px; color:#aaa; font-style:italic;">${t('Not yet signed')}</div>`)}
        ${signatureCard(t('Sales Rep Signature'), Q.rep_signature
          ? `<div style="border:2px solid #1B2A4A; border-radius:6px; padding:8px; background:#eef1f7; display:inline-block;"><img src="${Q.rep_signature}" alt="Rep Signature" style="max-height:70px; max-width:100%; display:block; background:white;" /></div>${Q.rep_signature_date ? `<div style="font-size:10px; color:#555; margin-top:6px;">${t('Signed')}: ${Q.rep_signature_date}</div>` : ''}`
          : `<div style="font-size:11px; color:#aaa; font-style:italic;">${t('Not yet signed')}</div>`)}
      </div>
    </div>` : '';

    const mergedBreakdownHtml = (() => {
      if (mergedSources.length === 0) return '';
      const mbTypeCounts = mergedSources.reduce((acc, sq) => { acc[sq.renovation_type] = (acc[sq.renovation_type] || 0) + 1; return acc; }, {});

      const mbTypeIndexes = {};
      const rows = mergedSources.map(sq => {
      const isDup = mbTypeCounts[sq.renovation_type] > 1;
      mbTypeIndexes[sq.renovation_type] = (mbTypeIndexes[sq.renovation_type] || 0) + 1;
      const autoMbLabel = sq.renovation_type ? (isDup ? `${sq.renovation_type} #${mbTypeIndexes[sq.renovation_type]}` : sq.renovation_type) : '';
      const label = getMergedLabel(sq.id, autoMbLabel);
      const jobTotal = sq.total || 0;
      return `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:7px 0; border-bottom:1px solid #eee; font-size:12px;">
          <div>
            <span style="font-family:monospace; color:#F26522; font-weight:600;">${sq.quote_number}</span>
            ${label ? `<span style="color:#6b7280; margin-left:6px;">· ${label}</span>` : ''}
          </div>
          <span style="font-weight:700; color:#1B2A4A;">${money(jobTotal)}</span>
        </div>`;
      }).join('');
      const grandTotal = mergedSources.reduce((sum, sq) => sum + (sq.total || 0), 0);
      const grandTotalRow = mergedSources.length > 1
        ? `<div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0 4px 0; font-size:13px; font-weight:800; color:#1B2A4A; margin-top:4px;"><span>${t('Combined Total (incl. tax)')}</span><span style="color:#F26522;">${money(grandTotal)}</span></div>`
        : '';
      return `<div style="margin-top:16px; border:1px solid #e5e7eb; border-radius:8px; padding:12px; background:#f8f9fa;"><div style="font-size:10px; font-weight:700; text-transform:uppercase; color:#888; letter-spacing:0.5px; margin-bottom:8px;">${t('Job Breakdown')}</div>${rows}${grandTotalRow}</div>`;
    })();

    return `<!DOCTYPE html>
<html lang="${frenchMode ? 'fr' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <title>Quote ${quote.quote_number}</title>
  <style>
    @media print {
      @page { size: portrait; margin: 0.5in; }
      body { margin: 0 !important; }
    }
  </style>
</head>
<body style="font-family: Arial, sans-serif; margin: 0; padding: 32px 40px; color:#111; font-size:12px; line-height:1.4; max-width: 720px; margin-left: auto; margin-right: auto;">
  <!-- Header -->
  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; padding-bottom:14px; border-bottom:3px solid #F26522;">
  <div style="display:flex; align-items:center; gap:16px;">
    <div style="display:flex; flex-direction:column; align-items:flex-start;">
      <img src="${isTileInstall(Q) ? CERA_STONE_LOGO_URL : 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png'}" alt="${isTileInstall(Q) ? 'Cera Stone Ltd.' : 'TriCoast Logo'}" style="height:60px; width:auto;" />
      <div style="color:#D32F2F; font-size:10px; font-weight:700; margin-top:4px; letter-spacing:0.3px; display:flex; align-items:center; gap:4px;"><img src="https://flagcdn.com/w80/ca.png" alt="Canada Flag" style="width:16px; height:11px; display:block;" />A Proud Canadian Company<img src="https://flagcdn.com/w80/ca.png" alt="Canada Flag" style="width:16px; height:11px; display:block;" /></div>
    </div>
    <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png" alt="Home Depot Home Services" style="height:54px; object-fit:contain;" />
  </div>
  <div style="text-align:right;">
      <div style="font-size:16px; font-weight:800; color:#1B2A4A;">${t('QUOTATION')}</div>
      <div style="font-size:12px; color:#555; margin-top:2px;">${Q.quote_number || ''}</div>
      <div style="font-size:11px; color:#888;">${quoteDate}</div>

    </div>
  </div>

  <!-- Customer & Consultant -->
  <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:16px;">
    <div style="background:#f6f7f8; border-radius:6px; padding:12px;">
      <div style="font-size:9px; text-transform:uppercase; color:#999; font-weight:700; margin-bottom:4px;">${t('Customer')}</div>
      <div style="font-weight:700; font-size:12px;">${Q.customer_name || ''}</div>
      ${Q.customer_address ? `<div style="font-size:11px; color:#555; margin-top:2px;">${Q.customer_address}</div>` : ''}
      ${Q.customer_email ? `<div style="font-size:11px; color:#555;">${Q.customer_email}</div>` : ''}
      ${Q.customer_phone ? `<div style="font-size:11px; color:#555;">${Q.customer_phone}</div>` : ''}
    </div>
    <div style="background:#f6f7f8; border-radius:6px; padding:12px;">
      <div style="font-size:9px; text-transform:uppercase; color:#999; font-weight:700; margin-bottom:4px;">${t('Consultant')}</div>
      <div style="font-weight:700; font-size:12px;">${formatPersonName(Q.sales_rep_name)}</div>
      ${Q.sales_rep_email ? `<div style="font-size:11px; color:#555; margin-top:2px;">${Q.sales_rep_email}</div>` : ''}
      ${Q.sales_rep_phone ? `<div style="font-size:11px; color:#555;">${Q.sales_rep_phone}</div>` : ''}
      ${Q.store_name ? `<div style="font-size:11px; color:#555;">${t('Store')}: ${Q.store_name} (${Q.store_number || ''})</div>` : ''}
      ${Q.district ? `<div style="font-size:11px; color:#555;">${t('District')}: ${Q.district}</div>` : ''}
    </div>
  </div>

  <!-- Scope Title -->
  <div style="text-align:center; font-weight:700; font-size:13px; margin:14px 0; padding:8px 0; border-top:1px solid #d9d9d9; border-bottom:1px solid #d9d9d9; color:#1B2A4A;">${t('SCOPE OF WORK')} – ${MRL} – ${quoteDate}</div>

  ${serviceGroupsHtml}
  ${allowancesHtml}

  ${mergedBreakdownHtml}

  <!-- Totals -->
  ${!hideTotals ? `<div style="margin-top:16px; border-top:1px solid #d9d9d9; padding-top:12px; max-width:300px; margin-left:auto;">
    ${freshTotals.managementFee > 0 ? `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f0f0f0;font-size:12px;"><span style="color:#666;">${t('Management Fee (25%)')}</span><span style="font-weight:600;">${money(freshTotals.managementFee)}</span></div>` : ''}
    ${renovationTotals({ services: sortedServices, materials: validMats, quote: { ...Q, subtotal } }).map(r => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f0f0f0;font-size:12px;"><span style="color:#666;">${t(r.label)}</span><span style="font-weight:600;">${money(r.total)}</span></div>`).join('')}
    <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f0f0f0;font-size:12px;"><span style="color:#666;">${t('Subtotal (pre-tax)')}</span><span style="font-weight:600;">${money(subtotal)}</span></div>
    <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #f0f0f0;font-size:12px;"><span style="color:#666;">${taxLabel} (${taxRate}%)</span><span style="font-weight:600;">${money(taxAmount)}</span></div>
    <div style="background:#F47920;color:white;padding:10px 14px;border-radius:6px;margin-top:8px;display:flex;justify-content:space-between;font-size:14px;font-weight:800;"><span>${t('TOTAL')} (${t('incl.')} ${t(taxLabel)})</span><span>${money(total)}</span></div>
  </div>
  ${monthly > 0 ? `<div style="margin-top:10px;padding:10px 14px;background:#f0f7ff;border:1px solid #b3d4f5;border-radius:6px;font-size:11px;color:#1B2A4A;">💳 ${t('Home Depot Project Loan')}: <strong>${money(monthly)} ${t('per month for 60 months at 8.99% APR')}</strong> — <a href="https://www.financeit.ca/s/2XdDYg" target="_blank" rel="noopener noreferrer" style="color:#F26522;">${t('Apply here')}</a></div>` : ''}` : ''}

  ${notesHtml}
  ${afterSoldNotesHtml}
  ${optionalHtml}
  ${signaturesHtml}
  <div style="margin-top:24px; padding-top:10px; border-top:2px solid #eee; font-size:10px; color:#999; text-align:center;">
    <div>${t('Prices valid for 30 days')}</div>
    <div style="margin-top:4px; color:#ccc;">${t('TriCoast Renovations')} • ${t("Home Depot's National Renovator")}</div>
  </div>
</body>
</html>`;
  };

  // Uploads the scope HTML and returns the file_url (used by Send Quote / Send Contract)
  const generateAndUploadScopeHTML = async (opts = {}) => {
    const html = buildScopeHTML(undefined, opts, frenchMode ? frenchData : {});
    const htmlFile = new File([new Blob([html], { type: 'text/html' })], `quote-${quote.quote_number}.html`, { type: 'text/html' });
    const { file_url } = await base44.integrations.Core.UploadFile({ file: htmlFile });
    return file_url;
  };

  const sendQuote = async (recipients, verbiage, _attachments = [], cc = [], sms = {}, options = {}) => {
    setSending(true);
    setShowQuoteDialog(false);
    const hideMaterialPricing = options.hideMaterialPricing === true;
    const attachmentLinks = attachments.length > 0
      ? `<br/><br/><strong>Attachments:</strong><ul>${attachments.map(a => `<li><a href="${a.file_url}">${a.file_name}</a></li>`).join('')}</ul>`
      : '';

    const body = `
      ${verbiage.replace(/\n/g, '<br/>')}
      ${attachmentLinks}
    `;

    try {
      const scopeUrl = await generateAndUploadScopeHTML({ hideMaterialPricing });
      // Freeze this exact version and share its own link — the customer must
      // never see later unsent edits in the Quote Builder.
      const { url: smsLink, token: versionToken } = await createSentVersionLink(quote.id, { channel: 'email', recipients, hideMaterialPricing });
      const sendRes = await base44.functions.invoke('sendQuoteEmail', {
        recipients,
        subject: `Your Quote from Tri Coast Renovations — ${quote.quote_number}`,
        body,
        attachment_url: scopeUrl,
        attachment_name: `scope-of-work-${quote.quote_number}.html`,
        quote_id: quote.id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
        cc,
        send_sms: sms.sendSms,
        sms_phones: sms.smsPhones,
        sms_link: smsLink,
        version_token: versionToken,
        hide_material_pricing: hideMaterialPricing,
      });
      const sendData = sendRes?.data || {};
      surfaceSmsResults(sendData.sms_results);
      if (!['Sold', 'Sold Paid in Full', 'Cancelled'].includes(quote.status)) {
        await base44.entities.Quote.update(id, { status: 'Sent' });
      }
      // New UI: keep a copy of the quote exactly as it was sent, in its Version history.
      // Never blocks or fails the send.
      try {
        const existing = await base44.entities.QuoteVersion.filter({ quote_id: id }).catch(() => []);
        const next = (existing.length ? Math.max(...existing.map(v => v.version_number || 0)) : 0) + 1;
        const payload_uri = await uploadQuoteVersionSnapshot({ quote, services, materials });
        await base44.entities.QuoteVersion.create({
          quote_id: id,
          version_number: next,
          label: `Sent to customer ${new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' })}`,
          saved_by_name: user?.full_name || '',
          saved_by_email: user?.email || '',
          payload_uri,
          total: quote.total,
        });
      } catch (versionErr) {
        console.warn('Could not save the sent version:', versionErr?.message || versionErr);
      }
      if (sendData.scheduled_email_id) {
        undo.attach(sendData);
        toast({
          title: `Quote queued for ${recipients.join(', ')}`,
          description: `Sending in ${sendData.delay_seconds || 45} seconds — use Undo if anything needs fixing.`,
        });
      } else {
        toast({ title: `Quote sent to ${recipients.join(', ')}` });
      }
    } catch (error) {
      toast({ title: error.message?.includes('connection') ? 'Outlook not connected — go to Profile to connect your email' : 'Failed to send quote', variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  // Quote approval gating — declared before early return to satisfy Rules of Hooks
  const { data: salesRepUserData = [], isFetched: salesRepFetched } = useQuery({
    queryKey: ['salesRepUser', quote?.sales_rep_email],
    queryFn: () => base44.entities.User.filter({ email: quote.sales_rep_email }),
    enabled: !!quote?.sales_rep_email,
  });

  // Enrich quote with rep's profile phone if not already stored on the quote
  const quoteWithPhone = useMemo(() => {
    if (!quote) return quote;
    const repPhone = salesRepUserData[0]?.phone;
    if (repPhone && !quote.sales_rep_phone) {
      return { ...quote, sales_rep_phone: repPhone };
    }
    return quote;
  }, [quote, salesRepUserData]);

  // ?send=quote / ?send=contract (from the quote editor's Send menu). Waits for the lines and
  // the consultant's profile so the same send rule as the buttons below is applied.
  const autoSendDone = useRef(false);
  useEffect(() => {
    if (customerView || autoSendDone.current || (autoSend !== 'quote' && autoSend !== 'contract')) return;
    if (!quote || !user || !servicesFetched || (quote.sales_rep_email && !salesRepFetched)) return;
    autoSendDone.current = true;
    const block = quoteSendBlock({ quote, user, repProfile: salesRepUserData[0], services });
    if (block.blocked) {
      toast({ title: 'This quote can\'t be sent yet', description: block.reason, variant: 'destructive' });
      return;
    }
    if (autoSend === 'quote') { setShowQuoteLinkDialog(true); return; }
    if (!canSendContractWithImages(attachments, quote)) { toast({ title: CONTRACT_REQUIRES_IMAGE_MESSAGE, variant: 'destructive' }); return; }
    if (!quote.rep_signature) setShowRepSignFirstDialog(true); else setShowContractLinkDialog(true);
  }, [autoSend, quote?.id, user, servicesFetched, salesRepFetched]);

  if (!quote) {
    const exhausted = quoteFetchAttempts.current >= 3;
    const showRetry = exhausted || quoteError;
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
        {!showRetry ? (
          <>
            <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
            <p className="text-sm text-muted-foreground">{ti('preview.loadingQuote')}</p>
          </>
        ) : (
          <>
            <p className="text-sm font-medium text-foreground">{ti('preview.couldNotLoad')}</p>
            <p className="text-xs text-muted-foreground max-w-sm">
              {quoteError ? (quoteErr?.message || ti('preview.anErrorOccurred')) : ti('preview.mayStillBeSaving')}
            </p>
            <Button
              variant="outline"
              onClick={() => { quoteFetchAttempts.current = 0; refetchQuote(); }}
              className="gap-2"
            >
              <RotateCcw className="w-4 h-4" /> {ti('preview.retry')}
            </Button>
          </>
        )}
      </div>
    );
  }

  // Filter blank, exclude optional items, exclude dependents, and sort by construction order
  const validServices = services
    .filter(s => {
      if (!s.line_item_name || s.line_item_name === 'Plumbing Minimum Labour Fee' || s.is_optional) return false;
      if (!s.category && !s.service_type && !s.is_custom) return false;
      if (isDependentService(s)) return false;
      // Flooring & Wall Install: "additional …" dependency wording never shows.
      if (isHiddenFlooringAdditionalLine(s)) return false;
      return true;
      })
      .sort((a, b) => {
      const aKey = a.service_type || a.category;
      const bKey = b.service_type || b.category;
      // Ensure 'Permits' appears after standard trades
      const aIdx = aKey === 'Permits' ? 999 : CONSTRUCTION_ORDER.indexOf(aKey);
      const bIdx = bKey === 'Permits' ? 999 : CONSTRUCTION_ORDER.indexOf(bKey);
      return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
    });

  // Group by service_type for display
  const groupedServices = {};
  validServices.forEach(s => {
    const key = s.service_type || s.category || 'Custom';
    if (!groupedServices[key]) groupedServices[key] = [];
    groupedServices[key].push(s);
  });

  const validMaterials = materials.filter(m => m.material && !m.is_optional);

  const handleOpenContractPreview = (html) => {
    if (quote?.signed_contract_url) {
      window.open(quote.signed_contract_url, '_blank');
      return;
    }
    const w = window.open('', '_blank');
    w.document.write(html);
    w.document.close();
    setTimeout(() => w.print(), 250);
  };

  // Preview the contract from inside the Send Contract Link dialog, using the
  // same region / add-on / private routing as the Contract PDF button.
  const handlePreviewContractFromSend = () => {
    const { html } = buildContractHtmlForQuote(
      frenchMode ? frenchData.quote : quoteWithPhone,
      frenchMode ? frenchData.services : services,
      frenchMode ? frenchData.materials : materials,
      (frenchMode ? frenchData.sourceQuotes : sourceQuotes).filter(Boolean)
    );
    handleOpenContractPreview(html);
  };

  const handleUploadSignedContract = async () => {
    if (!contractUploadFile) return;
    const alreadySold = ['Sold', 'Sold Paid in Full'].includes(quote?.status);
    if (!alreadySold && !canMarkSoldWithImages(attachments, quote)) {
      toast({ title: 'Cannot mark as Sold', description: SOLD_REQUIRES_IMAGE_MESSAGE, variant: 'destructive' });
      return;
    }
    setUploadingContract(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file: contractUploadFile });
    const today = new Date().toISOString().slice(0, 10);
    const uploaderName = user?.full_name || user?.email || 'Unknown';
    
    // Evaluate documentation completeness on this Sold path too (Quote Builder
    // already does it in its save) so documentation_status / documentation_notes
    // are always set and the "Notify on Documentation Flagged" workflow fires.
    // Add-on/child quotes (AFS, regular add-ons, credit-back add-ons) are
    // exempt — they skip the check so documentation_status is never written.
    const isChildQuote = !!quote.parent_quote_id;
    const doc = isChildQuote ? null : evaluateDocumentationStatus({ status: 'Sold', attachments, materials, prevNotes: quote.documentation_notes });
    await base44.entities.Quote.update(id, {
      signed_contract_url: file_url,
      signed_contract_uploaded_by: uploaderName,
      signed_contract_uploaded_date: today,
      customer_signature: file_url,
      customer_signature_date: today,
      rep_signature: file_url,
      rep_signature_date: today,
      status: 'Sold',
      // New UI: a sale made by upload is flagged for an admin or sales manager to review
      sold_review_status: 'needs_review',
      sold_review_reason: 'Contract uploaded (signed on paper)',
      sold_review_requested_by: user?.email || '',
      sold_review_requested_at: new Date().toISOString(),
      sold_review_decided_by: '',
      sold_review_decided_at: '',
      sold_review_note: '',
      ...(doc ? { documentation_status: doc.documentation_status, documentation_notes: doc.documentation_notes } : {}),
    });
    
    // Create upload log entry
    await base44.entities.SignedContractUploadLog.create({
      quote_id: id,
      quote_number: quote.quote_number,
      uploaded_by_email: user?.email || 'Unknown',
      uploaded_by_name: uploaderName,
      uploaded_date: new Date().toISOString(),
      file_url,
      file_name: contractUploadFile.name,
      file_type: contractUploadFile.type,
      notes: 'Manual signed contract upload',
    });
    
    queryClient.invalidateQueries({ queryKey: ['quote', id] });
    setUploadingContract(false);
    setShowUploadContractDialog(false);
    setContractUploadFile(null);
    // Tell every admin and the region's sales managers. A failed notice must not undo the upload.
    let told = null;
    try { told = (await base44.functions.invoke('notifySoldByUpload', { quote_id: id }))?.data?.notified ?? null; }
    catch (noticeErr) { console.warn('notifySoldByUpload failed:', noticeErr?.message || noticeErr); }
    toast({
      title: 'Contract uploaded: quote marked as Sold and sent for review',
      description: told === null ? 'The review notice could not be sent. Tell a sales manager or admin.' : `${told} manager${told === 1 ? '' : 's'} or admin${told === 1 ? '' : 's'} notified.`,
    });
  };

  const handleDownloadPDF = () => {
    const html = buildScopeHTML(undefined, { plainCurrency: true }, frenchMode ? frenchData : {});
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scope-of-work-${quote.quote_number}.html`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: 'Download started' });
  };

  const handleSendPDFEmail = async (recipients, verbiage, selectedAttachments = [], cc = [], sms = {}, options = {}) => {
    setSendingPDFLink(true);
    setShowQuoteLinkDialog(false);

    const hideMaterialPricing = options.hideMaterialPricing === true;
    const { url: publicQuotesUrl, token: versionToken } = await createSentVersionLink(quote.id, { channel: 'email', recipients, hideMaterialPricing });
    const formattedVerbiage = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;margin-bottom:24px;">${verbiage.replace(/\n/g, '<br/>')}</div>`;
    const attachmentLinksHtml = selectedAttachments.length > 0
      ? `<br/><br/><strong>Attachments:</strong><ul style="margin:8px 0 0 0;padding-left:20px;">${selectedAttachments.map(a => `<li><a href="${a.file_url}">${a.file_name}</a></li>`).join('')}</ul>`
      : '';
    const viewButtonHtml = `
      <div style="text-align:center;margin:24px 0;">
        <a href="${publicQuotesUrl}" style="display:inline-block;padding:14px 32px;background:#F26522;color:white;text-decoration:none;border-radius:8px;font-weight:700;font-size:16px;">
          View Your Quote
        </a>
      </div>
    `;
    const emailBody = `${formattedVerbiage}${viewButtonHtml}${attachmentLinksHtml}`;

    try {
      const sendRes = await base44.functions.invoke('sendQuoteEmail', {
        recipients,
        subject: `Your Quote from Tri Coast Renovations — ${quote.quote_number}`,
        body: emailBody,
        quote_id: quote.id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
        cc,
        send_sms: sms.sendSms,
        sms_phones: sms.smsPhones,
        sms_link: publicQuotesUrl,
        version_token: versionToken,
        hide_material_pricing: hideMaterialPricing,
      });
      const sendData = sendRes?.data || {};
      surfaceSmsResults(sendData.sms_results);
      if (!['Sold', 'Sold Paid in Full', 'Cancelled'].includes(quote.status)) {
        await base44.entities.Quote.update(id, { status: 'Sent' });
      }
      if (sendData.scheduled_email_id) {
        undo.attach(sendData);
        toast({
          title: `Quote queued for ${recipients.join(', ')}`,
          description: `Sending in ${sendData.delay_seconds || 45} seconds — use Undo if anything needs fixing.`,
        });
      } else {
        toast({ title: `Quote sent to ${recipients.join(', ')}` });
      }
    } catch (error) {
      toast({ title: error.message?.includes('connection') ? 'Outlook not connected — go to Profile to connect your email' : 'Failed to send: ' + error.message, variant: 'destructive' });
    } finally {
      setSendingPDFLink(false);
    }
  };

  // Open a draft in the shared Outlook mailbox (same path as POs) so the rep can
  // review/tweak the message before the customer receives the View Your Quote email.
  const handleOpenInOutlookQuote = async (recipients, verbiage, selectedAttachments = [], cc = [], options = {}) => {
    setOpeningQuoteInOutlook(true);
    setShowQuoteLinkDialog(false);
    try {
      const { url: publicQuotesUrl } = await createSentVersionLink(quote.id, { channel: 'outlook_draft', recipients, hideMaterialPricing: options.hideMaterialPricing === true });
      const formattedVerbiage = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;margin-bottom:24px;">${verbiage.replace(/\n/g, '<br/>')}</div>`;
      const attachmentLinksHtml = selectedAttachments.length > 0
        ? `<br/><br/><strong>Attachments:</strong><ul style="margin:8px 0 0 0;padding-left:20px;">${selectedAttachments.map(a => `<li><a href="${a.file_url}">${a.file_name}</a></li>`).join('')}</ul>`
        : '';
      // Bulletproof table-based button — Outlook compose strips inline <a> styles,
      // so wrap the orange button in a <td> with bgcolor and mso fallback padding.
      const viewButtonHtml = `
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px auto;">
          <tr>
            <td align="center" bgcolor="#F26522" style="padding:14px 32px;background-color:#F26522;border-radius:8px;">
              <a href="${publicQuotesUrl}" style="color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;font-family:Arial,sans-serif;display:inline-block;">View Your Quote</a>
            </td>
          </tr>
        </table>
      `;
      const emailBody = `${formattedVerbiage}${viewButtonHtml}${attachmentLinksHtml}`;

      const res = await base44.functions.invoke('createOutlookDraftWithPO', {
        to: recipients,
        cc,
        subject: `Your Quote from Tri Coast Renovations — ${quote.quote_number}`,
        body: emailBody,
        quote_id: quote.id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
      });
      toast({ title: 'Draft created in Outlook', description: 'Review and click Send in Outlook to deliver it.' });
      if (res?.data?.web_link) window.open(res.data.web_link, '_blank', 'noopener');
    } catch (error) {
      const msg = error?.message?.includes('connector') || error?.message?.includes('Outlook')
        ? 'Outlook not connected — ask an admin to connect the shared mailbox in Profile.'
        : (error?.message || 'Failed to create Outlook draft');
      toast({ title: msg, variant: 'destructive' });
      setShowQuoteLinkDialog(true);
    } finally {
      setOpeningQuoteInOutlook(false);
    }
  };

  // Mirror of handleOpenInOutlookQuote for the contract link — drops the Sign Your
  // Contract button into a shared-mailbox Outlook draft for the rep to review.
  const handleOpenInOutlookContract = async (recipients, verbiage, _selectedAttachments = [], cc = []) => {
    if (!canSendContractWithImages(attachments, quote)) {
      toast({ title: CONTRACT_REQUIRES_IMAGE_MESSAGE, variant: 'destructive' });
      return;
    }
    setOpeningContractInOutlook(true);
    setShowContractLinkDialog(false);
    try {
      const signingUrl = await getSignLink(id);
      // Bulletproof table-based button — Outlook compose strips inline <a> styles,
      // so wrap the orange button in a <td> with bgcolor so it survives Outlook's renderer.
      const signingButtonHtml = `
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px auto;">
          <tr>
            <td align="center" bgcolor="#F26522" style="padding:14px 32px;background-color:#F26522;border-radius:8px;">
              <a href="${signingUrl}" style="color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;font-family:Arial,sans-serif;display:inline-block;">&#9999;&#65039; Sign Your Contract</a>
            </td>
          </tr>
        </table>
      `;
      const safeMessage = (verbiage || '').replace(/\n/g, '<br/>');
      const formattedCustomMessage = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;margin-bottom:24px;">${safeMessage}</div>`;
      const emailBody = `${formattedCustomMessage}${signingButtonHtml}`;

      const res = await base44.functions.invoke('createOutlookDraftWithPO', {
        to: recipients,
        cc,
        subject: `Please Sign Your Contract – ${quote.renovation_type} – ${quote.quote_number}`,
        body: emailBody,
        quote_id: quote.id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
      });
      toast({ title: 'Draft created in Outlook', description: 'Review and click Send in Outlook to deliver it.' });
      if (res?.data?.web_link) window.open(res.data.web_link, '_blank', 'noopener');
    } catch (error) {
      const msg = error?.message?.includes('connector') || error?.message?.includes('Outlook')
        ? 'Outlook not connected — ask an admin to connect the shared mailbox in Profile.'
        : (error?.message || 'Failed to create Outlook draft');
      toast({ title: msg, variant: 'destructive' });
      setShowContractLinkDialog(true);
    } finally {
      setOpeningContractInOutlook(false);
    }
  };

  // Both customer links are issued by the server and carry their own token — a
  // quote id on its own no longer opens anything.
  const resolveCustomerLink = async (kind) => {
    const url = await getCustomerLink(kind, id).catch(() => '');
    if (!url) {
      toast({
        title: kind === 'contract' ? 'Signing link unavailable' : 'No customer link yet',
        description: kind === 'contract'
          ? 'Could not create the signing link. Please try again.'
          : 'Send the quote first — its customer link is created when it is sent.',
        variant: 'destructive',
      });
      return '';
    }
    return url;
  };

  const copyLink = async (kind) => {
    const url = await resolveCustomerLink(kind);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: `${kind === 'contract' ? 'Contract' : 'Quote'} link copied`, description: url });
    } catch {
      toast({ title: 'Copy failed', description: url, variant: 'destructive' });
    }
  };

  const emailLink = async (kind) => {
    const url = await resolveCustomerLink(kind);
    if (!url) return;
    const subject = kind === 'contract'
      ? `Your Contract — Quote ${quote.quote_number}`
      : `Your Quote ${quote.quote_number}`;
    const body = `Hi ${quote.customer_name || ''},\n\nPlease review your ${kind === 'contract' ? 'contract' : 'quote'} here:\n${url}\n\nBest,\n${quote.sales_rep_name || ''}`;
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  // The quote has gone to the customer at least once
  const quoteWasSent = ['Sent', 'Sold', 'Sold Paid in Full'].includes(quote?.status) || !!quote?.last_sent_at;
  // Block sending while a quote is awaiting approval (and for reps who require approval
  // before any send). Approvers (admins / sales managers) can always send. The rule lives in
  // quoteSendRules so the quote editor's Send menu applies exactly the same one.
  const sendRule = quoteSendBlock({ quote, user, repProfile: salesRepUserData[0], services });
  const hasPendingCustomItems = sendRule.customItemsPending;
  const approvalStatus = quote?.approval_status || 'not_required';
  const sendBlocked = sendRule.approvalBlocked;
  const sendBlockedTitle = sendBlocked ? 'Quote must be approved by an admin before sending' : undefined;

  // Use fresh calculated totals for the on-screen display too
  const freshTotals = getFreshTotals();
  const taxLabel = getTaxLabel(quote.region);

  return (
    <div className={customerView ? 'quote-customer-view' : undefined}>
      <div className="quote-keep">
      <UndoSendBar
        phase={undo.phase}
        secondsLeft={undo.secondsLeft}
        recipient={undo.pending?.to_emails || ''}
        busy={undo.busy}
        onUndo={handleUndoQuoteSend}
        onDismiss={undo.dismiss}
      />
      </div>
      {/* New UI: one tidy bar. Language switch and documents on the left, the two sending actions on the
          right, with the one that fits the quote's stage highlighted. */}
      <div className="quote-keep mx-auto mb-5 flex max-w-6xl flex-nowrap items-center justify-between gap-6 overflow-x-auto rounded-xl border bg-card px-4 py-3 [&_button]:shrink-0 [&_button]:whitespace-nowrap" data-testid="quote-toolbar">
        <div className="flex flex-nowrap items-center gap-3">
          <div className="inline-flex items-center rounded-md border p-0.5 text-xs font-medium" title="Show the quote, scope and contract in English or French" data-testid="language-switch">
            <button type="button" aria-pressed={!frenchMode} disabled={translatingFr} onClick={() => { if (frenchMode) handleToggleFrench(); }} className={`rounded px-2.5 py-1 ${!frenchMode ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}>English</button>
            <button type="button" aria-pressed={frenchMode} disabled={translatingFr} onClick={() => { if (!frenchMode) handleToggleFrench(); }} className={`inline-flex items-center gap-1 rounded px-2.5 py-1 ${frenchMode ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}>
              {translatingFr && <Loader2 className="h-3 w-3 animate-spin" />} Français
            </button>
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="gap-2" data-testid="documents-menu"><Printer className="w-4 h-4" /> Documents <ChevronDown className="w-3.5 h-3.5" /></Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[24rem] p-0" data-testid="documents-list">
              {/* New UI: two documents, each one click. Both open ready to print or save as a PDF. */}
              <div className="p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Print or save as PDF</p>
                <div className="space-y-2">
                  <Button variant="outline" onClick={() => {
               const html = buildScopeHTML(undefined, { plainCurrency: true }, frenchMode ? frenchData : {});
               const w = window.open('', '_blank');
               w.document.write(html);
               w.document.close();
               setTimeout(() => w.print(), 400);
             }} className="h-auto w-full items-start justify-start gap-3 whitespace-normal px-3 py-2.5" data-testid="doc-quote">
                    <Printer className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="text-left"><span className="block font-semibold">Quote</span><span className="block text-xs font-normal text-muted-foreground">The same document the customer is emailed</span></span>
                  </Button>
                  <ContractPDF className="h-auto w-full items-start justify-start gap-3 whitespace-normal px-3 py-2.5" quote={frenchMode ? frenchData.quote : quoteWithPhone} services={frenchMode ? frenchData.services : services} materials={frenchMode ? frenchData.materials : materials} report={report} sourceQuotes={(frenchMode ? frenchData.sourceQuotes : sourceQuotes).filter(Boolean)} onPreview={(html) => handleOpenContractPreview(html)}>
                  <FileSignature className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="text-left"><span className="block font-semibold">Contract</span><span className="block text-xs font-normal text-muted-foreground">The agreement the customer signs, for this region</span></span>
                </ContractPDF>
                </div>
                <details className="group mt-2">
                  <summary className="cursor-pointer list-none text-xs text-muted-foreground hover:text-foreground">
                    <span className="group-open:hidden">Other layouts ▸</span><span className="hidden group-open:inline">Other layouts ▾</span>
                  </summary>
                  <div className="mt-2 rounded-md border p-2">
                    <p className="mb-2 text-xs text-muted-foreground">An older scope-of-work layout. Choose whether the quote's notes print at the top or the bottom.</p>
                    <ScopeOfWorkPDF quote={frenchMode ? frenchData.quote : quote} services={frenchMode ? frenchData.services : services} materials={frenchMode ? frenchData.materials : materials} sourceQuotes={frenchMode ? frenchData.sourceQuotes : sourceQuotes} />
                  </div>
                </details>
              </div>
              <div className="border-t bg-muted/30 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Customer signed on paper?</p>
                <p className="mb-2 mt-1 text-xs text-muted-foreground">Upload the signed contract. The quote is marked sold and a manager is asked to review it.</p>
                <Button variant="outline" onClick={() => setShowUploadContractDialog(true)} className="w-full justify-start gap-2">
              <Upload className="w-4 h-4" /> Upload the signed contract
            </Button>
              </div>
            </PopoverContent>
          </Popover>
          {!customerView && (
            <>
            {!isAfsAddon && (
              <Button variant="outline" onClick={() => go(`/quote/${id}`)} className="gap-2">
                <Edit className="w-4 h-4" /> {ti('preview.editQuote')}
              </Button>
            )}
            {isAfsAddon && quote?.parent_quote_id && (
              <Button
                onClick={() => go(`/quote/${quote.parent_quote_id}?afs=1&addonId=${id}`)}
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
                title={ti('preview.editAfsAddonTitle')}
              >
                <GitBranch className="w-4 h-4" /> {ti('preview.editAfsAddon')}
              </Button>
            )}

            {quote?.parent_quote_id && quote?.renovation_type !== 'AFS Add-on' && (
              <Button variant="outline" onClick={() => go(`/quote/${quote.parent_quote_id}`)} className="gap-2" title={ti('preview.backToParentQuoteTitle')}>
                <ArrowLeft className="w-4 h-4" /> {ti('preview.backToParentQuote')}
              </Button>
            )}

            {(quote?.status === 'Sold' || quote?.status === 'Sold Paid in Full') && (
              <Button onClick={() => setShowAfsPanel(true)} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600">
                <GitBranch className="w-4 h-4" /> {ti('preview.materialAfs')}
              </Button>
            )}

            </>
          )}
        </div>
        <div className="flex flex-nowrap items-center gap-3">
          <Button variant={quoteWasSent ? 'outline' : 'default'} data-testid="send-quote" onClick={() => setShowQuoteLinkDialog(true)} disabled={hasPendingCustomItems || sendBlocked} className="gap-2" title={hasPendingCustomItems ? 'Custom line items pending approval' : sendBlockedTitle}>
              <Send className="w-4 h-4" /> {quoteWasSent ? 'Send quote again' : 'Send quote to customer'}
            </Button>
          <Button variant={quoteWasSent ? 'default' : 'outline'} data-testid="send-contract" onClick={() => { if (!canSendContractWithImages(attachments, quote)) { toast({ title: CONTRACT_REQUIRES_IMAGE_MESSAGE, variant: 'destructive' }); return; } if (!quote?.rep_signature) { setShowRepSignFirstDialog(true); } else { setShowContractLinkDialog(true); } }} disabled={sendingContractLink || hasPendingCustomItems || sendBlocked} className={`gap-2 ${!canSendContractWithImages(attachments, quote) ? 'opacity-60' : ''}`} title={hasPendingCustomItems ? 'Custom line items pending approval' : !canSendContractWithImages(attachments, quote) ? CONTRACT_REQUIRES_IMAGE_MESSAGE : sendBlockedTitle}>
              {sendingContractLink ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSignature className="w-4 h-4" />}
              {sendingContractLink ? ti('preview.sending') : 'Send contract to sign'}
            </Button>
        </div>
      </div>
      <SoldReviewBanner quote={quote} user={user} className="mx-auto mb-4 max-w-4xl" onChanged={() => queryClient.invalidateQueries({ queryKey: ['quote', id] })} />
      {approveMode && quote?.approval_status === 'pending_approval' && (
        <div className="mb-4 flex items-center justify-between gap-4 rounded-lg border-2 border-emerald-300 bg-emerald-50 px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-emerald-800">{ti('preview.quotePendingApproval')}</p>
            <p className="text-xs text-emerald-700 mt-0.5">{ti('preview.reviewApproveReject')}</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button variant="outline" size="sm" className="gap-1.5 text-red-600 border-red-300 hover:bg-red-50" onClick={() => setShowRejectDialog(true)}>
              <X className="w-3.5 h-3.5" /> {ti('preview.reject')}
            </Button>
            <Button size="sm" className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white" onClick={handleApproveQuote} disabled={approvingQuote}>
              {approvingQuote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} {ti('preview.approveQuote')}
            </Button>
          </div>
        </div>
      )}

      {hasPendingCustomItems && (
        <div className="mb-4 flex items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-800 text-sm font-medium">
          <span className="text-amber-500 text-lg">⚠️</span>
          {ti('preview.customItemsPending')}
        </div>
      )}
      {!canSendContractWithImages(attachments, quote) && (
        <div className="mb-4 flex items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-800 text-sm font-medium">
          <span className="text-amber-500 text-lg">📷</span>
          {CONTRACT_REQUIRES_IMAGE_MESSAGE}
        </div>
      )}
      {sendBlocked && (
        <div className="mb-4 flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-blue-800 text-sm font-medium">
          <span className="text-lg">🔒</span>
          {approvalStatus === 'pending_approval'
            ? ti('preview.approvalPendingMsg')
            : approvalStatus === 'rejected'
            ? ti('preview.quoteRejectedBy', { name: quote.approved_by || 'admin' })
            : ti('preview.repRequiresApproval')}
        </div>
      )}

      <div className="max-w-4xl mx-auto mb-4 print-hide">
        <ContractAccessCodePanel quoteId={quote.id} customerPhone={quote.customer_phone} />
      </div>

      {(quote.status === 'Sold' || quote.status === 'Sold Paid in Full') && (
        <div className="max-w-4xl mx-auto mb-4">
          <PaymentVerificationBanner report={report} parentReport={parentReport} />
        </div>
      )}

      {isAfsAddon ? (
        <AfsContractPreview
          quote={frenchMode ? frenchData.quote : quoteWithPhone}
          services={frenchMode ? frenchData.services : services}
          materials={frenchMode ? frenchData.materials : materials}
          sourceQuotes={(frenchMode ? frenchData.sourceQuotes : sourceQuotes).filter(Boolean)}
        />
      ) : (
      <div ref={printRef} className="quote-sheet bg-white text-[#111] rounded-xl shadow-lg p-8 max-w-4xl mx-auto">
        {/* Header */}
        <div className="header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', borderBottom: '3px solid #F26522', paddingBottom: '16px' }}>
          <div className="logo-area" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <img src={isTileInstall(quote) ? CERA_STONE_LOGO_URL : "https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png"} alt={isTileInstall(quote) ? "Cera Stone Ltd." : "TriCoast Renovations Logo"} style={{ maxWidth: '160px', height: 'auto' }}/>
              <div style={{ color: '#D32F2F', fontSize: '10px', fontWeight: 700, marginTop: '4px', letterSpacing: '0.3px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <img src="https://flagcdn.com/w80/ca.png" alt="Canada Flag" style={{ width: '16px', height: '11px', display: 'block' }} />
                {ti('preview.proudCanadian')}
                 <img src="https://flagcdn.com/w80/ca.png" alt="Canada Flag" style={{ width: '16px', height: '11px', display: 'block' }} />
              </div>
            </div>
            <div style={{ borderLeft: '1px solid #e5e7eb', paddingLeft: '12px' }}>
              <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png" alt="Home Depot Home Services" style={{ height: '48px', objectFit: 'contain' }} />
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <h2 style={{ fontSize: '16px', fontWeight: '700', color: '#1B2A4A' }}>{t('QUOTATION')}</h2>
            <p style={{ fontSize: '12px', color: '#666' }}>{quote.quote_number}</p>
            <p style={{ fontSize: '11px', color: '#888' }}>
              {dateText(quote.quote_date)}
            </p>

          </div>
        </div>

        {/* Merged From Banner */}
        {sourceQuotes.filter(Boolean).length > 0 && (
          <div style={{ background: '#f8f9fa', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '10px 16px', marginBottom: '20px', display: 'none' }}>
            <div className="mb-2">
              <span style={{ fontSize: '10px', fontWeight: '700', color: '#888', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{ti('preview.mergedFrom')}</span>
              {(() => {
                const valid = sourceQuotes.filter(Boolean);
                const typeCounts = valid.reduce((acc, sq) => { acc[sq.renovation_type] = (acc[sq.renovation_type] || 0) + 1; return acc; }, {});
                const typeIndexes = {};
                const combinedTotal = valid.reduce((sum, sq) => sum + (sq.total || 0), 0);
                return (
                  <>
                    <div className="mt-2 space-y-1.5">
                      {valid.map((sq) => {
                        const isDuplicate = typeCounts[sq.renovation_type] > 1;
                        typeIndexes[sq.renovation_type] = (typeIndexes[sq.renovation_type] || 0) + 1;
                        const autoLabel = sq.renovation_type
                          ? isDuplicate ? `${sq.renovation_type} #${typeIndexes[sq.renovation_type]}` : sq.renovation_type
                          : '';
                        const displayLabel = getMergedLabel(sq.id, autoLabel);
                        return (
                          <div key={sq.id} className="flex items-center justify-between" style={{ fontSize: '12px' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ color: '#F26522', fontFamily: 'monospace', fontWeight: '600' }}>{sq.quote_number}</span>
                              {displayLabel && <span style={{ color: '#9ca3af' }}>·</span>}
                              {displayLabel && <span style={{ color: '#374151' }}>{displayLabel}</span>}
                            </span>
                            <span style={{ fontWeight: '700', color: '#1B2A4A' }}>{formatCurrency(sq.total || 0)}</span>
                          </div>
                        );
                      })}
                    </div>
                    {valid.length > 1 && (
                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-300" style={{ fontSize: '13px', fontWeight: '800', color: '#1B2A4A' }}>
                        <span>{t('Combined Total')}</span>
                        <span style={{ color: '#F26522' }}>{formatCurrency(combinedTotal)}</span>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
            <div className="flex flex-wrap gap-3 mt-2 pt-2 border-t border-gray-200">
              <span className="text-xs text-muted-foreground font-medium self-center">{ti('preview.editSectionLabels')}</span>
              {(() => {
                const valid = sourceQuotes.filter(Boolean);
                const typeCounts = valid.reduce((acc, sq) => { acc[sq.renovation_type] = (acc[sq.renovation_type] || 0) + 1; return acc; }, {});
                const typeIndexes = {};
                return valid.map((sq) => {
                  const isDuplicate = typeCounts[sq.renovation_type] > 1;
                  typeIndexes[sq.renovation_type] = (typeIndexes[sq.renovation_type] || 0) + 1;
                  const autoLabel = sq.renovation_type
                    ? isDuplicate ? `${sq.renovation_type} #${typeIndexes[sq.renovation_type]}` : sq.renovation_type
                    : '';
                  const currentLabel = getMergedLabel(sq.id, autoLabel);
                  return (
                    <div key={sq.id} className="flex items-center gap-1.5">
                      <span className="text-xs text-muted-foreground font-mono">{sq.quote_number}:</span>
                      <Input
                        value={currentLabel}
                        onChange={e => setMergedLabels(prev => ({ ...prev, [sq.id]: e.target.value }))}
                        className="h-7 text-xs w-44 px-2"
                        placeholder={autoLabel || 'Label…'}
                      />
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        )}

        {/* Customer & Consultant Info */}
        <Collapsible open={openSections.customer} onOpenChange={(val) => setOpenSections(p => ({ ...p, customer: val }))}>
          <CollapsibleTrigger asChild>
            <button className="w-full flex items-center justify-between py-3 px-4 bg-muted/50 rounded-lg hover:bg-muted transition-colors mb-4">
              <span style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A' }}>{t('Customer & Consultant Info')}</span>
              <ChevronDown className="w-4 h-4 transition-transform" style={{ transform: openSections.customer ? 'rotate(0deg)' : 'rotate(-90deg)' }} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '24px' }}>
              <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '16px' }}>
                <h3 style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#888', marginBottom: '8px', fontWeight: '600' }}>{t('Customer')}</h3>
                <p style={{ fontWeight: '600', fontSize: '13px', marginBottom: '4px' }}>{quote.customer_name}</p>
                {quote.customer_email && <p style={{ fontSize: '11px', color: '#555' }}>{quote.customer_email}</p>}
                {quote.customer_phone && <p style={{ fontSize: '11px', color: '#555' }}>{quote.customer_phone}</p>}
                {quote.customer_address && <p style={{ fontSize: '11px', color: '#555', marginTop: '4px' }}>{quote.customer_address}</p>}
              </div>
              <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '16px' }}>
                <h3 style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#888', marginBottom: '8px', fontWeight: '600' }}>{t('Consultant')}</h3>
                <p style={{ fontWeight: '600', fontSize: '13px', marginBottom: '4px' }}>{formatPersonName(quote.sales_rep_name)}</p>
                {quote.sales_rep_email && <p style={{ fontSize: '11px', color: '#555' }}>{quote.sales_rep_email}</p>}
                {quote.sales_rep_phone && <p style={{ fontSize: '11px', color: '#555' }}>{quote.sales_rep_phone}</p>}
                <p style={{ fontSize: '11px', color: '#555', marginTop: '4px' }}>
                  {t('Store:')} {quote.store_name} ({quote.store_number})
                </p>
                <p style={{ fontSize: '11px', color: '#555' }}>{t('District:')} {quote.district}</p>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>

        {/* Scope */}
        <Collapsible open={openSections.scope} onOpenChange={(val) => setOpenSections(p => ({ ...p, scope: val }))}>
          <CollapsibleTrigger asChild>
            <button className="w-full flex items-center justify-between py-3 px-4 bg-muted/50 rounded-lg hover:bg-muted transition-colors mb-4">
              <span style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A' }}>{t('Scope of Work')}: {t(mergedRenoLabel)}</span>
              <ChevronDown className="w-4 h-4 transition-transform" style={{ transform: openSections.scope ? 'rotate(0deg)' : 'rotate(-90deg)' }} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            {validServices.length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                {(quote.merged_from_quote_ids || []).length > 0 ? (
                  // Merged quote: group services by their source quote
                  (() => {
                    const groups = buildMergedGroups(validServices, sourceQuotes, quote);
                    return groups.map(({ key, label, items: renoServices }) => {
                      const renoGrouped = {};
                      renoServices.forEach(s => {
                        const k = s.service_type || s.category;
                        if (!renoGrouped[k]) renoGrouped[k] = [];
                        renoGrouped[k].push(s);
                      });
                      return (
                        <div key={key} style={{ marginBottom: '20px' }}>
                          <div style={{ background: '#F26522', color: 'white', padding: '6px 14px', borderRadius: '6px', fontSize: '13px', fontWeight: '800', marginBottom: '10px' }}>
                            {t(label)}
                          </div>
                          {[...new Set([...CONSTRUCTION_ORDER, ...Object.keys(renoGrouped)])].filter(key => renoGrouped[key]).map(scope => (
                            <div key={scope} style={{ marginBottom: '12px' }}>
                              <div style={{ background: '#1B2A4A', color: 'white', padding: '6px 12px', borderRadius: '4px 4px 0 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                                {t(scope)}
                              </div>
                              <div style={{ border: '1px solid #e5e7eb', borderTop: 'none', borderRadius: '0 0 4px 4px', overflow: 'hidden' }}>
                                {renoGrouped[scope].map((s, i) => (
                                  <div key={i} style={{ padding: '8px 12px', borderBottom: i < renoGrouped[scope].length - 1 ? '1px solid #f0f0f0' : 'none', background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                                    {formatDescription(tItemFor(s, scope))}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    });
                  })()
                ) : (
                  // Single quote: group by trade, with one band per renovation
                  // section when the quote holds more than one
                  (() => {
                    const tradeBlocks = (items) => {
                      const byTrade = {};
                      items.forEach(s => {
                        const k = s.service_type || s.category;
                        if (!byTrade[k]) byTrade[k] = [];
                        byTrade[k].push(s);
                      });
                      return [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(byTrade)])].filter(key => byTrade[key]).map(scope => (
                        <div key={scope} style={{ marginBottom: '16px' }}>
                          <div style={{ background: '#1B2A4A', color: 'white', padding: '6px 12px', borderRadius: '4px 4px 0 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                            {t(scope)}
                          </div>
                          <div style={{ border: '1px solid #e5e7eb', borderTop: 'none', borderRadius: '0 0 4px 4px', overflow: 'hidden' }}>
                            {byTrade[scope].map((s, i) => (
                              <div key={i} style={{ padding: '8px 12px', borderBottom: i < byTrade[scope].length - 1 ? '1px solid #f0f0f0' : 'none', background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                                {formatDescription(tItemFor(s, scope))}
                              </div>
                            ))}
                          </div>
                        </div>
                      ));
                    };
                    const secGroups = sectionGroups(validServices);
                    if (!secGroups.length) return tradeBlocks(validServices);
                    return secGroups.map(g => (
                      <div key={g.key} style={{ marginBottom: '8px' }}>
                        <div style={{ background: '#F26522', color: 'white', padding: '6px 14px', borderRadius: '6px', fontSize: '13px', fontWeight: '800', marginBottom: '10px' }}>
                          {t(g.label)}
                        </div>
                        {tradeBlocks(g.items)}
                      </div>
                    ));
                  })()
                )}
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>

        {/* Allowances / Materials */}
        {validMaterials.length > 0 && (
          <Collapsible open={openSections.materials} onOpenChange={(val) => setOpenSections(p => ({ ...p, materials: val }))}>
            <CollapsibleTrigger asChild>
              <button className="w-full flex items-center justify-between py-3 px-4 bg-muted/50 rounded-lg hover:bg-muted transition-colors mb-4">
                <span style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A' }}>{t('Material Allowances')}</span>
                <ChevronDown className="w-4 h-4 transition-transform" style={{ transform: openSections.materials ? 'rotate(0deg)' : 'rotate(-90deg)' }} />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div style={{ marginBottom: '24px' }}>
                {(() => {
                  const isMergedQuote = (quote.merged_from_quote_ids || []).length > 0;
                  const validSources = sourceQuotes.filter(Boolean);
                  if (!isMergedQuote) {
                    // Single quote — flat table
                    return (
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead><tr>
                          <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>{t('Material')}</th>
                          <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>{t('Description')}</th>
                          <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>{t('Qty')}</th>
                          
                          <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>{t('Price / Allowance')}</th>
                          <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>{t('Total')}</th>
                        </tr></thead>
                        <tbody>
                          {(() => {
                            const materialRow = (m, i) => (
                              <tr key={i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                                <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee' }}>{t(m.material)}</td>
                                <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{t(m.description)}</td>
                                <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee' }}>{m.quantity || 1}</td>
                                <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee' }}>{(m.unit_price || 0) !== 0 ? formatCurrency(m.unit_price) : ((m.material_allowance || 0) > 0 ? formatCurrency(m.material_allowance) : '—')}</td>
                                <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee', fontWeight: '600' }}>{formatCurrency(((m.unit_price || 0) !== 0 ? m.unit_price : (m.material_allowance || 0)) * (m.quantity || 1))}</td>
                              </tr>
                            );
                            const secGroups = sectionGroups(validMaterials);
                            if (!secGroups.length) return validMaterials.map(materialRow);
                            return secGroups.flatMap(g => [
                              <tr key={`sec-${g.key}`}>
                                <td colSpan={4} style={{ background: '#e8eaed', borderLeft: '3px solid #F26522', padding: '6px 12px', fontSize: '11px', fontWeight: '800' }}>{t(g.label)}</td>
                              </tr>,
                              ...g.items.map(materialRow),
                            ]);
                          })()}
                        </tbody>
                      </table>
                    );
                  }
                  // Merged quote — group materials by their source quote
                  const matGroups = buildMergedGroups(validMaterials, validSources, quote);
                  return matGroups.map(({ key, label, items: chunkMats }) => {
                    if (chunkMats.length === 0) return null;
                    return (
                      <div key={key} style={{ marginBottom: '16px' }}>
                        <div style={{ background: '#F26522', color: 'white', padding: '5px 12px', borderRadius: '4px 4px 0 0', fontSize: '12px', fontWeight: '800' }}>{label}</div>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                          <thead><tr>
                            <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>{t('Material')}</th>
                            <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>{t('Description')}</th>
                            <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>{t('Qty')}</th>
                            
                            <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>{t('Price / Allowance')}</th>
                            <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>{t('Total')}</th>
                          </tr></thead>
                          <tbody>
                            {chunkMats.map((m, i) => (
                              <tr key={i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                                <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee' }}>{t(m.material)}</td>
                                <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{t(m.description)}</td>
                                
                                <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee' }}>{m.quantity || 1}</td>
                                <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee' }}>{(m.unit_price || 0) !== 0 ? formatCurrency(m.unit_price) : ((m.material_allowance || 0) > 0 ? formatCurrency(m.material_allowance) : '—')}</td>
                                <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee', fontWeight: '600' }}>{formatCurrency(((m.unit_price || 0) !== 0 ? m.unit_price : (m.material_allowance || 0)) * (m.quantity || 1))}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  });
                })()}
              </div>
            </CollapsibleContent>
          </Collapsible>
        )}

        {/* Totals Section */}
        <Collapsible open={openSections.totals} onOpenChange={(val) => setOpenSections(p => ({ ...p, totals: val }))}>
          <CollapsibleTrigger asChild>
            <button className="w-full flex items-center justify-between py-3 px-4 bg-muted/50 rounded-lg hover:bg-muted transition-colors mb-4">
              <span style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A' }}>{t('Quote Totals')}</span>
              <ChevronDown className="w-4 h-4 transition-transform" style={{ transform: openSections.totals ? 'rotate(0deg)' : 'rotate(-90deg)' }} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            {/* Management Fee Toggle — hidden from sales reps */}
            {!isSalesRep && (
              <div style={{ maxWidth: '360px', marginLeft: 'auto', marginBottom: '8px' }} className="flex items-center justify-between py-2 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={mgmtFeeEnabled ?? false}
                    onCheckedChange={toggleMgmtFee}
                    disabled={savingFee}
                  />
                  <Label className="text-sm cursor-pointer">{ti('preview.managementFee')}</Label>
                </div>
                {savingFee && <span className="text-xs text-muted-foreground">{ti('common.saving')}</span>}
              </div>
            )}

            {/* Totals — using fresh calculated values */}
            <div style={{ maxWidth: '360px', marginLeft: 'auto' }}>
              {!isSalesRep && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
                <span>{t('Services Subtotal')}</span>
                <span style={{ fontWeight: '600' }}>{formatCurrency(freshTotals.serviceTotal)}</span>
              </div>
              )}
              {!isSalesRep && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
                <span>{t('Materials Subtotal')}</span>
                <span style={{ fontWeight: '600' }}>{formatCurrency(freshTotals.materialTotal)}</span>
              </div>
              )}
              {freshTotals.managementFee > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
                  <span>{t('Management Fee (25%)')}</span>
                  <span style={{ fontWeight: '600' }}>{formatCurrency(freshTotals.managementFee)}</span>
                </div>
              )}

              {renovationTotals({ services: validServices, materials: validMaterials, quote: { ...quote, subtotal: freshTotals.subtotal } }).map(r => (
                <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
                  <span>{t(r.label)}</span>
                  <span style={{ fontWeight: '600' }}>{formatCurrency(r.total)}</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
                <span>{t('Subtotal (pre-tax)')}</span>
                <span style={{ fontWeight: '600' }}>{formatCurrency(freshTotals.subtotal)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f0f0f0', fontSize: '12px' }}>
                <span>{t(taxLabel)} ({quote.tax_rate || 13}%)</span>
                <span style={{ fontWeight: '600' }}>{formatCurrency(freshTotals.taxAmount)}</span>
              </div>
              <div style={{ background: '#F26522', color: 'white', padding: '12px 16px', borderRadius: '8px', marginTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: '700' }}>
                <span>{t('TOTAL')} ({t('incl.')} {t(taxLabel)})</span>
                <span>{formatCurrency(freshTotals.total)}</span>
              </div>
              {freshTotals.monthlyLoan > 0 && (
                <div style={{ marginTop: '10px', padding: '10px 14px', background: '#f0f7ff', border: '1px solid #b3d4f5', borderRadius: '6px', fontSize: '12px', color: '#1B2A4A' }}>
                  💳 {t('Home Depot Project Loan')}: <strong>${freshTotals.monthlyLoan.toFixed(2)} {t('per month for 60 months at 8.99% APR')}</strong> — <a href="https://www.financeit.ca/s/2XdDYg" target="_blank" rel="noopener noreferrer" style={{ color: '#F26522' }}>{t('Apply here')}</a>
                </div>
              )}
            </div>
          </CollapsibleContent>
        </Collapsible>

        {/* Optional Line Items — shown below totals */}
        {(() => {
          const optionalServices = services.filter(s => s.is_optional && s.line_item_name);
          const optionalMaterials = materials.filter(m => m.is_optional && m.material);
          const hasOptional = optionalServices.length > 0 || optionalMaterials.length > 0 || quote.optional_line_items;
          if (!hasOptional) return null;
          return (
            <div style={{ background: '#f0f8ff', border: '1px solid #b3d9ff', borderRadius: '8px', padding: '16px', marginTop: '8px' }}>
              <h3 style={{ fontSize: '13px', fontWeight: '700', marginBottom: '10px', color: '#1B2A4A' }}>{t('Optional Line Items')}</h3>
              {optionalServices.length > 0 && (
                <div style={{ marginBottom: (quote.optional_line_items || optionalMaterials.length > 0) ? '12px' : '0' }}>
                  {optionalServices.map((s, i) => {
                    const itemMonthly = s.unit_price > 0 ? s.unit_price * 0.00899 : 0;
                    return (
                      <div key={s.id || i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderBottom: i < optionalServices.length - 1 ? '1px solid #d9eeff' : 'none', fontSize: '11px' }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ color: '#555' }}>{t(s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name)}</div>
                          {itemMonthly > 0 && (
                            <div style={{ fontSize: '10px', color: '#666', marginTop: '2px' }}>~${itemMonthly.toFixed(2)}/mo</div>
                          )}
                        </div>
                        {s.unit_price > 0 && (
                          <div style={{ textAlign: 'right', marginLeft: '12px', whiteSpace: 'nowrap' }}>
                            <div style={{ fontWeight: '600', color: '#1B2A4A' }}>${(s.unit_price).toFixed(2)}</div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {optionalMaterials.length > 0 && (
                <div style={{ marginBottom: quote.optional_line_items ? '12px' : '0' }}>
                  {optionalMaterials.map((m, i) => {
                    const matTotal = (m.unit_price || 0) * (m.quantity || 1);
                    return (
                      <div key={m.id || i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderBottom: i < optionalMaterials.length - 1 ? '1px solid #d9eeff' : 'none', fontSize: '11px' }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ color: '#555' }}>{t(m.material)}{m.description ? ' – ' + t(m.description) : ''}</div>
                          <div style={{ fontSize: '10px', color: '#666', marginTop: '2px' }}>{t('Optional material — not included in total')}</div>
                        </div>
                        {matTotal > 0 && (
                          <div style={{ textAlign: 'right', marginLeft: '12px', whiteSpace: 'nowrap' }}>
                            <div style={{ fontWeight: '600', color: '#1B2A4A' }}>${matTotal.toFixed(2)}</div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {quote.optional_line_items && (
                <p style={{ fontSize: '11px', color: '#555', whiteSpace: 'pre-wrap' }}>{t(quote.optional_line_items)}</p>
              )}
              {(() => {
                const optTotal = optionalServices.reduce((sum, s) => sum + (s.unit_price || 0), 0)
                  + optionalMaterials.reduce((sum, m) => sum + (m.unit_price || 0) * (m.quantity || 1), 0);
                const optMonthly = optTotal > 0 ? optTotal * 0.00899 : 0;
                if (optMonthly <= 0) return null;
                return (
                  <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #b3d9ff' }}>
                    <p style={{ fontSize: '11px', color: '#1B2A4A', fontWeight: '600', marginBottom: '4px' }}>{t('Project Monthly Loan Estimate')}</p>
                    <p style={{ fontSize: '12px', color: '#1B2A4A', fontWeight: '700' }}>${optMonthly.toFixed(2)} {t('per month for 60 months at 8.99% APR')}</p>
                  </div>
                );
              })()}
            </div>
          );
        })()}

        {/* Merged Jobs Breakdown — shown at bottom */}
        {sourceQuotes.filter(Boolean).length > 0 && (() => {
          const valid = sourceQuotes.filter(Boolean);
          const typeCounts = valid.reduce((acc, sq) => { acc[sq.renovation_type] = (acc[sq.renovation_type] || 0) + 1; return acc; }, {});
          const typeIndexes = {};
          const combinedTotal = valid.reduce((sum, sq) => sum + (sq.total || 0), 0);
          return (
            <div style={{ background: '#f8f9fa', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '14px 16px', marginTop: '24px' }}>
              <p style={{ fontSize: '10px', fontWeight: '700', color: '#888', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '10px' }}>{t('Job Breakdown')}</p>
              <div className="space-y-2">
                {valid.map((sq) => {
                  const isDuplicate = typeCounts[sq.renovation_type] > 1;
                  typeIndexes[sq.renovation_type] = (typeIndexes[sq.renovation_type] || 0) + 1;
                  const autoLabel = sq.renovation_type
                    ? isDuplicate ? `${sq.renovation_type} #${typeIndexes[sq.renovation_type]}` : sq.renovation_type
                    : '';
                  const displayLabel = getMergedLabel(sq.id, autoLabel);
                  return (
                    <div key={sq.id} className="flex items-center justify-between" style={{ fontSize: '12px', paddingBottom: '6px', borderBottom: '1px solid #e5e7eb' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ color: '#F26522', fontFamily: 'monospace', fontWeight: '600' }}>{sq.quote_number}</span>
                        {displayLabel && <span style={{ color: '#9ca3af' }}>·</span>}
                        {displayLabel && <span style={{ color: '#374151' }}>{displayLabel}</span>}
                      </span>
                      <span style={{ fontWeight: '700', color: '#1B2A4A' }}>{formatCurrency(sq.total || 0)}</span>
                    </div>
                  );
                })}
              </div>
              {valid.length > 1 && (
                <div className="flex items-center justify-between mt-3" style={{ fontSize: '14px', fontWeight: '800', color: '#1B2A4A' }}>
                  <span>{t('Combined Total (incl. tax)')}</span>
                  <span style={{ color: '#F26522' }}>{formatCurrency(combinedTotal)}</span>
                </div>
              )}
            </div>
          );
        })()}

        {/* Notes */}
        {quote.notes && (
          <div style={{ background: '#fffbf0', border: '1px solid #ffd89b', borderRadius: '8px', padding: '16px', marginTop: '24px' }}>
            <h3 style={{ fontSize: '12px', fontWeight: '600', marginBottom: '6px', color: '#1B2A4A' }}>{t('Notes')}</h3>
            <p style={{ fontSize: '11px', color: '#555', whiteSpace: 'pre-wrap' }}>{t(quote.notes)}</p>
          </div>
        )}

        {/* After Sold Notes */}
        {quote.after_sold_notes && (
          <div style={{ background: '#fffbeb', border: '1px solid #f59e0b', borderRadius: '8px', padding: '16px', marginTop: '16px' }}>
            <h3 style={{ fontSize: '12px', fontWeight: '600', marginBottom: '6px', color: '#92400e' }}>{t('After Sold Notes')}</h3>
            <p style={{ fontSize: '11px', color: '#555', whiteSpace: 'pre-wrap' }}>{t(quote.after_sold_notes)}</p>
          </div>
        )}

        {/* Signatures */}
        {(quote.customer_signature || quote.rep_signature) && (
          <div style={{ marginTop: '32px', paddingTop: '20px', borderTop: '2px solid #eee' }}>
            <h3 style={{ fontSize: '13px', fontWeight: '700', color: '#1B2A4A', marginBottom: '16px' }}>{t('Contract Signatures')}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '14px' }}>
                <p style={{ fontSize: '10px', textTransform: 'uppercase', color: '#888', fontWeight: '600', marginBottom: '8px' }}>{t('Customer Signature')}</p>
                {quote.signed_contract_url ? (
                  <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '6px', padding: '10px' }}>
                    <p style={{ fontSize: '11px', color: '#15803d', fontWeight: '600', marginBottom: '4px' }}>✓ Manual signed contract uploaded</p>
                    {quote.signed_contract_uploaded_by && <p style={{ fontSize: '10px', color: '#555' }}>By: {quote.signed_contract_uploaded_by}</p>}
                    {quote.signed_contract_uploaded_date && <p style={{ fontSize: '10px', color: '#555' }}>Date: {quote.signed_contract_uploaded_date}</p>}
                    <a href={quote.signed_contract_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '10px', color: '#16a34a', textDecoration: 'underline', display: 'inline-block', marginTop: '4px' }}>View Document</a>
                  </div>
                ) : quote.customer_signature ? (
                  <>
                    <div style={{ border: '2px solid #16a34a', borderRadius: '6px', padding: '8px', background: '#f0fdf4', display: 'inline-block' }}>
                      <img src={quote.customer_signature} alt="Customer Signature" style={{ maxHeight: '70px', maxWidth: '100%', display: 'block', background: 'white' }} />
                    </div>
                    {quote.customer_printed_name && (
                      <p style={{ fontSize: '11px', color: '#333', marginTop: '6px', fontStyle: 'italic' }}>
                        <span style={{ color: '#888' }}>Printed name:</span> {quote.customer_printed_name}
                      </p>
                    )}
                    {quote.customer_signature_date && <p style={{ fontSize: '10px', color: '#555', marginTop: '2px' }}>Signed: {quote.customer_signature_date}</p>}
                  </>
                ) : (
                  <p style={{ fontSize: '11px', color: '#aaa', fontStyle: 'italic' }}>Not yet signed</p>
                )}
              </div>
              <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '14px' }}>
                <p style={{ fontSize: '10px', textTransform: 'uppercase', color: '#888', fontWeight: '600', marginBottom: '8px' }}>{t('Sales Rep Signature')}</p>
                {quote.rep_signature ? (
                  <>
                    <div style={{ border: '2px solid #1B2A4A', borderRadius: '6px', padding: '8px', background: '#eef1f7', display: 'inline-block' }}>
                      <img src={quote.rep_signature} alt="Rep Signature" style={{ maxHeight: '70px', maxWidth: '100%', display: 'block', background: 'white' }} />
                    </div>
                    {quote.rep_signature_date && <p style={{ fontSize: '10px', color: '#555', marginTop: '6px' }}>Signed: {quote.rep_signature_date}</p>}
                  </>
                ) : (
                  <p style={{ fontSize: '11px', color: '#aaa', fontStyle: 'italic' }}>Not yet signed</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div style={{ marginTop: '40px', paddingTop: '16px', borderTop: '2px solid #eee', textAlign: 'center' }}>
          <p style={{ fontSize: '10px', color: '#999' }}>
            {ti('preview.pricesValid')}
          </p>
          <p style={{ fontSize: '10px', color: '#ccc', marginTop: '4px' }}>
            {ti('preview.triCoastRenovations')} • {ti('preview.homeDepotNational')}
          </p>
        </div>
      </div>
      )}

      {/* Quote Views */}
      {quoteViews.length > 0 && (
        <div className="max-w-4xl mx-auto mt-6">
          <div className="bg-white rounded-xl border shadow-sm p-5">
            <h3 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
              <Eye className="w-4 h-4 text-primary" /> {ti('preview.quoteViews')} ({quoteViews.length})
              {quote?.customer_signature ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  <Check className="w-3 h-3" /> {ti('preview.customerSigned')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                  {ti('preview.notSignedYet')}
                </span>
              )}
            </h3>
            <div className="space-y-2">
              {quoteViews.map((view) => {
                const formatDuration = (secs) => {
                  if (!secs || secs < 1) return null;
                  if (secs < 60) return `${secs}s`;
                  const m = Math.floor(secs / 60);
                  const s = secs % 60;
                  return s > 0 ? `${m}m ${s}s` : `${m}m`;
                };
                const duration = formatDuration(view.duration_seconds);
                return (
                  <div key={view.id} className="flex items-center justify-between text-xs bg-muted/30 rounded-lg px-3 py-2 gap-2">
                    <span className="font-medium text-foreground inline-flex items-center gap-1.5">
                      {view.viewer_name || view.viewer_email}
                      {view.view_type === 'contract' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded-full">
                          <FileSignature className="w-3 h-3" /> {ti('preview.contract')}
                        </span>
                      )}
                    </span>
                    <span className="text-muted-foreground">{view.viewer_email}</span>
                    <span className="text-muted-foreground">{view.view_start ? format(new Date(view.view_start), 'MMM d, yyyy h:mm a') : view.created_date ? format(new Date(view.created_date), 'MMM d, yyyy h:mm a') : ''}</span>
                    {duration && (
                      <span className="font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full">{duration}</span>
                    )}
                    {!view.view_end && view.view_start && (
                      <span className="text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">{ti('preview.viewing')}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Scope Documents Panel — hidden from sales reps */}
      {!isSalesRep && <div className="max-w-4xl mx-auto">
        <ScopePanel
          quote={quote}
          services={services}
          buildGeneralLabourHtml={() => buildGeneralLabourScopeHtml(quote, services, materials, sourceQuotes.filter(Boolean))}
          onServicesSaved={() => queryClient.invalidateQueries({ queryKey: ['serviceLines', id] })}
          onQuoteUpdate={async (updates) => {
            await base44.entities.Quote.update(id, updates);
            if ('management_fee_enabled' in updates) {
              const newTotals = calculateQuoteTotals(services, materials, updates.management_fee_enabled, quote.materials_markup_pct, quote.tax_rate, quote.condo_charge_enabled, scopeLineItems, quote.contingency_enabled || false, quote.contingency_amount || 0, quote.permit_enabled || false, quote.permit_amount || 0, quote.renovation_type);
              await base44.entities.Quote.update(id, {
                management_fee: newTotals.managementFee,
                subtotal: newTotals.subtotal,
                tax_amount: newTotals.taxAmount,
                total: newTotals.total,
                monthly_loan_estimate: newTotals.monthlyLoan,
              });
            }
            queryClient.invalidateQueries({ queryKey: ['quote', id] });
          }}
        />
      </div>}

      <SendEmailDialog
        open={showQuoteDialog}
        onClose={() => setShowQuoteDialog(false)}
        onSend={sendQuote}
        sending={sending}
        title={ti('preview.sendQuoteTitle')}
        primaryEmail={quote.customer_email}
        type="quote"
        quoteData={quote}
        materials={frenchMode ? frenchData.materials : materials}
      />
      <RepSignatureDialog
        open={showRepSigDialog}
        onClose={() => setShowRepSigDialog(false)}
        onSave={handleSaveRepSignature}
        existingSignature={quote.rep_signature}
      />

      <SendEmailDialog
        open={showQuoteLinkDialog}
        onClose={() => setShowQuoteLinkDialog(false)}
        onSend={handleSendPDFEmail}
        sending={sendingPDFLink}
        title={ti('preview.sendQuoteLinkTitle')}
        primaryEmail={quote.customer_email}
        type="quote"
        quoteData={quote}
        materials={frenchMode ? frenchData.materials : materials}
        attachments={attachments}
        onOpenInOutlook={handleOpenInOutlookQuote}
        openingInOutlook={openingQuoteInOutlook}
      />
      <SendEmailDialog
        open={showContractLinkDialog}
        onClose={() => setShowContractLinkDialog(false)}
        onSend={sendContractLink}
        sending={sendingContractLink}
        title={ti('preview.sendContractLinkTitle')}
        primaryEmail={quote.customer_email}
        type="contract"
        quoteData={quote}
        onOpenInOutlook={handleOpenInOutlookContract}
        openingInOutlook={openingContractInOutlook}
        onPreviewContract={handlePreviewContractFromSend}
      />

      {/* Rep Must Sign First Dialog */}
      <Dialog open={showRepSignFirstDialog} onOpenChange={setShowRepSignFirstDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSignature className="w-5 h-5 text-primary" /> {ti('preview.signBeforeSending')}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            {ti('preview.signBeforeSendingMsg')}
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowRepSignFirstDialog(false)}>{ti('common.cancel')}</Button>
            <Button onClick={() => { setShowRepSignFirstDialog(false); setShowRepSigDialog(true); }}>
              <FileSignature className="w-4 h-4 mr-2" /> {ti('preview.signNow')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Quote Dialog */}
      <Dialog open={showRejectDialog} onOpenChange={setShowRejectDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{ti('preview.rejectQuote')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              {ti('preview.rejectingQuote', { number: quote?.quote_number, customer: quote?.customer_name })}
            </p>
            <div className="space-y-1.5">
              <Label>{ti('preview.reasonNotes')}</Label>
              <Textarea value={rejectNote} onChange={e => setRejectNote(e.target.value)} placeholder={ti('preview.rejectPlaceholder')} rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRejectDialog(false)}>{ti('common.cancel')}</Button>
            <Button variant="destructive" onClick={handleRejectQuote} disabled={rejectingQuote} className="gap-1">
              {rejectingQuote ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />} {ti('preview.confirmRejection')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Upload Signed Contract Dialog */}
      <Dialog open={showUploadContractDialog} onOpenChange={setShowUploadContractDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-emerald-600" /> {ti('preview.uploadContractTitle')}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              {ti('preview.uploadContractMsg')}
            </p>
            {quote.signed_contract_url && (
              <div className="flex items-center gap-2 p-3 bg-emerald-50 rounded-lg text-sm text-emerald-700 border border-emerald-200">
                <FileSignature className="w-4 h-4 shrink-0" />
                <span>{ti('preview.signedContractOnFile')}</span>
                <a href={quote.signed_contract_url} target="_blank" rel="noopener noreferrer" className="underline font-medium ml-auto whitespace-nowrap">{ti('preview.view')}</a>
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">{ti('preview.selectFile')}</label>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={e => setContractUploadFile(e.target.files?.[0] || null)}
                className="w-full text-sm border border-input rounded-md px-3 py-2 cursor-pointer"
              />
              {contractUploadFile && (
                <p className="text-xs text-muted-foreground">{ti('preview.selected', { name: contractUploadFile.name })}</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowUploadContractDialog(false); setContractUploadFile(null); }}>{ti('common.cancel')}</Button>
            <Button onClick={handleUploadSignedContract} disabled={!contractUploadFile || uploadingContract} className="gap-2 bg-emerald-600 hover:bg-emerald-700">
              {uploadingContract ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {uploadingContract ? ti('preview.uploading') : ti('preview.uploadMarkSold')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MaterialAfsSidePanel
        open={showAfsPanel}
        onClose={() => setShowAfsPanel(false)}
        quoteId={id}
        parentQuote={quote}
        sourceMaterialItems={materials}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['quote', id] });
          queryClient.invalidateQueries({ queryKey: ['materialLines', id] });
          queryClient.invalidateQueries({ queryKey: ['serviceLines', id] });
        }}
      />

    </div>
  );
}