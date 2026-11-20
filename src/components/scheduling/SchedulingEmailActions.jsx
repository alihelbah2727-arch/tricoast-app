import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Mail, Loader2, ChevronDown, CheckCircle2, Circle, StickyNote, X, Plus, Lock, Send, UserCheck, Eye, EyeOff, FileText, HardHat } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { format } from 'date-fns';
import useAfsPricedServices from '@/lib/useAfsPricedServices';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import SendScopeDialog from '@/components/quote/SendScopeDialog';
import SchedulingProgressStepper from '@/components/scheduling/tree/SchedulingProgressStepper';
import { getCriticalGates } from '@/lib/schedulingGates';

function getStartDate(quote) {
  const dates = quote.trade_start_dates || {};
  const allDates = Object.values(dates).filter(v => v).map(v => {
    if (typeof v === 'object' && v.date) return v.date;
    return v;
  }).sort();
  return allDates[0] || null;
}

function formatDate(dateStr) {
  if (!dateStr) return 'TBD';
  try {
    return format(new Date(dateStr + 'T12:00:00'), 'MMMM d, yyyy');
  } catch {
    return dateStr;
  }
}

function getWeekRange(dateStr) {
  // Returns [weekStart (Mon), weekEnd (Sun)] for the given date string
  const d = new Date(dateStr + 'T12:00:00');
  const day = d.getDay(); // 0=Sun
  const diffToMon = (day === 0 ? -6 : 1 - day);
  const mon = new Date(d);
  mon.setDate(d.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return [mon, sun];
}

function buildIsmEmailBody(weekQuotes, weekLabel) {
  const rows = weekQuotes.map(q => {
    const dates = q.trade_start_dates || {};
    const allDates = Object.values(dates).filter(v => v).map(v => (typeof v === 'object' && v.date ? v.date : v)).sort();
    const installDate = allDates[0] ? format(new Date(allDates[0] + 'T12:00:00'), 'MMM d, yyyy') : 'TBD';
    const leadId = q.booking_id || q.lead_id || '—';
    const district = q.district || '—';
    const installer = q.project_manager_name || '—';
    return `<tr>
      <td style="padding:8px 10px;border:1px solid #e2e8f0;">${district}</td>
      <td style="padding:8px 10px;border:1px solid #e2e8f0;font-family:monospace;">${leadId}</td>
      <td style="padding:8px 10px;border:1px solid #e2e8f0;font-weight:600;">${q.customer_name || '—'}</td>
      <td style="padding:8px 10px;border:1px solid #e2e8f0;color:#e05c20;font-weight:600;">${installDate}</td>
      <td style="padding:8px 10px;border:1px solid #e2e8f0;">${installer}</td>
    </tr>`;
  }).join('');

  return `<div style="font-family:Arial,sans-serif;max-width:700px;margin:0 auto;color:#222;line-height:1.6;">
<h2 style="color:#333;margin-bottom:4px;">Weekly Job Starts — ${weekLabel}</h2>
<p style="color:#666;font-size:14px;margin-top:0;">The following jobs are scheduled to start this week. Please review and ensure all ISM preparations are in place.</p>

<table style="width:100%;border-collapse:collapse;margin:20px 0;font-size:14px;">
  <thead>
    <tr style="background:#f8fafc;">
      <th style="padding:10px;border:1px solid #e2e8f0;text-align:left;color:#666;font-weight:600;">District</th>
      <th style="padding:10px;border:1px solid #e2e8f0;text-align:left;color:#666;font-weight:600;">Lead ID</th>
      <th style="padding:10px;border:1px solid #e2e8f0;text-align:left;color:#666;font-weight:600;">Customer Name</th>
      <th style="padding:10px;border:1px solid #e2e8f0;text-align:left;color:#666;font-weight:600;">Installation Date</th>
      <th style="padding:10px;border:1px solid #e2e8f0;text-align:left;color:#666;font-weight:600;">Installer Name</th>
    </tr>
  </thead>
  <tbody>
    ${rows}
  </tbody>
</table>

<p style="color:#666;font-size:13px;">Total jobs this week: <strong>${weekQuotes.length}</strong></p>
<br/>
<p style="color:#666;">Operations Scheduling Team<br/>Tri Coast Renovations</p>
</div>`;
}

const ISM_SETTING_KEY = 'ism_email_recipients';
const SCOPE_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

export default function SchedulingEmailActions({ quote, allQuotes = [], compact = false, onScheduleOpen, variant = 'dropdown', readOnly = false }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const sentTrades = quote.scope_sent_trades || [];
  const sentVersions = quote.scope_sent_versions || {};

  const { data: ismSettings = [] } = useQuery({
    queryKey: ['appSettings', ISM_SETTING_KEY],
    queryFn: () => base44.entities.AppSettings.filter({ key: ISM_SETTING_KEY }),
  });
  const ismRecipients = ismSettings.length > 0 ? (() => { try { return JSON.parse(ismSettings[0].value); } catch { return []; } })() : [];
  const [sending, setSending] = useState(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [confirmationEmailSent, setConfirmationEmailSent] = useState(false);
  const [tentativeEmailSent, setTentativeEmailSent] = useState(false);
  const [overrideMode, setOverrideMode] = useState(false);
  const canOverride = ['admin', 'scheduling', 'sales_manager'].includes(user?.role);
  const overrideActive = overrideMode && canOverride;

  // Send Scope dialog state
  const [sendScopeOpen, setSendScopeOpen] = useState(false);
  const [scopeTrade, setScopeTrade] = useState('Labour');
  const [scopeEmail, setScopeEmail] = useState('');
  const [scopeContractorName, setScopeContractorName] = useState('');
  const [scopeShowLineAmounts, setScopeShowLineAmounts] = useState(false);
  const [scopeVersion, setScopeVersion] = useState('All Options');
  const [sendingScopeOption, setSendingScopeOption] = useState(null);
  const [savingContractor, setSavingContractor] = useState(false);
  const [sendingGeneralLabour, setSendingGeneralLabour] = useState(false);
  const [scopeMessage, setScopeMessage] = useState('');

  const { data: rawScopeServices = [] } = useQuery({
    queryKey: ['service-line-items', quote.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote.id,
  });
  // On an AFS add-on, trade scope documents credit the ORIGINAL job's trade
  // price for each changed service rather than the AFS line's own price.
  const scopeServices = useAfsPricedServices(quote, rawScopeServices);
  const { data: scopeLineItems = [] } = useQuery({
    queryKey: ['scope-line-items', quote.id],
    queryFn: () => base44.entities.ScopeLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote.id,
  });
  const { data: contractors = [] } = useQuery({
    queryKey: ['subcontractors-scope'],
    queryFn: () => base44.entities.Subcontractor.filter({ is_active: true }, null, 200),
    staleTime: 60000,
  });
  const { data: scopeMaterials = [] } = useQuery({
    queryKey: ['material-line-items', quote.id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: quote.id }),
    enabled: sendScopeOpen && !!quote.id,
  });

  // Always-on lookups so the Confirmed Start Date action can be gated on
  // whether the material list has been marked complete/arrived on-site.
  const { data: gatingMaterialOrder = null } = useQuery({
    queryKey: ['scheduling-material-order', quote.id],
    queryFn: async () => {
      const orders = await base44.entities.MaterialOrder.filter({ quote_id: quote.id }, '-created_date', 5);
      return orders[0] || null;
    },
    enabled: !!quote.id,
    staleTime: 30000,
  });
  const { data: gatingMaterialItems = [] } = useQuery({
    queryKey: ['scheduling-material-items-gate', quote.id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote.id,
    staleTime: 30000,
  });
  // Mirrors the SchedulingChecklist "Materials Arrived On-Site" logic.
  const materialsComplete = useMemo(() => {
    const allArrived = gatingMaterialItems.length > 0 && gatingMaterialItems.every(m => m.received_on_site);
    return !!gatingMaterialOrder?.materials_arrived_date || allArrived;
  }, [gatingMaterialOrder, gatingMaterialItems]);

  // Critical scheduling gates: Payment 1 verified + Contract signed.
  const { data: gateReport = null } = useQuery({
    queryKey: ['scheduling-gate-report', quote.id],
    queryFn: async () => {
      const reports = await base44.entities.QuoteReport.filter({ quote_id: quote.id });
      return reports[0] || null;
    },
    enabled: !!quote.id,
    staleTime: 30000,
  });
  const p1Verified = !!gateReport?.payment_1_verified;
  const criticalGate = getCriticalGates({ quote, p1Verified });

  const mergedFromIds = quote.merged_from_quote_ids || [];
  const { data: sourceQuotes = [] } = useQuery({
    queryKey: ['source-quotes', quote.id],
    queryFn: async () => {
      const results = await Promise.all(mergedFromIds.map(id => base44.entities.Quote.get(id)));
      return results.filter(Boolean);
    },
    enabled: sendScopeOpen && mergedFromIds.length > 0,
  });

  const KNOWN_TRADES_SCOPE = ['Plumbing', 'Electrical', 'HVAC', 'Labour'];
  function getTradeItems(services, slItems, trade) {
    const fromServices = (services || []).filter(s => {
      if (s.is_optional) return false;
      if (!s.line_item_name?.trim()) return false;
      // An AFS adjustment line belongs to the trade the ORIGINAL job credited
      // for that service — never the Labour catch-all below.
      if (s._afs_original_trade_prices) return s._afs_original_trade_prices[trade] !== undefined;
      if (s.assigned_scopes?.length > 0) return s.assigned_scopes.includes(trade);
      if (s.scope_labour_prices?.[trade] > 0) return true;
      const cat = s.service_type || s.category || '';
      if (cat === trade) return true;
      if (trade === 'Labour') {
        const hasAnyPrice = KNOWN_TRADES_SCOPE.some(t => (s.scope_labour_prices?.[t] || 0) > 0);
        const isOtherTrade = ['Plumbing', 'Electrical', 'HVAC'].includes(cat);
        return !hasAnyPrice && !isOtherTrade;
      }
      return false;
    });
    const fromScope = (slItems || []).filter(s => s.trade === trade).map(s => ({ ...s, _scopeOnly: true }));
    return [...fromServices, ...fromScope];
  }

  const tradeItems = getTradeItems(scopeServices, scopeLineItems, scopeTrade);
  const tradeContractors = contractors.filter(c => c.trade === scopeTrade || c.trade === 'Multiple');
  const assignedContractor = contractors.find(c => c.name === scopeContractorName) || null;

  const expectedTrades = SCOPE_TRADES.filter(t => getTradeItems(scopeServices, scopeLineItems, t).length > 0);
  const allScopesSent = expectedTrades.length > 0 && expectedTrades.every(t => sentTrades.includes(t));

  useEffect(() => {
    if (!sendScopeOpen) return;
    const withContractor = tradeItems.find(s => s.assigned_contractor_name);
    setScopeContractorName(withContractor?.assigned_contractor_name || '');
  }, [scopeTrade, scopeServices, scopeLineItems, sendScopeOpen]);

  const SEND_OPTIONS = [
    { label: 'All Options',       priceMode: 'full', showLineAmounts: true, showTotals: true, hideMgmtFee: false },
    { label: 'Totals & Mgmt Fee', priceMode: 'full', showTotals: true, hideMgmtFee: false },
    { label: 'Totals Only',       priceMode: 'full', showLineAmounts: false, showTotals: true, hideMgmtFee: true },
    { label: 'Mgmt Fee Only',     priceMode: 'mgmt_only', showLineAmounts: false, showTotals: true, hideMgmtFee: false },
  ];
  const activeScopeOption = SEND_OPTIONS.find(o => o.label === scopeVersion) || SEND_OPTIONS[0];

  const handleAssignScopeContractor = async (contractorName) => {
    setScopeContractorName(contractorName);
    setSavingContractor(true);
    try {
      const updates = tradeItems.filter(s => s.id).map(s =>
        s._scopeOnly
          ? base44.entities.ScopeLineItem.update(s.id, { assigned_contractor_name: contractorName || null })
          : base44.entities.ServiceLineItem.update(s.id, {
              assigned_contractor_name: contractorName || null,
              assigned_contractor_trade: contractorName ? scopeTrade : null,
            })
      );
      await Promise.all(updates);
      queryClient.invalidateQueries({ queryKey: ['service-line-items', quote.id] });
      queryClient.invalidateQueries({ queryKey: ['scope-line-items', quote.id] });
      toast.success(contractorName ? `${contractorName} assigned to ${scopeTrade}` : `${scopeTrade} contractor removed`);
    } catch { toast.error('Failed to assign contractor'); }
    finally { setSavingContractor(false); }
  };

  const handleSendScope = async (option) => {
    if (!scopeContractorName) {
      toast.error('Assign a contractor before sending scope');
      return;
    }
    const toEmail = scopeEmail.trim() || assignedContractor?.email;
    if (!toEmail || !toEmail.includes('@')) {
      toast.error('Enter a valid email address or assign a contractor with an email');
      return;
    }
    setSendingScopeOption(option.label);
    try {
      const items = getTradeItems(scopeServices, scopeLineItems, scopeTrade);
      const htmlContent = buildTradeScopeHtml(quote, items, scopeTrade, {
        showPrices: option.priceMode === 'full',
        showMgmtFeeOnly: option.priceMode === 'mgmt_only',
        showLineAmounts: option.showLineAmounts !== undefined ? option.showLineAmounts : scopeShowLineAmounts,
        showTotals: option.showTotals,
        hideMgmtFeeFromItems: option.hideMgmtFee,
        mgmtFeeEnabled: quote.management_fee_enabled,
        contractor: assignedContractor,
        contractorAssignedAt: null,
      });
      const res = await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade: scopeTrade,
        toEmail,
        attachQuotePdf: false,
        photoAttachments: [],
        htmlContent,
        subject: `${quote.quote_number} - ${scopeTrade} Scope (${option.label})`,
        message: scopeMessage.trim() || undefined,
        // The trade is stamped as sent by the backend once the scope genuinely
        // leaves, so an undone scope is never marked sent.
        post_send: {
          scope: { quote_id: quote.id, trade: scopeTrade, option: option.label || '', sent_to: toEmail },
        },
      });
      if (res.data?.success) {
        toast.success(res.data?.queued
          ? `${scopeTrade} scope queued for ${toEmail} — ${res.data.delay_seconds ?? 45}s to undo`
          : `${scopeTrade} scope sent to ${toEmail}`);
        setScopeEmail('');
        setSendScopeOpen(false);
      } else {
        toast.error(res.data?.error || 'Failed to send scope');
      }
    } catch { toast.error('Failed to send scope'); }
    finally { setSendingScopeOption(null); }
  };

  const handlePreviewGeneralLabour = () => {
    const htmlContent = buildGeneralLabourScopeHtml(quote, scopeServices, scopeMaterials, sourceQuotes);
    const win = window.open('', '_blank');
    if (win) { win.document.write(htmlContent); win.document.close(); }
  };

  const handleSendGeneralLabour = async () => {
    if (!scopeContractorName) {
      toast.error('Assign a contractor before sending scope');
      return;
    }
    const toEmail = scopeEmail.trim() || assignedContractor?.email;
    if (!toEmail || !toEmail.includes('@')) {
      toast.error('Enter a valid email address or assign a contractor with an email');
      return;
    }
    setSendingGeneralLabour(true);
    try {
      const htmlContent = buildGeneralLabourScopeHtml(quote, scopeServices, scopeMaterials, sourceQuotes);
      const res = await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade: 'Labour',
        toEmail,
        attachQuotePdf: false,
        photoAttachments: [],
        htmlContent,
        subject: `${quote.quote_number} - General Labour Scope`,
        message: scopeMessage.trim() || undefined,
        // The trade is stamped as sent by the backend once the scope genuinely
        // leaves, so an undone scope is never marked sent.
        post_send: {
          scope: { quote_id: quote.id, trade: 'Labour', option: 'General Labour', sent_to: toEmail },
        },
      });
      if (res.data?.success) {
        toast.success(res.data?.queued
          ? `General Labour scope queued for ${toEmail} — ${res.data.delay_seconds ?? 45}s to undo`
          : `General Labour scope sent to ${toEmail}`);
        setScopeEmail('');
        setSendScopeOpen(false);
      } else {
        toast.error(res.data?.error || 'Failed to send general labour scope');
      }
    } catch { toast.error('Failed to send general labour scope'); }
    finally { setSendingGeneralLabour(false); }
  };

  const markAllScopesSentOverride = async () => {
    const trades = expectedTrades.length > 0 ? expectedTrades : SCOPE_TRADES;
    try {
      const current = new Set(sentTrades);
      const versions = { ...(quote.scope_sent_versions || {}) };
      const nowIso = new Date().toISOString();
      for (const t of trades) {
        current.add(t);
        const prior = Array.isArray(versions[t]) ? versions[t] : (versions[t] ? [versions[t]] : []);
        versions[t] = [...prior, { option: 'Manual Override', sent_at: nowIso, sent_to: '' }];
      }
      await base44.entities.Quote.update(quote.id, {
        scope_sent_trades: Array.from(current),
        scope_sent_versions: versions,
      });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quote', quote.id] });
      toast.success(`All scope trades marked as sent (override)`);
    } catch (e) {
      console.error('Failed to mark all scopes sent', e);
      toast.error('Failed to update scope status');
    }
  };

  const toggleScopeTradeSentOverride = async (tradeName, markSent) => {
    try {
      const current = new Set(sentTrades);
      if (markSent) current.add(tradeName); else current.delete(tradeName);
      const versions = { ...(quote.scope_sent_versions || {}) };
      if (markSent) {
        const prior = Array.isArray(versions[tradeName]) ? versions[tradeName] : (versions[tradeName] ? [versions[tradeName]] : []);
        versions[tradeName] = [...prior, { option: 'Manual Override', sent_at: new Date().toISOString(), sent_to: '' }];
      } else {
        delete versions[tradeName];
      }
      await base44.entities.Quote.update(quote.id, {
        scope_sent_trades: Array.from(current),
        scope_sent_versions: versions,
      });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quote', quote.id] });
      toast.success(markSent ? `${tradeName} scope marked as sent (override)` : `${tradeName} scope unmarked`);
    } catch (e) {
      console.error('Failed to toggle scope send', e);
      toast.error('Failed to update scope status');
    }
  };

  const markScopeTradeSent = async (tradeName, optionLabel, sentTo) => {
    try {
      const current = new Set(sentTrades);
      current.add(tradeName);
      const versions = { ...(quote.scope_sent_versions || {}) };
      const prior = Array.isArray(versions[tradeName]) ? versions[tradeName] : (versions[tradeName] ? [versions[tradeName]] : []);
      versions[tradeName] = [...prior, { option: optionLabel || '', sent_at: new Date().toISOString(), sent_to: sentTo || '' }];
      await base44.functions.invoke('updateSchedulingStep', {
        quote_id: quote.id,
        fields: {
          scope_sent_trades: Array.from(current),
          scope_sent_versions: versions,
        },
        override: overrideActive,
      });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quote', quote.id] });
    } catch (e) {
      console.error('Failed to record scope send', e);
    }
  };

  const existingNotes = quote.scheduling_notes || [];

  const saveNote = async () => {
    if (!noteText.trim()) return;
    setSavingNote(true);
    const newEntry = {
      text: noteText.trim(),
      author: user?.full_name || user?.email || 'Unknown',
      timestamp: new Date().toISOString(),
    };
    const updated = [newEntry, ...existingNotes];
    try {
      await base44.entities.Quote.update(quote.id, { scheduling_notes: updated });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      setNoteText('');
      toast.success('Note saved');
    } catch (err) {
      toast.error('Failed to save note');
    } finally {
      setSavingNote(false);
    }
  };

  const deleteNote = async (idx) => {
    const updated = existingNotes.filter((_, i) => i !== idx);
    await base44.entities.Quote.update(quote.id, { scheduling_notes: updated });
    queryClient.invalidateQueries({ queryKey: ['quotes'] });
    queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
    toast.success('Note removed');
  };

  const startDate = getStartDate(quote);
  const startDateStr = formatDate(startDate);
  const customerEmail = quote.customer_email;
  const customerName = quote.customer_name;
  const quoteNumber = quote.quote_number;
  const repName = quote.sales_rep_name || 'your sales representative';
  const repEmail = quote.sales_rep_email;
  const renovationType = quote.renovation_type || 'your renovation';
  // The tentative-start email is signed by the scheduler sending it, so the
  // customer knows who is coordinating their start-date confirmation.
  const schedulerName = user?.full_name || user?.email || 'Scheduling Team';
  const schedulerEmail = user?.email || '';

  const [pmDialogOpen, setPmDialogOpen] = useState(false);
  const [selectedPmId, setSelectedPmId] = useState('');
  const [assigningPm, setAssigningPm] = useState(false);

  const { data: allUsers = [] } = useQuery({
    queryKey: ['users-for-pm-assign'],
    queryFn: () => base44.entities.User.list(),
    staleTime: 60000,
    enabled: pmDialogOpen,
  });

  const pmUsers = allUsers.filter(u => u.role === 'project_manager').sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));

  const handleAssignPm = async () => {
    const pm = pmUsers.find(u => u.id === selectedPmId);
    if (!pm) return;
    setAssigningPm(true);
    try {
      await base44.functions.invoke('updateSchedulingStep', {
        quote_id: quote.id,
        fields: {
          project_manager_name: pm.full_name || pm.email,
          project_manager_email: pm.email,
        },
        override: overrideActive,
      });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success(`Project Manager assigned: ${pm.full_name || pm.email}`);
      setPmDialogOpen(false);
      setSelectedPmId('');
    } catch {
      toast.error('Failed to assign Project Manager');
    } finally {
      setAssigningPm(false);
    }
  };

  const callCustomerDone = !!quote.called_customer;
  const tentativeDone = !!quote.called_tentative_start;
  // "Contact Customer — Confirmed Start Date" is considered done only once at
  // least one trade has actually been scheduled (a trade start date is set) —
  // NOT just because the user opened the action. Clicking it opens the schedule
  // panel to book a trade; the green/done state follows from that booking.
  const _tradeStartDatesMap = quote.trade_start_dates || {};
  const scheduledDatesSorted = Object.values(_tradeStartDatesMap)
    .filter(v => v)
    .map(v => (typeof v === 'object' && v.date ? v.date : v))
    .sort();
  const tradeScheduled = scheduledDatesSorted.length > 0;
  const confirmedDone = !!quote.called_confirmed_start;

  const actionTimestamps = {
    call_customer:  { at: quote.called_customer_at,        by: quote.called_customer_by },
    tentative:      { at: quote.called_tentative_start_at, by: quote.called_tentative_start_by },
    confirmed:      { at: quote.called_confirmed_start_at, by: quote.called_confirmed_start_by },
  };

  const toggleCallAction = async (key, field, currentValue, label) => {
    setSending(key);
    try {
      const nowIso = new Date().toISOString();
      const actorName = user?.full_name || user?.email || 'Unknown';
      const updates = { [field]: !currentValue };
      if (!currentValue) {
        // marking done — save timestamp + who
        updates[`${field}_at`] = nowIso;
        updates[`${field}_by`] = actorName;
      } else {
        // unmarking — clear timestamp
        updates[`${field}_at`] = null;
        updates[`${field}_by`] = null;
      }
      await base44.functions.invoke('updateSchedulingStep', {
        quote_id: quote.id,
        fields: updates,
        override: overrideActive,
      });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success(currentValue ? `${label} unmarked` : `${label} marked as done`);
    } catch (err) {
      toast.error('Failed to update: ' + (err?.message || 'Unknown error'));
    } finally {
      setSending(null);
    }
  };

  const sendEmail = async (key, { to, subject, body }) => {
    if (!to) {
      toast.error('No recipient email address on file.');
      return;
    }
    setSending(key);
    try {
      await base44.integrations.Core.SendEmail({ to, subject, body });
      toast.success('Email sent successfully');
    } catch (err) {
      toast.error('Failed to send email: ' + (err?.message || 'Unknown error'));
    } finally {
      setSending(null);
    }
  };

  const actions = [
    {
      key: 'call_customer',
      label: 'Call Customer',
      isCall: true,
      done: callCustomerDone,
      lockedBy: null,
      send: () => toggleCallAction('call_customer', 'called_customer', callCustomerDone, 'Call Customer'),
    },
    {
      key: 'tentative',
      label: 'Contact Customer — Tentative Start Date',
      isCall: true,
      done: tentativeDone,
      lockedBy: null,
      send: async () => {
        // Open the schedule panel to book the start date
        if (!tentativeDone && onScheduleOpen) {
          onScheduleOpen(quote);
        }
        await toggleCallAction('tentative', 'called_tentative_start', tentativeDone, 'Tentative call');
        if (!tentativeDone && customerEmail) {
          setSending('tentative_email');
          try {
            await base44.integrations.Core.SendEmail({
              to: customerEmail,
              subject: `Tentative Start Date — Your ${renovationType} Project (${quoteNumber})`,
              body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#222;line-height:1.6;">
<p>Hello ${customerName},</p>

<p>We have you as a tentative start for the week of <strong>${startDateStr}</strong>.</p>

<p>TriCoast Renovations will confirm your start date the week before your tentative start date. We will be contacting you Thursday <strong>${startDateStr}</strong>, to confirm exactly which day the week we will be starting.</p>

<p>Your salesperson will email you the below renovation package with all details and selected materials for your project — please review and share your feedback and/or approval in a timely manner.</p>

<p><strong>Package includes:</strong></p>
<ol style="padding-left:20px;">
  <li>Final Project Scope</li>
  <li>Material List</li>
  <li>Drawings</li>
</ol>

<p><em>If you have already reviewed and approved the above listed items with your salesperson, please disregard this portion of the email.</em></p>

<p>Please review the following customer home, installation, and washroom access guidelines prior to the start of your project:</p>

<h3 style="color:#333;margin-top:20px;">Customer Home Guideline:</h3>
<ul style="padding-left:20px;">
  <li>If possible, please empty the room being renovated of its contents prior to the start date of your project.</li>
  <li>Please remove any paintings/mirrors/pictures from any opposite walls as well as hallways prior to your start date and for the duration of your project.</li>
  <li>Animals must be kept in a separate room or a blocked off area away from contractors. Please note contractors will be using doors frequently and may leave them open for small periods of time.</li>
</ul>

<h3 style="color:#333;margin-top:20px;">Installation Service:</h3>
<ul style="padding-left:20px;">
  <li>A project manager along with our installer will arrive between <strong>9:00 AM – 10:00 AM</strong>.</li>
  <li>On the first day of your project, a TriCoast project manager will provide you with their contact information and review the scope of work with you. This same project manager will visit the site as needed throughout your project duration.</li>
  <li>Day 1–2 will be the loudest due to demolition. Please notify other parties as necessary.</li>
  <li><strong>PLEASE</strong> be mindful when walking on floor coverings as they tend to be slippery on hardwood or tile and tend to bunch up on stairs.</li>
  <li>We will be working / cutting / prepping materials in your garage or other work areas. We will do our best to contain the dust in our designated work areas. Please close any doors, cover, or remove anything that you do not want exposed to dust.</li>
  <li>Installers will work from around <strong>9:00 AM – 4:00 PM, Monday – Friday</strong>.</li>
  <li>Please note that your project manager will be installing a lockbox on start date. Kindly ensure that you have an extra key available at that time. If you are not comfortable with the use of a lockbox, you will be required to be home each day during your renovation to ensure that all trades have access to your property when needed. Please be advised that if you are not home and a trade is unable to enter, a trip charge fee will apply.</li>
</ul>

<p><em>NOTE: If you are in a condominium, not all the above may apply.</em></p>

<h3 style="color:#333;margin-top:20px;">Washroom Access</h3>
<p>During the period of work on your home, we will require a functional bathroom for our contractors to access and use. We recognize that not all homeowners will be comfortable having contractors use their personal bathrooms, and therefore offer the following solutions:</p>
<ul style="padding-left:20px;">
  <li><strong>No Fee:</strong> If you live in a condo, you can contact your property management to ensure that our contractors have access to the public washroom on your condo property.</li>
  <li><strong>Fee: $395.00.</strong> If you live in either a condo or a home and do not offer access to a bathroom, we will charge a fee of $395.00 to cover the cost of either a porta potty rental, or cover the time required for our contractors to travel to the closest public washroom.</li>
</ul>

<p>Please contact your sales representative or project manager with any issues or concerns.</p>

<p>Thank you once again for the opportunity to work in your home.</p>

<br/>
<p style="color:#444;">Thank you,<br/><br/>
<strong>${schedulerName}</strong><br/>
${schedulerEmail ? `${schedulerEmail}<br/>` : ''}
Scheduling — TriCoast Renovations
</p>

<p style="color:#444;">
<strong>TRICOAST RENOVATIONS LTD.</strong><br/>
10 – 4 Abacus Road<br/>
Brampton, ON L6T 5J6<br/>
Tel: (905) 669-7298<br/>
Email: admin@tricoastrenos.com<br/>
<a href="http://www.tricoastrenos.com" style="color:#e05c20;">www.tricoastrenos.com</a>
</p>
</div>`,
            });
            setTentativeEmailSent(true);
            toast.success('Tentative start email sent to customer');
          } catch (err) {
            toast.error('Tentative email failed: ' + (err?.message || 'Unknown error'));
          } finally {
            setSending(null);
          }
        }
      },
    },
    {
      key: 'tentative_email',
      label: 'Send Tentative Start Email',
      icon: Mail,
      sent: tentativeEmailSent || tentativeDone,
      disabled: !customerEmail,
      lockedBy: !tentativeDone ? 'Complete "Contact Customer — Tentative Start Date" first' : null,
      tooltip: !customerEmail ? 'No customer email on file' : null,
      send: () => sendEmail('tentative_email', {
        to: customerEmail,
        subject: `Tentative Start Date — Your ${renovationType} Project (${quoteNumber})`,
        body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#222;line-height:1.6;">
<p>Hello ${customerName},</p>

<p>We have you as a tentative start for the week of <strong>${startDateStr}</strong>.</p>

<p>TriCoast Renovations will confirm your start date the week before your tentative start date. We will be contacting you Thursday <strong>${startDateStr}</strong>, to confirm exactly which day the week we will be starting.</p>

<p>Your salesperson will email you the below renovation package with all details and selected materials for your project — please review and share your feedback and/or approval in a timely manner.</p>

<p><strong>Package includes:</strong></p>
<ol style="padding-left:20px;">
  <li>Final Project Scope</li>
  <li>Material List</li>
  <li>Drawings</li>
</ol>

<p><em>If you have already reviewed and approved the above listed items with your salesperson, please disregard this portion of the email.</em></p>

<p>Please review the following customer home, installation, and washroom access guidelines prior to the start of your project:</p>

<h3 style="color:#333;margin-top:20px;">Customer Home Guideline:</h3>
<ul style="padding-left:20px;">
  <li>If possible, please empty the room being renovated of its contents prior to the start date of your project.</li>
  <li>Please remove any paintings/mirrors/pictures from any opposite walls as well as hallways prior to your start date and for the duration of your project.</li>
  <li>Animals must be kept in a separate room or a blocked off area away from contractors. Please note contractors will be using doors frequently and may leave them open for small periods of time.</li>
</ul>

<h3 style="color:#333;margin-top:20px;">Installation Service:</h3>
<ul style="padding-left:20px;">
  <li>A project manager along with our installer will arrive between <strong>9:00 AM – 10:00 AM</strong>.</li>
  <li>On the first day of your project, a TriCoast project manager will provide you with their contact information and review the scope of work with you. This same project manager will visit the site as needed throughout your project duration.</li>
  <li>Day 1–2 will be the loudest due to demolition. Please notify other parties as necessary.</li>
  <li><strong>PLEASE</strong> be mindful when walking on floor coverings as they tend to be slippery on hardwood or tile and tend to bunch up on stairs.</li>
  <li>We will be working / cutting / prepping materials in your garage or other work areas. We will do our best to contain the dust in our designated work areas. Please close any doors, cover, or remove anything that you do not want exposed to dust.</li>
  <li>Installers will work from around <strong>9:00 AM – 4:00 PM, Monday – Friday</strong>.</li>
  <li>Please note that your project manager will be installing a lockbox on start date. Kindly ensure that you have an extra key available at that time. If you are not comfortable with the use of a lockbox, you will be required to be home each day during your renovation to ensure that all trades have access to your property when needed. Please be advised that if you are not home and a trade is unable to enter, a trip charge fee will apply.</li>
</ul>

<p><em>NOTE: If you are in a condominium, not all the above may apply.</em></p>

<h3 style="color:#333;margin-top:20px;">Washroom Access</h3>
<p>During the period of work on your home, we will require a functional bathroom for our contractors to access and use. We recognize that not all homeowners will be comfortable having contractors use their personal bathrooms, and therefore offer the following solutions:</p>
<ul style="padding-left:20px;">
  <li><strong>No Fee:</strong> If you live in a condo, you can contact your property management to ensure that our contractors have access to the public washroom on your condo property.</li>
  <li><strong>Fee: $395.00.</strong> If you live in either a condo or a home and do not offer access to a bathroom, we will charge a fee of $395.00 to cover the cost of either a porta potty rental, or cover the time required for our contractors to travel to the closest public washroom.</li>
</ul>

<p>Please contact your sales representative or project manager with any issues or concerns.</p>

<p>Thank you once again for the opportunity to work in your home.</p>

<br/>
<p style="color:#444;">Thank you,<br/><br/>
<strong>${schedulerName}</strong><br/>
${schedulerEmail ? `${schedulerEmail}<br/>` : ''}
Scheduling — TriCoast Renovations
</p>

<p style="color:#444;">
<strong>TRICOAST RENOVATIONS LTD.</strong><br/>
10 – 4 Abacus Road<br/>
Brampton, ON L6T 5J6<br/>
Tel: (905) 669-7298<br/>
Email: admin@tricoastrenos.com<br/>
<a href="http://www.tricoastrenos.com" style="color:#e05c20;">www.tricoastrenos.com</a>
</p>
</div>`,
      }),
    },
    {
      key: 'send_scope',
      label: 'Send Scope to Contractor',
      icon: allScopesSent ? CheckCircle2 : FileText,
      sent: sentTrades.length > 0,
      done: allScopesSent,
      lockedBy: !tentativeDone ? 'Complete "Contact Customer — Tentative Start Date" first' : null,
      send: () => { if (overrideActive) { markAllScopesSentOverride(); return; } setSendScopeOpen(true); },
    },
    {
      key: 'assign_pm',
      label: quote.project_manager_name ? `PM: ${quote.project_manager_name}` : 'Assign Project Manager',
      icon: HardHat,
      done: !!quote.project_manager_name,
      // A PM already assigned (e.g. via the Schedule Job Start dialog) keeps this
      // action unlocked so it can be viewed or changed without meeting the
      // tentative/scope-sent prerequisites.
      lockedBy: quote.project_manager_name
        ? null
        : !tentativeDone
          ? 'Complete "Contact Customer — Tentative Start Date" first'
          : !allScopesSent
            ? 'Send scope for all trades first'
            : null,
      send: () => setPmDialogOpen(true),
    },
    {
      key: 'confirmed',
      label: 'Contact Customer — Confirmed Start Date',
      isCall: true,
      done: confirmedDone,
      lockedBy: (!materialsComplete && !overrideActive)
        ? 'Materials must be marked complete / arrived on-site before booking a confirmed start date'
        : null,
      send: async () => {
        if (!materialsComplete && !overrideActive) {
          toast.error('Cannot book a confirmed start date — material list is not marked complete.');
          return;
        }
        // Already marked done — allow unchecking to correct a mistake.
        if (confirmedDone) {
          await toggleCallAction('confirmed', 'called_confirmed_start', true, 'Confirmed call');
          return;
        }
        // Not done yet — a trade must be scheduled before this can be marked done.
        if (!tradeScheduled && !overrideActive) {
          if (onScheduleOpen) onScheduleOpen(quote);
          toast.info('Schedule a trade first, then mark "Confirmed Start Date" as done.');
          return;
        }
        // A trade is scheduled — mark done now and auto-send the confirmation email.
        await toggleCallAction('confirmed', 'called_confirmed_start', false, 'Confirmed call');
        if (customerEmail && !confirmationEmailSent) {
          setSending('confirmation');
          try {
            await base44.integrations.Core.SendEmail({
              to: customerEmail,
              subject: `Confirmed Start Date — Your ${renovationType} Project (${quoteNumber})`,
              body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#222;line-height:1.6;">
<p>Hello ${customerName},</p>

<p>We have you as a confirmed start for <strong>${startDateStr}</strong>.</p>

<p>We have scheduled delivery for <strong>${startDateStr}</strong> between <strong>[TIME INTERVAL]</strong>.</p>

<p>Kindly book the elevator for [DATES/TIMES] for disposal/pick up. Please advise that this is booked and the time the elevator is blocked for us.</p>

<p>Your project manager will meet with you on start date, to go over the job and answer any questions you may have. He will also set up the Bagster garbage bag which I will schedule to be picked up once the job is complete. Please remember that this bag will be picked up within a 5-day window of my selected date.</p>

<p>Please review the following customer home, installation, and washroom access guidelines prior to the start of your project.</p>

<h3 style="color:#333;margin-top:20px;">Customer Home Guideline:</h3>
<ul style="padding-left:20px;">
  <li>If possible, please empty the room being renovated of its contents prior to the start date of your project.</li>
  <li>Please remove any paintings/mirrors/pictures from any opposite walls as well as hallways prior to your start date and for the duration of your project.</li>
  <li>Animals must be kept in a separate room or a blocked off area away from contractors. Please note contractors will be using doors frequently and may leave them open for small periods of time.</li>
</ul>

<h3 style="color:#333;margin-top:20px;">Installation Service:</h3>
<ul style="padding-left:20px;">
  <li>A project manager along with our installer will arrive between <strong>9:00 AM – 10:00 AM</strong>.</li>
  <li>On the first day of your project, a TriCoast Renovations project manager will provide you with their contact information and review the scope of work with you. This same project manager will visit the site as needed throughout your project duration.</li>
  <li>Day 1–2 will be the loudest due to demolition. Please notify other parties as necessary.</li>
  <li><strong>PLEASE</strong> be mindful when walking on floor coverings as they tend to be slippery on hardwood or tile and tend to bunch up on stairs.</li>
  <li>We will be working / cutting / prepping materials in your garage or other work areas. We will do our best to contain the dust in our designated work areas. Please close any doors, cover, or remove anything that you do not want exposed to dust.</li>
  <li>Installers will work from around <strong>9:00 AM – 4:00 PM, Monday – Friday</strong>.</li>
  <li>Please note that your project manager will be installing a lockbox on start date. Kindly ensure that you have an extra key available at that time. If you are not comfortable with the use of a lockbox, you will be required to be home each day during your renovation to ensure that all trades have access to your property when needed. Please be advised that if you are not home and a trade is unable to enter, a trip charge fee will apply.</li>
</ul>

<p><em>NOTE: If you are in a condominium, not all the above may apply.</em></p>

<h3 style="color:#333;margin-top:20px;">Washroom Access</h3>
<p>During the period of work on your home, we will require a functional bathroom for our contractors to access and use. We recognize that not all homeowners will be comfortable having contractors use their personal bathrooms, and therefore offer the following solutions:</p>
<ul style="padding-left:20px;">
  <li><strong>No Fee:</strong> If you live in a condo, you can contact your property management to ensure that our contractors have access to the public washroom on your condo property.</li>
  <li><strong>Fee: $395.00.</strong> If you live in either a condo or a home and do not offer access to a bathroom, we will charge a fee of $395.00 to cover the cost of either a porta potty rental, or cover the time required for our contractors to travel to the closest public washroom.</li>
</ul>

<p>Please contact your sales representative or project manager with any issues or concerns.</p>

<p>Thank you once again for the opportunity to work in your home.</p>

<br/>
<p style="color:#444;">Thank you,<br/><br/>
<strong>${user?.full_name || 'Olivia Gareri'}</strong><br/>
TriCoast Renovations Inc.<br/>
4 Abacus Rd. Unit #10<br/>
Brampton, Ont. L6T 5J6<br/>
Office: 888-510-7366 | 905-669-7298<br/>
olivia@tricoastrenos.com<br/>
<a href="http://www.tricoastrenos.com" style="color:#e05c20;">www.tricoastrenos.com</a>
</p>

<p style="font-size:11px;color:#999;border-top:1px solid #eee;margin-top:20px;padding-top:12px;">
PRIVILEGE AND CONFIDENTIALITY NOTICE: This email and any attached files are intended for the named addressee only. It contains information which may be confidential and legally privileged and protected by copyright. Unless you are authorized by the addressee, you may not copy this email or any attached files, use them or disclose them to anyone else. If you received this in error, please notify the sender by replying to this email immediately and delete this message.
</p>
</div>`,
            });
            setConfirmationEmailSent(true);
            toast.success('Confirmation email sent to customer');
          } catch (err) {
            toast.error('Confirmation email failed: ' + (err?.message || 'Unknown error'));
          } finally {
            setSending(null);
          }
        }
      },
    },
    {
      key: 'confirmation',
      label: 'Send Confirmation Email',
      icon: Mail,
      sent: confirmationEmailSent || confirmedDone,
      disabled: !customerEmail,
      lockedBy: !confirmedDone ? 'Complete "Contact Customer — Confirmed Start Date" first' : null,
      tooltip: !customerEmail ? 'No customer email on file' : null,
      send: async () => {
        setSending('confirmation');
        try {
          await base44.integrations.Core.SendEmail({
            to: customerEmail,
            subject: `Confirmed Start Date — Your ${renovationType} Project (${quoteNumber})`,
            body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#222;line-height:1.6;">
<p>Hello ${customerName},</p>

<p>We have you as a confirmed start for <strong>${startDateStr}</strong>.</p>

<p>We have scheduled delivery for <strong>${startDateStr}</strong> between <strong>[TIME INTERVAL]</strong>.</p>

<p>Kindly book the elevator for [DATES/TIMES] for disposal/pick up. Please advise that this is booked and the time the elevator is blocked for us.</p>

<p>Your project manager will meet with you on start date, to go over the job and answer any questions you may have. He will also set up the Bagster garbage bag which I will schedule to be picked up once the job is complete. Please remember that this bag will be picked up within a 5-day window of my selected date.</p>

<p>Please review the following customer home, installation, and washroom access guidelines prior to the start of your project.</p>

<h3 style="color:#333;margin-top:20px;">Customer Home Guideline:</h3>
<ul style="padding-left:20px;">
  <li>If possible, please empty the room being renovated of its contents prior to the start date of your project.</li>
  <li>Please remove any paintings/mirrors/pictures from any opposite walls as well as hallways prior to your start date and for the duration of your project.</li>
  <li>Animals must be kept in a separate room or a blocked off area away from contractors. Please note contractors will be using doors frequently and may leave them open for small periods of time.</li>
</ul>

<h3 style="color:#333;margin-top:20px;">Installation Service:</h3>
<ul style="padding-left:20px;">
  <li>A project manager along with our installer will arrive between <strong>9:00 AM – 10:00 AM</strong>.</li>
  <li>On the first day of your project, a TriCoast Renovations project manager will provide you with their contact information and review the scope of work with you. This same project manager will visit the site as needed throughout your project duration.</li>
  <li>Day 1–2 will be the loudest due to demolition. Please notify other parties as necessary.</li>
  <li><strong>PLEASE</strong> be mindful when walking on floor coverings as they tend to be slippery on hardwood or tile and tend to bunch up on stairs.</li>
  <li>We will be working / cutting / prepping materials in your garage or other work areas. We will do our best to contain the dust in our designated work areas. Please close any doors, cover, or remove anything that you do not want exposed to dust.</li>
  <li>Installers will work from around <strong>9:00 AM – 4:00 PM, Monday – Friday</strong>.</li>
  <li>Please note that your project manager will be installing a lockbox on start date. Kindly ensure that you have an extra key available at that time. If you are not comfortable with the use of a lockbox, you will be required to be home each day during your renovation to ensure that all trades have access to your property when needed. Please be advised that if you are not home and a trade is unable to enter, a trip charge fee will apply.</li>
</ul>

<p><em>NOTE: If you are in a condominium, not all the above may apply.</em></p>

<h3 style="color:#333;margin-top:20px;">Washroom Access</h3>
<p>During the period of work on your home, we will require a functional bathroom for our contractors to access and use. We recognize that not all homeowners will be comfortable having contractors use their personal bathrooms, and therefore offer the following solutions:</p>
<ul style="padding-left:20px;">
  <li><strong>No Fee:</strong> If you live in a condo, you can contact your property management to ensure that our contractors have access to the public washroom on your condo property.</li>
  <li><strong>Fee: $395.00.</strong> If you live in either a condo or a home and do not offer access to a bathroom, we will charge a fee of $395.00 to cover the cost of either a porta potty rental, or cover the time required for our contractors to travel to the closest public washroom.</li>
</ul>

<p>Please contact your sales representative or project manager with any issues or concerns.</p>

<p>Thank you once again for the opportunity to work in your home.</p>

<br/>
<p style="color:#444;">Thank you,<br/><br/>
<strong>${user?.full_name || 'Olivia Gareri'}</strong><br/>
TriCoast Renovations Inc.<br/>
4 Abacus Rd. Unit #10<br/>
Brampton, Ont. L6T 5J6<br/>
Office: 888-510-7366 | 905-669-7298<br/>
olivia@tricoastrenos.com<br/>
<a href="http://www.tricoastrenos.com" style="color:#e05c20;">www.tricoastrenos.com</a>
</p>

<p style="font-size:11px;color:#999;border-top:1px solid #eee;margin-top:20px;padding-top:12px;">
PRIVILEGE AND CONFIDENTIALITY NOTICE: This email and any attached files are intended for the named addressee only. It contains information which may be confidential and legally privileged and protected by copyright. Unless you are authorized by the addressee, you may not copy this email or any attached files, use them or disclose them to anyone else. If you received this in error, please notify the sender by replying to this email immediately and delete this message.
</p>
</div>`,
          });
          setConfirmationEmailSent(true);
          toast.success('Confirmation email sent to customer');

          // Auto-send ISM email with weekly job starts table
          if (ismRecipients.length > 0 && startDate) {
            const [weekStart, weekEnd] = getWeekRange(startDate);
            const weekQuotes = allQuotes.filter(q => {
              const qDates = q.trade_start_dates || {};
              const qAllDates = Object.values(qDates).filter(v => v).map(v => (typeof v === 'object' && v.date ? v.date : v));
              return qAllDates.some(d => {
                const dt = new Date(d + 'T12:00:00');
                return dt >= weekStart && dt <= weekEnd;
              });
            });
            const weekLabel = `${format(weekStart, 'MMM d')} – ${format(weekEnd, 'MMM d, yyyy')}`;
            for (const recipient of ismRecipients) {
              await base44.integrations.Core.SendEmail({
                to: recipient,
                subject: `Weekly Job Starts — ${weekLabel}`,
                body: buildIsmEmailBody(weekQuotes.length > 0 ? weekQuotes : [quote], weekLabel),
              });
            }
            toast.success('ISM weekly job starts email also sent');
          }
        } catch (err) {
          toast.error('Email failed: ' + (err?.message || 'Unknown error'));
        } finally {
          setSending(null);
        }
      },
    },
    {
      key: 'ism',
      label: 'Send Email to ISM',
      icon: Mail,
      disabled: ismRecipients.length === 0,
      tooltip: ismRecipients.length === 0 ? 'No ISM recipients configured in Settings' : null,
      send: async () => {
        if (ismRecipients.length === 0) { toast.error('No ISM recipients configured. Add them in Settings → Notifications.'); return; }
        setSending('ism');
        try {
          const [weekStart, weekEnd] = startDate ? getWeekRange(startDate) : [new Date(), new Date()];
          const weekQuotes = allQuotes.filter(q => {
            const qDates = q.trade_start_dates || {};
            const qAllDates = Object.values(qDates).filter(v => v).map(v => (typeof v === 'object' && v.date ? v.date : v));
            return qAllDates.some(d => {
              const dt = new Date(d + 'T12:00:00');
              return dt >= weekStart && dt <= weekEnd;
            });
          });
          const weekLabel = `${format(weekStart, 'MMM d')} – ${format(weekEnd, 'MMM d, yyyy')}`;
          for (const recipient of ismRecipients) {
            await base44.integrations.Core.SendEmail({
              to: recipient,
              subject: `Weekly Job Starts — ${weekLabel}`,
              body: buildIsmEmailBody(weekQuotes.length > 0 ? weekQuotes : [quote], weekLabel),
            });
          }
          toast.success(`ISM weekly job starts email sent to ${ismRecipients.length} recipient(s)`);
        } catch (err) {
          toast.error('Failed to send ISM email: ' + (err?.message || 'Unknown error'));
        } finally {
          setSending(null);
        }
      },
    },
    {
      key: 'notes',
      label: `Notes${existingNotes.length > 0 ? ` (${existingNotes.length})` : ''}`,
      icon: StickyNote,
      isNotes: true,
      send: () => setNotesOpen(true),
    },
  ];

  const anyCallDone = tentativeDone || confirmedDone;
  const isAnySending = !!sending;
  const actionsByKey = Object.fromEntries(actions.map(a => [a.key, a]));

  return (
    <>
      {/* Assign PM Dialog */}
      <Dialog open={pmDialogOpen} onOpenChange={setPmDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <HardHat className="w-4 h-4" />
              Assign Project Manager — {quote.customer_name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            {quote.project_manager_name && (
              <p className="text-xs text-muted-foreground">Currently: <span className="font-medium text-foreground">{quote.project_manager_name}</span></p>
            )}
            <select
              className="w-full text-sm border border-input rounded px-3 py-2 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
              value={selectedPmId}
              onChange={e => setSelectedPmId(e.target.value)}
            >
              <option value="">— Select Project Manager —</option>
              {pmUsers.map(u => (
                <option key={u.id} value={u.id}>{u.full_name || u.email} ({u.role})</option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPmDialogOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={!selectedPmId || assigningPm} onClick={handleAssignPm}>
              {assigningPm ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              Assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={notesOpen} onOpenChange={setNotesOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <StickyNote className="w-4 h-4" />
              Scheduling Notes — {quote.customer_name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex flex-col gap-2">
              <Textarea
                value={noteText}
                onChange={e => setNoteText(e.target.value)}
                placeholder="Add a scheduling note..."
                className="text-sm resize-none"
                rows={3}
              />
              <Button size="sm" className="self-end gap-1.5" onClick={saveNote} disabled={!noteText.trim() || savingNote}>
                {savingNote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                Add Note
              </Button>
            </div>
            {existingNotes.length === 0 ? (
              <p className="text-sm text-muted-foreground italic text-center py-4">No notes yet.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {existingNotes.map((note, idx) => (
                  <div key={idx} className="flex gap-2 p-3 rounded-lg border bg-muted/20 group">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm whitespace-pre-wrap">{note.text}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {note.author} · {note.timestamp ? format(new Date(note.timestamp), 'MMM d, yyyy · h:mm a') : ''}
                      </p>
                    </div>
                    <button onClick={() => deleteNote(idx)} className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive shrink-0">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {/* Send Scope Dialog — original scope documents dialog */}
      <SendScopeDialog
        open={sendScopeOpen}
        onOpenChange={(open) => { setSendScopeOpen(open); if (!open) { setScopeEmail(''); setScopeMessage(''); } }}
        trade={scopeTrade}
        quoteId={quote.id}
        quoteNumber={quote.quote_number}
        contractors={contractors}
        priceMode={activeScopeOption.priceMode}
        hideMgmtFeeFromItems={activeScopeOption.hideMgmtFee ?? false}
        attachQuotePdf={false}
        showLineAmounts={activeScopeOption.showLineAmounts ?? false}
        showTotals={activeScopeOption.showTotals}
        versionOptions={SEND_OPTIONS}
        selectedVersion={scopeVersion}
        onVersionChange={setScopeVersion}
        getScopeHtml={() => buildTradeScopeHtml(quote, getTradeItems(scopeServices, scopeLineItems, scopeTrade), scopeTrade, {
          showPrices: activeScopeOption.priceMode === 'full',
          showMgmtFeeOnly: activeScopeOption.priceMode === 'mgmt_only',
          showLineAmounts: activeScopeOption.showLineAmounts ?? false,
          showTotals: activeScopeOption.showTotals,
          hideMgmtFeeFromItems: activeScopeOption.hideMgmtFee ?? false,
          mgmtFeeEnabled: quote.management_fee_enabled,
        })}
        getExtraScopeHtml={(extraTrade, modeCfg) => {
          const items = getTradeItems(scopeServices, scopeLineItems, extraTrade);
          return buildTradeScopeHtml(quote, items, extraTrade, {
            showPrices: modeCfg.priceMode === 'full',
            showMgmtFeeOnly: modeCfg.priceMode === 'mgmt_only',
            showLineAmounts: modeCfg.showLineAmounts,
            showTotals: modeCfg.showTotals,
            hideMgmtFeeFromItems: activeScopeOption.hideMgmtFee ?? false,
            mgmtFeeEnabled: quote.management_fee_enabled,
          });
        }}
        onSent={({ toEmail }) => {
          markScopeTradeSent(scopeTrade, activeScopeOption.label, toEmail);
          setScopeEmail('');
        }}
      />

      {variant === 'stepper' ? (
        <SchedulingProgressStepper
          actions={actions}
          sending={sending}
          readOnly={readOnly}
          overrideMode={overrideMode}
          setOverrideMode={(v) => { setOverrideMode(v); toast.info(v ? 'Override enabled — prerequisite locks bypassed.' : 'Override disabled.'); }}
          canOverride={canOverride}
          criticalGate={criticalGate}
          actionTimestamps={actionTimestamps}
          scopeTrades={{
            expectedTrades,
            sentTrades,
            sentVersions,
            overrideActive,
            onTradeClick: (trade, isSent) => {
              if (overrideActive) { toggleScopeTradeSentOverride(trade, !isSent); return; }
              setScopeTrade(trade);
              setSendScopeOpen(true);
            },
          }}
          notes={{ count: existingNotes.length, onOpen: () => setNotesOpen(true) }}
          ism={{
            disabled: ismRecipients.length === 0,
            tooltip: ismRecipients.length === 0 ? 'No ISM recipients configured in Settings' : null,
            onSend: () => actionsByKey.ism?.send?.(),
          }}
        />
      ) : (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            title={!criticalGate.gatesMet && !overrideActive ? criticalGate.reason : undefined}
            className={`h-7 px-2 gap-1 text-xs font-medium ${!criticalGate.gatesMet && !overrideActive ? 'border-amber-300 text-amber-700 bg-amber-50' : overrideActive ? 'border-amber-400 text-amber-700 bg-amber-50' : anyCallDone ? 'border-teal-300 text-teal-700 bg-teal-50' : ''}`}
            disabled={isAnySending}
          >
            {isAnySending
              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
              : !criticalGate.gatesMet && !overrideActive
                ? <Lock className="w-3.5 h-3.5 text-amber-600" />
                : <CheckCircle2 className={`w-3.5 h-3.5 ${anyCallDone ? 'text-teal-600' : ''}`} />}
            {!compact && (overrideActive ? 'Override' : 'Actions')}
            <ChevronDown className="w-3 h-3 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-xs text-muted-foreground">Scheduling Actions</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {actions.map(action => {
            const isLocked = !overrideActive && (!!action.lockedBy || !criticalGate.gatesMet);
            const Icon = action.isLocked
              ? Lock
              : action.isCall
                ? (action.done ? CheckCircle2 : Circle)
                : action.icon;
            return (
              <DropdownMenuItem
                key={action.key}
                disabled={action.disabled || isLocked || sending === action.key}
                onClick={isLocked ? undefined : action.send}
                className={`text-xs flex items-start gap-2 cursor-pointer h-auto py-2 ${isLocked ? 'opacity-50' : ''} ${action.isCall && action.done ? 'bg-teal-50/60' : action.sent ? 'bg-emerald-50/50' : action.done && !action.isCall ? 'bg-teal-50/40' : ''}`}
                title={isLocked ? (!criticalGate.gatesMet ? criticalGate.reason : action.lockedBy) : action.tooltip}
              >
                {sending === action.key
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  : isLocked
                    ? <Lock className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                    : <Icon className={`w-3.5 h-3.5 shrink-0 ${action.isCall ? (action.done ? 'text-teal-600' : 'text-muted-foreground') : action.done ? 'text-teal-600' : action.sent ? 'text-emerald-600' : 'text-muted-foreground'}`} />}
                {action.key === 'send_scope' ? (
                  <div className="flex-1 min-w-0">
                    <span className="font-medium">{action.label}</span>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {expectedTrades.length === 0 ? (
                        <span className="text-[10px] text-muted-foreground">No trade scope items</span>
                      ) : expectedTrades.map(t => {
                        const isSent = sentTrades.includes(t);
                        const sentList = (() => {
                          const raw = sentVersions[t];
                          if (Array.isArray(raw)) return raw;
                          if (raw) return [raw];
                          return [];
                        })();
                        const latest = sentList[sentList.length - 1];
                        const multi = sentList.length > 1;
                        return (
                          <button
                            key={t}
                            type="button"
                            disabled={isLocked}
                            title={overrideActive
                              ? (isSent ? `Override: click to unmark ${t} scope as sent` : `Override: click to mark ${t} scope as sent (no email)`)
                              : (isSent && sentList.length ? sentList.map((s, i) => `#${i + 1} ${s.option || 'Sent'}${s.sent_to ? ' → ' + s.sent_to : ''}${s.sent_at ? ' · ' + new Date(s.sent_at).toLocaleString() : ''}`).join('\n') : `Send ${t} scope`)}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isLocked) return;
                              // Override mode: toggle the sent check directly without emailing.
                              if (overrideActive) {
                                toggleScopeTradeSentOverride(t, !isSent);
                                return;
                              }
                              setScopeTrade(t);
                              setSendScopeOpen(true);
                            }}
                            className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors disabled:opacity-50 flex flex-col items-start leading-tight ${isSent ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`}
                          >
                            <span className="flex items-center gap-1">
                              {isSent ? '✓ ' : ''}{t}
                              {multi && <span className="px-1 rounded-full bg-emerald-600 text-white text-[9px] leading-none">{sentList.length}×</span>}
                            </span>
                            {isSent && latest && (
                              <span className="text-[9px] font-normal opacity-80">
                                {(() => {
                                  const seen = [];
                                  sentList.forEach(s => { const o = s.option || 'Sent'; if (!seen.includes(o)) seen.push(o); });
                                  return `${seen.join(' + ')}${latest.sent_at ? ' · ' + new Date(latest.sent_at).toLocaleDateString() : ''}`;
                                })()}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                <div className="flex-1 min-w-0">
                  <span className={action.isCall && action.done ? 'line-through text-muted-foreground' : action.sent ? 'line-through text-muted-foreground' : action.isCall ? 'font-medium' : 'font-medium'}>
                    {action.label}
                  </span>
                  {action.key === 'confirmed' && startDate && (
                    <span className="block text-[10px] text-muted-foreground mt-0.5">Start: {startDateStr}</span>
                  )}
                </div>
                )}
                {isLocked && (
                  <span className="ml-auto text-xs px-1.5 py-0.5 rounded text-amber-700 bg-amber-100">Locked</span>
                )}
                {!isLocked && action.isCall && (
                  <div className="ml-auto flex flex-col items-end gap-0.5 shrink-0 min-w-0">
                    <span className={`text-xs px-1.5 py-0.5 rounded whitespace-nowrap ${action.done ? 'text-teal-700 bg-teal-100' : 'text-muted-foreground bg-muted'}`}>
                      {action.done ? 'Done ✓' : 'Action'}
                    </span>
                    {action.done && actionTimestamps[action.key]?.at && (
                      <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                        {format(new Date(actionTimestamps[action.key].at), 'MMM d, h:mm a')}
                        {actionTimestamps[action.key].by ? ` · ${actionTimestamps[action.key].by.split('@')[0]}` : ''}
                      </span>
                    )}
                  </div>
                )}
                {!isLocked && !action.isCall && action.done && action.key === 'assign_pm' && (
                  <span className="ml-auto text-xs px-1.5 py-0.5 rounded text-teal-700 bg-teal-100">Assigned ✓</span>
                )}
                {!isLocked && action.key === 'send_scope' && action.done && (
                  <span className="ml-auto text-xs px-1.5 py-0.5 rounded text-teal-700 bg-teal-100">Done ✓</span>
                )}
                {!isLocked && action.sent && !action.isCall && action.key !== 'assign_pm' && !(action.key === 'send_scope' && action.done) && (
                  <span className="ml-auto text-xs px-1.5 py-0.5 rounded text-emerald-700 bg-emerald-100">Sent ✓</span>
                )}
                {!isLocked && action.disabled && !action.sent && <span className="ml-auto text-muted-foreground/50 text-xs">No email</span>}
              </DropdownMenuItem>
            );
          })}
          {canOverride && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={(e) => e.preventDefault()}
                className="text-xs flex items-center gap-2 h-auto py-2 bg-amber-50/60"
              >
                <Switch
                  checked={overrideMode}
                  onCheckedChange={(v) => {
                    setOverrideMode(v);
                    toast.info(v ? 'Override enabled — prerequisite locks bypassed.' : 'Override disabled.');
                  }}
                  className="scale-90"
                />
                <div className="flex-1 min-w-0">
                  <span className="font-medium text-amber-800">Override Locks</span>
                  <span className="block text-[10px] text-amber-700/80">Bypass prerequisite gates (admin/scheduling)</span>
                </div>
                {overrideMode && <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded text-amber-800 bg-amber-200">ON</span>}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      )}
    </>
  );
}