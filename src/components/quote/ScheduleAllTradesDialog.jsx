import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CalendarDays, Loader2, Bell, Package, UserCheck, Trash2, Send, CheckCircle, CalendarPlus, EyeOff, ChevronDown, ChevronRight, Eye } from 'lucide-react';
import ScheduleScopePreview from '@/components/quote/ScheduleScopePreview';
import { base44 } from '@/api/base44Client';
import ScheduleTemplateGenerator from '@/components/scheduling/ScheduleTemplateGenerator';
import { toast } from 'sonner';
import { format, subDays } from 'date-fns';
import { isBlockedDate, getBlockedReason } from '@/lib/canadianHolidays';
import { schedulingErrorMessage } from '@/lib/schedulingGates';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import { getItemTrade } from '@/lib/getScopeDesc';
import RichMessageEditor from '@/components/ui/RichMessageEditor';
import { useAllUsers } from '@/lib/useAllUsers';

const SCOPE_VERSIONS = [
  { label: 'Totals & Mgmt Fee', showPrices: true, showLineAmounts: true, showTotals: true, showMgmtFeeOnly: false, hideMgmtFeeFromItems: false },
  { label: 'Totals Only',       showPrices: true, showLineAmounts: false, showTotals: true, showMgmtFeeOnly: false, hideMgmtFeeFromItems: true },
  { label: 'Mgmt Fee Only',     showPrices: false, showLineAmounts: false, showTotals: true, showMgmtFeeOnly: true,  hideMgmtFeeFromItems: false },
  { label: 'No Pricing',        showPrices: false, showLineAmounts: false, showTotals: false, showMgmtFeeOnly: false, hideMgmtFeeFromItems: false },
  { label: 'All Options',       all: true },
];

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC', 'Rebuild', 'Plumbing Finish', 'Electrical Finish', 'Garbage Pickup'];

const TRADE_COLORS = {
  Labour:             { bg: 'bg-red-50',     text: 'text-red-700',     border: 'border-red-200' },
  Plumbing:           { bg: 'bg-violet-50',  text: 'text-violet-700',  border: 'border-violet-200' },
  Electrical:         { bg: 'bg-orange-50',  text: 'text-orange-700',  border: 'border-orange-200' },
  HVAC:               { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  Rebuild:            { bg: 'bg-amber-50',   text: 'text-amber-700',   border: 'border-amber-200' },
  'Plumbing Finish':  { bg: 'bg-sky-50',     text: 'text-sky-700',     border: 'border-sky-200' },
  'Electrical Finish':{ bg: 'bg-yellow-50',  text: 'text-yellow-700',  border: 'border-yellow-200' },
  'Garbage Pickup':   { bg: 'bg-rose-50',    text: 'text-rose-700',    border: 'border-rose-200' },
};

export default function ScheduleAllTradesDialog({ open, onOpenChange, quote, suggestedDate, onSaved }) {
  const queryClient = useQueryClient();
  const [tradeDates, setTradeDates] = useState({});
  const [tradeTimes, setTradeTimes] = useState({});
  const [dateType, setDateType] = useState('tentative');
  const [saving, setSaving] = useState(false);
  const [selectedTrades, setSelectedTrades] = useState(['Labour']);
  const [contractorAssignments, setContractorAssignments] = useState({});
  // Per-trade installer picked from the chosen subcontractor's installers.
  // Persisted to quote.job_installers at scope-send time ("attach when sending").
  const [installerAssignments, setInstallerAssignments] = useState({});
  const [tradeDurations, setTradeDurations] = useState({});
  const [sendingScopeFor, setSendingScopeFor] = useState(null);
  const [scopesSent, setScopesSent] = useState({});
  // Scope version selected per trade (defaults to first version)
  const [scopeVersions, setScopeVersions] = useState({});
  // Per-trade extras
  const [includeGeneralLabour, setIncludeGeneralLabour] = useState({});
  const [hideLineAmounts, setHideLineAmounts] = useState({});
  // Per-trade toggle to include normally-hidden-from-subcontractor line items
  // in the scope document sent from this dialog.
  const [includeHidden, setIncludeHidden] = useState({});
  // Which trade cards have their hidden-items list expanded.
  const [expandedHidden, setExpandedHidden] = useState({});
  // Standalone "Send hidden items to any subcontractor" action: the chosen
  // subcontractor name + sending state. Lets scheduling send just the hidden
  // line items to any active subcontractor, regardless of trade assignment.
  const [hiddenSubName, setHiddenSubName] = useState('');
  const [sendingHiddenScope, setSendingHiddenScope] = useState(false);
  // Per-trade scope preview ("Preview" button in the Send Scopes section).
  // `previewTrade` holds the trade name being previewed; the preview modal
  // renders the built scope HTML with Back / Print / Send actions.
  const [previewTrade, setPreviewTrade] = useState(null);
  const [previewHtml, setPreviewHtml] = useState('');
  // Per-trade manual email + CC overrides for the Send Scopes section.
  const [manualEmails, setManualEmails] = useState({});
  const [ccEmails, setCcEmails] = useState({});
  // Per-trade rich-text message included in the scope email body.
  const [tradeMessages, setTradeMessages] = useState({});

  const { data: contractors = [] } = useQuery({
    queryKey: ['subcontractors-schedule-dialog'],
    queryFn: () => base44.entities.Subcontractor.list(null, 500),
    enabled: open,
    staleTime: 60000,
  });

  const { data: serviceLineItems = [] } = useQuery({
    queryKey: ['service-line-items-schedule', quote?.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote?.id && open,
  });

  // Active subcontractors only (excludes inactive + branch records). Mirrors the
  // Scheduling > Subcontractors tab filtering so the picker shows the same list.
  const activeContractors = contractors.filter(c => c.is_active !== false && !c.parent_subcontractor_id);

  // Project Managers — used by the "Assign Territory Project Manager" field.
  // Loaded through the service-role listAllUsers helper (via useAllUsers) so
  // the scheduling role — whose direct User.filter is clipped by RLS to only
  // their own record — can still see and assign every PM in the directory.
  const { data: allUsers = [] } = useAllUsers(null, { enabled: open });
  const projectManagers = useMemo(
    () => allUsers.filter((u) => u.role === 'project_manager'),
    [allUsers]
  );
  const [pmEmail, setPmEmail] = useState(quote?.project_manager_email || '');

  // Sync the PM field with the quote whenever the dialog opens (the component
  // stays mounted across opens, so re-seed the value for the current quote).
  useEffect(() => {
    if (open) setPmEmail(quote?.project_manager_email || '');
  }, [open, quote?.project_manager_email]);

  // Seed the per-trade contractor dropdowns with the quote's existing
  // trade_contractors assignments so previously-saved subcontractors reappear.
  useEffect(() => {
    if (open && quote?.trade_contractors) {
      setContractorAssignments({ ...(quote.trade_contractors || {}) });
    }
  }, [open, quote?.trade_contractors]);

  // Seed the per-trade installer pickers from the quote's saved job_installers
  // map so a previously-attached installer reappears when the dialog reopens.
  useEffect(() => {
    if (open && quote?.job_installers) {
      setInstallerAssignments({ ...(quote.job_installers || {}) });
    }
  }, [open, quote?.job_installers]);

  // Also seed from contractors already assigned on each trade's service line
  // items (set from the Scope Documents trade cards) so the picker reflects the
  // real assignment even when trade_contractors was never persisted.
  useEffect(() => {
    if (!open || !serviceLineItems.length) return;
    setContractorAssignments(prev => {
      const next = { ...prev };
      TRADES.forEach(trade => {
        if (next[trade]) return;
        const match = serviceLineItems.find(s => {
          const cat = s.service_type || s.category || '';
          const belongs = cat === trade || (trade === 'Labour' && !['Plumbing', 'Electrical', 'HVAC'].includes(cat));
          return belongs && s.assigned_contractor_name;
        });
        if (match?.assigned_contractor_name) next[trade] = match.assigned_contractor_name;
      });
      return next;
    });
  }, [open, serviceLineItems]);

  // Re-hydrate the previously-booked schedule (trades, dates, times, durations,
  // date type) from the quote's saved trade_start_dates so reopening the dialog
  // keeps the data the user already booked instead of resetting it.
  useEffect(() => {
    if (!open || !quote?.trade_start_dates) return;
    const saved = quote.trade_start_dates;
    const tradeKeys = Object.keys(saved).filter(k => {
      const v = saved[k];
      return v && (typeof v === 'object' ? !!v.date : !!v);
    });
    if (tradeKeys.length === 0) return;

    const newDates = {};
    const newTimes = {};
    const newDurations = {};
    let firstType = dateType;
    tradeKeys.forEach(k => {
      const v = saved[k];
      const isObj = typeof v === 'object';
      newDates[k] = isObj ? v.date : v;
      if (isObj && v.time) newTimes[k] = v.time;
      if (isObj && v.duration_days) newDurations[k] = v.duration_days;
      if (isObj && v.type && (v.type === 'tentative' || v.type === 'confirmed')) {
        firstType = v.type;
      }
    });
    setSelectedTrades(tradeKeys);
    setTradeDates(newDates);
    setTradeTimes(newTimes);
    setTradeDurations(newDurations);
    setDateType(firstType);
  }, [open, quote?.trade_start_dates]);

  // Resolve the contractor for a trade from the dialog's local assignments
  // (seeded on open from the quote's trade_contractors + each trade's service
  // line items, and editable via the per-trade subcontractor picker below).
  const getTradeContractor = (trade) => contractorAssignments[trade] || '';

  const toggleTrade = (trade) => {
    setSelectedTrades(prev => prev.includes(trade) ? prev.filter(t => t !== trade) : [...prev, trade]);
  };

  const handleContractorChange = (trade, contractorName) => {
    setContractorAssignments(prev => ({
      ...prev,
      [trade]: contractorName || null,
    }));
    // Installers belong to the subcontractor — clearing the trade's installer
    // when the subcontractor changes keeps the picker in sync.
    setInstallerAssignments(prev => {
      if (!prev[trade]) return prev;
      const next = { ...prev };
      delete next[trade];
      return next;
    });
  };

  const handleInstallerChange = (trade, installerName) => {
    setInstallerAssignments(prev => ({
      ...prev,
      [trade]: installerName || null,
    }));
  };

  // Resolve the installers available for a chosen subcontractor: prefer the
  // `installers` array, falling back to the legacy single primary installer.
  const getContractorInstallers = (contractorObj) => {
    if (!contractorObj) return [];
    const list = Array.isArray(contractorObj.installers) && contractorObj.installers.length
      ? contractorObj.installers.filter(i => i && i.name)
      : [];
    if (contractorObj.installer_name && !list.some(i => i.name === contractorObj.installer_name)) {
      list.unshift({ name: contractorObj.installer_name, trade: contractorObj.installer_trade, email: contractorObj.installer_email, phone: contractorObj.installer_phone });
    }
    return list;
  };

  const handleTradeDate = (trade, date) => {
    setTradeDates(prev => ({ ...prev, [trade]: date }));
  };

  // For the Labour trade (first selected), use for material order date hint
  const firstTradeDate = tradeDates[selectedTrades[0]] || '';
  const materialOrderDate = firstTradeDate
    ? format(subDays(new Date(firstTradeDate + 'T12:00:00'), 3), 'MMMM d, yyyy')
    : null;

  // Earliest selected trade date — used to anchor a generated construction schedule
  const earliestSelectedDate = selectedTrades.map(t => tradeDates[t]).filter(Boolean).sort()[0] || '';
  const generateStart = earliestSelectedDate || suggestedDate || '';

  const handleSave = async () => {
    if (selectedTrades.length === 0) {
      toast.error('Please select at least one trade');
      return;
    }
    const missingDate = selectedTrades.find(t => !tradeDates[t]);
    if (missingDate) {
      toast.error(`Please set a start date for ${missingDate}`);
      return;
    }
    const blockedTrade = selectedTrades.find(t => isBlockedDate(tradeDates[t]));
    if (blockedTrade) {
      toast.error(`${blockedTrade}: ${getBlockedReason(tradeDates[blockedTrade])}`);
      return;
    }
    setSaving(true);
    try {
      const existing = quote?.trade_start_dates || {};
      const newDates = { ...existing };
      selectedTrades.forEach(t => {
        newDates[t] = { date: tradeDates[t], type: dateType, ...(tradeTimes[t] ? { time: tradeTimes[t] } : {}), ...(tradeDurations[t] ? { duration_days: tradeDurations[t] } : {}) };
      });

      // Auto-check the appropriate scheduling action checkbox
      const scheduleFlags = {};
      if (dateType === 'tentative') scheduleFlags.called_tentative_start = true;
      if (dateType === 'confirmed') scheduleFlags.called_confirmed_start = true;

      // Mirror the Labour start date into the job-level "Job Start Date" field
      // so scheduling doesn't have to set it separately in the job drawer.
      const updatePayload = { trade_start_dates: newDates, ...scheduleFlags };
      if (selectedTrades.includes('Labour') && tradeDates['Labour']) {
        updatePayload.job_start_date = tradeDates['Labour'];
      }

      // Assign Project Manager if one was chosen in this panel — marks off the
      // "Project Manager Assigned" scheduling action item automatically.
      const chosenPM = projectManagers.find(u => u.email === pmEmail);
      if (chosenPM) {
        updatePayload.project_manager_name = chosenPM.full_name || chosenPM.email;
        updatePayload.project_manager_email = chosenPM.email;
      }

      // Persist subcontractor assignments to the quote-level trade_contractors map
      // so the scheduling actions menu (contractor acceptance, ISM, etc.) reflects
      // contractors assigned here, not just the service-line-item assignments.
      const newTradeContractors = { ...(quote?.trade_contractors || {}) };
      selectedTrades.forEach(t => {
        const name = contractorAssignments[t];
        if (name) {
          newTradeContractors[t] = name;
        } else {
          delete newTradeContractors[t];
        }
      });
      if (Object.keys(contractorAssignments).length > 0) {
        updatePayload.trade_contractors = newTradeContractors;
      }

      await base44.functions.invoke('updateSchedulingStep', { quote_id: quote.id, fields: updatePayload });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      queryClient.invalidateQueries({ queryKey: ['checklist-quotes'] });

      // Assign contractors to service line items for each selected trade
      const contractorUpdates = [];
      for (const trade of selectedTrades) {
        const contractorName = contractorAssignments[trade];
        if (contractorName) {
          const services = await base44.entities.ServiceLineItem.filter({ quote_id: quote.id });
          const tradeServices = services.filter(s => {
            const cat = s.service_type || s.category || '';
            return cat === trade || (trade === 'Labour' && !['Plumbing', 'Electrical', 'HVAC'].includes(cat));
          });
          for (const service of tradeServices) {
            contractorUpdates.push(
              base44.entities.ServiceLineItem.update(service.id, {
                assigned_contractor_name: contractorName,
                assigned_contractor_trade: trade,
              })
            );
          }
        }
      }
      if (contractorUpdates.length > 0) {
        await Promise.all(contractorUpdates);
      }

      // Notify for each selected trade with its own date
      await Promise.all(selectedTrades.map(trade =>
        base44.functions.invoke('notifyTradeScheduled', {
          quoteId: quote.id,
          trade,
          startDate: tradeDates[trade],
          dateType,
        })
      ));

      const label = dateType === 'tentative' ? 'tentative' : 'confirmed';
      const tradeLabel = selectedTrades.length === 4 ? 'All trades' : selectedTrades.join(', ');
      const assignedCount = Object.values(contractorAssignments).filter(Boolean).length;
      let successMsg = `${tradeLabel} ${label} start dates saved`;
      if (assignedCount > 0) {
        successMsg += ` • ${assignedCount} contractor${assignedCount !== 1 ? 's' : ''} assigned`;
      }
      if (chosenPM) {
        successMsg += ` • PM ${chosenPM.full_name || chosenPM.email} assigned`;
      }
      toast.success(successMsg);
      onSaved?.(newDates);

      // Use the first trade's date for the tentative customer email
      const firstDate = tradeDates[selectedTrades[0]];
      if (dateType === 'tentative' && quote?.customer_email) {
        const startDateStr = format(new Date(firstDate + 'T12:00:00'), 'MMMM d, yyyy');
        // "We will contact you" date is the Thursday of the week prior to the tentative start
        const contactDateStr = format(subDays(new Date(firstDate + 'T12:00:00'), 7), 'MMMM d, yyyy');
        try {
          await base44.integrations.Core.SendEmail({
            to: quote.customer_email,
            subject: `Tentative Start Date — Your ${quote.renovation_type || 'Renovation'} Project (${quote.quote_number || ''})`,
            body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#222;line-height:1.6;">
<p>Hello ${quote.customer_name},</p>
<p>We have you as a tentative start for the week of <strong>${startDateStr}</strong>.</p>
<p>TriCoast Renovations will confirm your start date the week before your tentative start date. We will be contacting you Thursday <strong>${contactDateStr}</strong>, to confirm exactly which day the week we will be starting.</p>
<p>Your salesperson will email you the below renovation package with all details and selected materials for your project — please review and share your feedback and/or approval in a timely manner.</p>
<p><strong>Package includes:</strong></p>
<ol style="padding-left:20px;"><li>Final Project Scope</li><li>Material List</li><li>Drawings</li></ol>
<p><em>If you have already reviewed and approved the above listed items with your salesperson, please disregard this portion of the email.</em></p>
<h3 style="color:#333;margin-top:20px;">Customer Home Guideline:</h3>
<ul style="padding-left:20px;">
  <li>If possible, please empty the room being renovated of its contents prior to the start date of your project.</li>
  <li>Please remove any paintings/mirrors/pictures from any opposite walls as well as hallways prior to your start date and for the duration of your project.</li>
  <li>Animals must be kept in a separate room or a blocked off area away from contractors.</li>
</ul>
<h3 style="color:#333;margin-top:20px;">Installation Service:</h3>
<ul style="padding-left:20px;">
  <li>A project manager along with our installer will arrive between <strong>9:00 AM – 10:00 AM</strong>.</li>
  <li>On the first day of your project, a TriCoast project manager will provide you with their contact information and review the scope of work with you.</li>
  <li>Day 1–2 will be the loudest due to demolition. Please notify other parties as necessary.</li>
  <li>Installers will work from around <strong>9:00 AM – 4:00 PM, Monday – Friday</strong>.</li>
  <li>Please note that your project manager will be installing a lockbox on start date. Kindly ensure that you have an extra key available at that time.</li>
</ul>
<p><em>NOTE: If you are in a condominium, not all the above may apply.</em></p>
<h3 style="color:#333;margin-top:20px;">Washroom Access</h3>
<p>During the period of work on your home, we will require a functional bathroom for our contractors to access and use.</p>
<ul style="padding-left:20px;">
  <li><strong>No Fee:</strong> If you live in a condo, you can contact your property management to ensure that our contractors have access to the public washroom on your condo property.</li>
  <li><strong>Fee: $395.00.</strong> If you live in either a condo or a home and do not offer access to a bathroom, we will charge a fee of $395.00 to cover the cost of either a porta potty rental or travel to the closest public washroom.</li>
</ul>
<p>Please contact your sales representative or project manager with any issues or concerns.</p>
<p>Thank you once again for the opportunity to work in your home.</p>
<br/>
<p style="color:#444;"><strong>TRICOAST RENOVATIONS LTD.</strong><br/>10 – 4 Abacus Road<br/>Brampton, ON L6T 5J6<br/>Tel: (905) 669-7298<br/>Email: admin@tricoastrenos.com<br/><a href="http://www.tricoastrenos.com" style="color:#e05c20;">www.tricoastrenos.com</a></p>
</div>`,
          });
          toast.success('Tentative start email sent to customer');
        } catch {
          toast.warning('Date saved, but tentative email failed to send');
        }
        onOpenChange(false);
      } else if (dateType === 'confirmed') {
        toast.success(`Confirmed start dates saved for ${selectedTrades.join(', ')}`);
        onOpenChange(false);
      } else {
        onOpenChange(false);
      }
    } catch (e) {
      toast.error(schedulingErrorMessage(e, 'Something went wrong'));
    }
    setSaving(false);
  };

  // Build the scope HTML for a trade given the current per-trade selections
  // (version, line-amount visibility, include hidden items, include general
  // labour). Shared by the Preview modal and the Send action so both render
  // the exact same document.
  // Per-trade selected scope versions (array of labels). Defaults to the first
  // version when nothing is stored so the dialog opens with a sensible pick,
  // but the user can unselect all and send General Labour alone.
  const getSelectedLabels = (trade) => {
    const sel = scopeVersions[trade];
    return Array.isArray(sel) ? sel : (sel ? [sel] : [SCOPE_VERSIONS[0].label]);
  };
  const toggleScopeVersion = (trade, label) => {
    setScopeVersions(prev => {
      const cur = Array.isArray(prev[trade]) ? prev[trade] : (prev[trade] ? [prev[trade]] : []);
      const next = cur.includes(label) ? cur.filter(l => l !== label) : [...cur, label];
      return { ...prev, [trade]: next };
    });
  };
  const versionLabelFor = (trade) => {
    const sel = getSelectedLabels(trade);
    if (sel.length === 0) return 'General Labour Only';
    if (sel.includes('All Options')) return 'All Options';
    return sel.join(', ');
  };

  const buildTradeScopeHtmlForTrade = (trade) => {
    const selectedLabels = getSelectedLabels(trade);
    const tradeItems = serviceLineItems.filter(s => {
      const cat = s.service_type || s.category || '';
      return cat === trade || (trade === 'Labour' && !['Plumbing', 'Electrical', 'HVAC'].includes(cat));
    });
    const contractorName = getTradeContractor(trade);
    const contractorObj = contractors.find(c => c.name === contractorName) ||
      activeContractors.find(con => con.name === contractorName);
    const forceHideLineAmounts = hideLineAmounts[trade] || false;

    const buildHtml = (v) => buildTradeScopeHtml(quote, tradeItems, trade, {
      showPrices: v.showPrices,
      showLineAmounts: forceHideLineAmounts ? false : v.showLineAmounts,
      showTotals: v.showTotals,
      showMgmtFeeOnly: v.showMgmtFeeOnly,
      hideMgmtFeeFromItems: v.hideMgmtFeeFromItems,
      mgmtFeeEnabled: quote?.management_fee_enabled || false,
      contractor: contractorObj || null,
      includeHidden: !!includeHidden[trade],
    });

    const versionsToBuild = selectedLabels.includes('All Options')
      ? SCOPE_VERSIONS.filter(v => !v.all)
      : SCOPE_VERSIONS.filter(v => !v.all && selectedLabels.includes(v.label));

    const tradeHtml = versionsToBuild.map(buildHtml).join('<div style="page-break-before:always"></div>');

    const generalLabourHtml = includeGeneralLabour[trade]
      ? (tradeHtml ? '<div style="page-break-before:always"></div>' : '') + buildGeneralLabourScopeHtml(quote, serviceLineItems, [])
      : '';

    return tradeHtml + generalLabourHtml;
  };

  const handlePreview = (trade) => {
    if (getSelectedLabels(trade).length === 0 && !includeGeneralLabour[trade]) {
      toast.error('Select at least one scope version or enable General Labour');
      return;
    }
    setPreviewHtml(buildTradeScopeHtmlForTrade(trade));
    setPreviewTrade(trade);
  };

  const handleSendScope = async (trade) => {
    const contractorName = getTradeContractor(trade);

    const contractorObj = contractors.find(c => c.name === contractorName) ||
      activeContractors.find(con => con.name === contractorName);
    const manualEmail = (manualEmails[trade] || '').trim();
    const ccEmail = (ccEmails[trade] || '').trim();
    const messageHtml = (tradeMessages[trade] || '').trim();
    const toEmail = manualEmail || contractorObj?.email || contractorObj?.contacts?.[0]?.email || '';
    if (!toEmail || !toEmail.includes('@')) {
      toast.error(manualEmail ? 'Enter a valid email address' : `No email found for ${contractorName}`);
      return;
    }
    if (getSelectedLabels(trade).length === 0 && !includeGeneralLabour[trade]) {
      toast.error('Select at least one scope version or enable General Labour');
      return;
    }

    const htmlContent = buildTradeScopeHtmlForTrade(trade);

    setSendingScopeFor(trade);
    try {
      // Attach the chosen installer to the job (quote.job_installers) at the
      // moment the scope is sent, so the subcontractor's assigned installer is
      // recorded against this trade.
      const installerName = installerAssignments[trade] || '';
      if (installerName) {
        const newJobInstallers = { ...(quote?.job_installers || {}) };
        newJobInstallers[trade] = installerName;
        await base44.functions.invoke('updateSchedulingStep', {
          quote_id: quote.id,
          fields: { job_installers: newJobInstallers },
        });
        queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      }

      await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade,
        toEmail,
        htmlContent,
        versionLabel: versionLabelFor(trade),
        ccEmails: ccEmail,
        message: messageHtml,
      });
      setScopesSent(prev => ({ ...prev, [trade]: toEmail }));
      const hiddenNote = includeHidden[trade] && serviceLineItems.filter(s => { const cat = s.service_type || s.category || ''; const belongs = cat === trade || (trade === 'Labour' && !['Plumbing','Electrical','HVAC'].includes(cat)); return belongs && s.is_hidden_from_subcontractor; }).length > 0 ? ' • incl. hidden items' : '';
      toast.success(`Scope sent to ${toEmail} (${trade})${installerName ? ` • Installer: ${installerName}` : ''}${hiddenNote}${ccEmail ? ` • CC: ${ccEmail}` : ''}`);
    } catch (e) {
      toast.error(`Failed to send scope for ${trade}`);
    }
    setSendingScopeFor(null);
  };

  // Standalone send: delivers ONLY the hidden-from-subcontractor line items
  // (across all trades) to any active subcontractor the scheduler picks,
  // regardless of that subcontractor's trade or the per-trade assignments.
  const handleSendHiddenItems = async () => {
    if (!hiddenSubName) return;
    const contractorObj = activeContractors.find(con => con.name === hiddenSubName) ||
      contractors.find(con => con.name === hiddenSubName);
    const toEmail = contractorObj?.email || contractorObj?.contacts?.[0]?.email || '';
    if (!toEmail) {
      toast.error(`No email found for ${hiddenSubName}`);
      return;
    }
    const allHidden = serviceLineItems.filter(s => s.is_hidden_from_subcontractor && s.line_item_name);
    if (allHidden.length === 0) {
      toast.error('No hidden line items to send');
      return;
    }
    // Group hidden items by their actual trade so each group keeps its trade
    // color, description, and per-trade scope pricing.
    const byTrade = {};
    allHidden.forEach(s => {
      const t = getItemTrade(s) || 'Labour';
      (byTrade[t] = byTrade[t] || []).push(s);
    });
    const htmlContent = Object.entries(byTrade).map(([trade, items]) =>
      buildTradeScopeHtml(quote, items, trade, {
        showPrices: true,
        showLineAmounts: true,
        showTotals: true,
        showMgmtFeeOnly: false,
        hideMgmtFeeFromItems: false,
        mgmtFeeEnabled: quote?.management_fee_enabled || false,
        contractor: contractorObj || null,
        includeHidden: true,
      })
    ).join('<div style="page-break-before:always"></div>');

    setSendingHiddenScope(true);
    try {
      await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade: 'Hidden Items',
        toEmail,
        htmlContent,
        versionLabel: 'Hidden Line Items',
      });
      toast.success(`Hidden items sent to ${hiddenSubName} (${allHidden.length} item${allHidden.length !== 1 ? 's' : ''})`);
      setHiddenSubName('');
    } catch (e) {
      toast.error('Failed to send hidden items');
    }
    setSendingHiddenScope(false);
  };

  const handleOpenChange = (val) => {
    if (!val) {
      setTradeDates({});
      setTradeTimes({});
      setDateType('tentative');
      setSelectedTrades(['Labour']);
      setContractorAssignments({});
      setInstallerAssignments({});
      setTradeDurations({});
      setScopesSent({});
      setScopeVersions({});
      setIncludeGeneralLabour({});
      setHideLineAmounts({});
      setIncludeHidden({});
      setExpandedHidden({});
      setHiddenSubName('');
      setSendingHiddenScope(false);
      setPmEmail('');
      setManualEmails({});
      setCcEmails({});
      setTradeMessages({});
    }
    onOpenChange(val);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <CalendarDays className="w-4 h-4 text-teal-600" />
            Schedule Job/Scopes
          </DialogTitle>
          {quote?.customer_name && (
            <p className="text-xs text-muted-foreground -mt-1">{quote.customer_name}{quote.quote_number ? ` · ${quote.quote_number}` : ''}</p>
          )}
        </DialogHeader>

        <div className="space-y-3 py-1 max-h-[68vh] overflow-y-auto pr-1 -mr-1">

          {/* Assign Territory Project Manager — marks off the "Project Manager Assigned" scheduling action item */}
          <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-teal-800 mb-2">
              <UserCheck className="w-4 h-4" />
              Assign Territory Project Manager
            </div>
            <Select
              value={pmEmail || 'none'}
              onValueChange={(val) => setPmEmail(val === 'none' ? '' : val)}
            >
              <SelectTrigger className="h-9 text-sm bg-white">
                <SelectValue placeholder={quote?.project_manager_name ? `${quote.project_manager_name} (assigned)` : 'Select a project manager'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— Unassigned —</SelectItem>
                {projectManagers.map(u => (
                  <SelectItem key={u.id} value={u.email}>{u.full_name || u.email}</SelectItem>
                ))}
                {projectManagers.length === 0 && (
                  <SelectItem disabled value="unavailable">No project managers available</SelectItem>
                )}
              </SelectContent>
            </Select>
            {quote?.project_manager_name && !pmEmail && (
              <p className="text-[11px] text-muted-foreground mt-1.5">
                Currently assigned: <strong>{quote.project_manager_name}</strong> — leave as "Unassigned" to keep, or pick a new PM to reassign.
              </p>
            )}
            {pmEmail && (
              <p className="text-[11px] text-teal-700 mt-1.5">
                Will assign <strong>{projectManagers.find(u => u.email === pmEmail)?.full_name || pmEmail}</strong> on save.
              </p>
            )}
          </div>

          {/* Panel 1 — Trades + date mode */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <CalendarDays className="w-4 h-4 text-muted-foreground" />
                Trades
              </div>
              <div className="flex rounded-md border border-input overflow-hidden text-[11px] font-medium">
                <button type="button" onClick={() => setDateType('tentative')}
                  className={`px-2.5 py-1 transition-colors ${dateType === 'tentative' ? 'bg-secondary text-secondary-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted/40'}`}>
                  Tentative
                </button>
                <button type="button" onClick={() => setDateType('confirmed')}
                  className={`px-2.5 py-1 border-l border-input transition-colors ${dateType === 'confirmed' ? 'bg-secondary text-secondary-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted/40'}`}>
                  Confirmed
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {TRADES.map(trade => {
                const c = TRADE_COLORS[trade];
                const active = selectedTrades.includes(trade);
                return (
                  <button
                    key={trade}
                    type="button"
                    onClick={() => toggleTrade(trade)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-all ${
                      active
                        ? `${c.bg} ${c.text} ${c.border} shadow-sm`
                        : 'bg-muted/20 text-muted-foreground border-border opacity-40 hover:opacity-70'
                    }`}
                  >
                    {trade}
                  </button>
                );
              })}
            </div>
            {selectedTrades.length > 0 && (
              <div className="mt-3 pt-3 border-t border-border/60 space-y-1.5">
                <Label className="text-[11px] text-muted-foreground block mb-1">
                  Per-trade start dates
                </Label>
                {selectedTrades.map(trade => {
                  const c = TRADE_COLORS[trade] || { bg: 'bg-slate-50', text: 'text-slate-700', border: 'border-slate-200' };
                  const blockedReason = getBlockedReason(tradeDates[trade]);
                  return (
                    <div key={trade}>
                      <div className="flex items-center gap-2">
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded shrink-0 w-28 truncate ${c.bg} ${c.text}`}>{trade}</span>
                        <Input
                          type="date"
                          value={tradeDates[trade] || ''}
                          onChange={e => handleTradeDate(trade, e.target.value)}
                          className={`h-8 text-xs flex-1 ${blockedReason ? 'border-red-400 text-red-700 focus-visible:ring-red-400' : ''}`}
                          min={format(new Date(), 'yyyy-MM-dd')}
                        />
                      </div>
                      {blockedReason && (
                        <p className="text-[10px] text-red-600 mt-0.5 ml-[7.5rem]">{blockedReason}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Panel 2 — Send Scopes */}
          {selectedTrades.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Send className="w-4 h-4 text-teal-600" />
                Send Scopes
              </div>
              <p className="text-[11px] text-muted-foreground -mt-1.5">
                Send scope documents to each trade's assigned subcontractor. Assign contractors in the scope panel first.
              </p>
              {selectedTrades.map(trade => {
                const c = TRADE_COLORS[trade] || { bg: 'bg-slate-50', text: 'text-slate-700' };
                const sent = scopesSent[trade];
                const contractorName = getTradeContractor(trade);
                const contractorObj = activeContractors.find(con => con.name === contractorName) ||
                  contractors.find(con => con.name === contractorName);
                const contractorEmail = contractorObj?.email || contractorObj?.contacts?.[0]?.email || '';
                const hasManualEmail = !!(manualEmails[trade] || '').trim();
                const hasRecipient = !!contractorName || hasManualEmail;
                const tradeScopeItems = serviceLineItems.filter(s => {
                  const cat = s.service_type || s.category || '';
                  return cat === trade || (trade === 'Labour' && !['Plumbing', 'Electrical', 'HVAC'].includes(cat));
                });
                const hiddenItems = tradeScopeItems.filter(s => s.is_hidden_from_subcontractor);
                const hiddenExpanded = !!expandedHidden[trade];
                return (
                  <div key={trade} className="rounded-lg border border-slate-200 bg-slate-50/50 overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-2 border-b border-border/50 gap-2">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded ${c.bg} ${c.text} shrink-0`}>{trade}</span>
                    </div>
                    <div className="px-3 py-2 border-b border-border/50">
                      <select
                        value={contractorName || 'none'}
                        onChange={(e) => handleContractorChange(trade, e.target.value === 'none' ? null : e.target.value)}
                        className="h-8 w-full text-xs border border-input rounded-md bg-white px-2 text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                      >
                        <option value="none">— No subcontractor —</option>
                        {activeContractors.map(con => (
                          <option key={con.name} value={con.name}>{con.name}</option>
                        ))}
                      </select>
                      {contractorEmail && <div className="text-[10px] text-muted-foreground/70 mt-1">→ {contractorEmail}</div>}
                      {contractorObj && (() => {
                        const installers = getContractorInstallers(contractorObj);
                        const selectedInstaller = installerAssignments[trade] || '';
                        const installerObj = installers.find(i => i.name === selectedInstaller);
                        if (installers.length === 0) {
                          return (
                            <div className="mt-2">
                              <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide mb-1">Installer</p>
                              <p className="text-[11px] text-muted-foreground/70 italic">No installers on file for {contractorObj.name}.</p>
                            </div>
                          );
                        }
                        return (
                          <div className="mt-2">
                            <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide mb-1">Installer</p>
                            <select
                              value={selectedInstaller || 'none'}
                              onChange={(e) => handleInstallerChange(trade, e.target.value === 'none' ? null : e.target.value)}
                              className="h-8 w-full text-xs border border-input rounded-md bg-white px-2 text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                            >
                              <option value="none">— No installer —</option>
                              {installers.map(inst => (
                                <option key={inst.name} value={inst.name}>
                                  {inst.name}{inst.trade ? ` (${inst.trade})` : ''}
                                </option>
                              ))}
                            </select>
                            {installerObj && (installerObj.email || installerObj.phone) && (
                              <div className="text-[10px] text-muted-foreground/70 mt-1">
                                {installerObj.email && <span>{installerObj.email}</span>}
                                {installerObj.email && installerObj.phone && <span> · </span>}
                                {installerObj.phone && <span>{installerObj.phone}</span>}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                      <div className="mt-2 space-y-1.5">
                        <div>
                          <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide mb-1">Email</p>
                          <Input
                            type="email"
                            placeholder={contractorEmail ? `Default: ${contractorEmail}` : 'recipient@example.com'}
                            value={manualEmails[trade] || ''}
                            onChange={e => setManualEmails(prev => ({ ...prev, [trade]: e.target.value }))}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide mb-1">CC</p>
                          <Input
                            type="text"
                            placeholder="cc@example.com, cc2@example.com"
                            value={ccEmails[trade] || ''}
                            onChange={e => setCcEmails(prev => ({ ...prev, [trade]: e.target.value }))}
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                      </div>
                      {sent && (
                      <div className="px-3 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center gap-2">
                        <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-emerald-800 truncate">Scope sent to {sent}</p>
                          <p className="text-[10px] text-emerald-700/80">{versionLabelFor(trade)}{(() => { const cc = (ccEmails[trade] || '').trim(); return cc ? ` · CC: ${cc}` : ''; })()}</p>
                        </div>
                      </div>
                      )}
                      {!sent && (
                        <div className="px-3 py-2 bg-muted/20 space-y-2">
                          <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide">Scope Versions (select one or more)</p>
                        <div className="grid grid-cols-2 gap-1">
                          {SCOPE_VERSIONS.map(v => {
                            const labels = getSelectedLabels(trade);
                            const checked = labels.includes(v.label);
                            return (
                              <label key={v.label} className="flex items-center gap-1.5 cursor-pointer">
                                <input type="checkbox" checked={checked} onChange={() => toggleScopeVersion(trade, v.label)} className="accent-teal-600 w-3 h-3" />
                                <span className={`text-[11px] ${checked ? 'text-teal-700 font-semibold' : 'text-muted-foreground'}`}>{v.label}</span>
                              </label>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap gap-3 pt-1 border-t border-border/40">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={!!includeGeneralLabour[trade]} onChange={e => setIncludeGeneralLabour(prev => ({ ...prev, [trade]: e.target.checked }))} className="accent-teal-600 w-3 h-3" />
                            <span className="text-[11px] text-muted-foreground">Include General Labour</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={!!hideLineAmounts[trade]} onChange={e => setHideLineAmounts(prev => ({ ...prev, [trade]: e.target.checked }))} className="accent-teal-600 w-3 h-3" />
                            <span className="text-[11px] text-muted-foreground">Line Amounts: Hidden</span>
                          </label>
                        </div>
                        {hiddenItems.length > 0 && (
                          <div className="pt-2 mt-2 border-t border-border/40">
                            <button
                              type="button"
                              onClick={() => setExpandedHidden(prev => ({ ...prev, [trade]: !prev[trade] }))}
                              className="flex items-center gap-1.5 text-[11px] font-medium text-amber-700 hover:text-amber-800"
                            >
                              {hiddenExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                              <EyeOff className="w-3 h-3" />
                              {hiddenItems.length} hidden from subcontractor
                            </button>
                            {hiddenExpanded && (
                              <ul className="mt-1.5 space-y-1 pl-5">
                                {hiddenItems.map(s => (
                                  <li key={s.id} className="text-[11px] text-muted-foreground leading-snug">
                                    {s.line_item_name}
                                  </li>
                                ))}
                              </ul>
                            )}
                            <label className="flex items-center gap-1.5 cursor-pointer mt-1.5">
                              <input
                                type="checkbox"
                                checked={!!includeHidden[trade]}
                                onChange={e => setIncludeHidden(prev => ({ ...prev, [trade]: e.target.checked }))}
                                className="accent-amber-600 w-3 h-3"
                              />
                              <span className="text-[11px] text-amber-700">
                                Include hidden items in this scope send
                              </span>
                            </label>
                          </div>
                        )}
                        <div className="pt-2 mt-2 border-t border-border/40">
                          <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide mb-1">Message (optional)</p>
                          <RichMessageEditor
                            value={tradeMessages[trade] || ''}
                            onChange={(html) => setTradeMessages(prev => ({ ...prev, [trade]: html }))}
                            placeholder="Add a note to include in the email body..."
                          />
                        </div>
                        <div className="flex gap-2 pt-2 mt-2 border-t border-border/40">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs gap-1.5 flex-1"
                            onClick={() => handlePreview(trade)}
                            disabled={getSelectedLabels(trade).length === 0 && !includeGeneralLabour[trade]}
                          >
                            <Eye className="w-3.5 h-3.5" /> Preview
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 text-xs gap-1.5 flex-1 bg-teal-600 hover:bg-teal-700 text-white border-0"
                            onClick={() => handleSendScope(trade)}
                            disabled={sendingScopeFor === trade || !hasRecipient || (getSelectedLabels(trade).length === 0 && !includeGeneralLabour[trade])}
                          >
                            {sendingScopeFor === trade ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                            {sendingScopeFor === trade ? 'Sending...' : 'Send Scope'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Standalone send — hidden line items to any subcontractor */}
          {(() => {
            const allHidden = serviceLineItems.filter(s => s.is_hidden_from_subcontractor && s.line_item_name);
            if (allHidden.length === 0) return null;
            const chosenObj = activeContractors.find(con => con.name === hiddenSubName) ||
              contractors.find(con => con.name === hiddenSubName);
            const chosenEmail = chosenObj?.email || chosenObj?.contacts?.[0]?.email || '';
            return (
              <div className="rounded-xl border border-amber-300 bg-amber-50/40 p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-amber-800">
                  <EyeOff className="w-4 h-4" />
                  Send Hidden Line Items
                </div>
                <p className="text-[11px] text-muted-foreground -mt-1">
                  Sends only the {allHidden.length} line item{allHidden.length !== 1 ? 's' : ''} hidden from subcontractors to any active subcontractor, regardless of trade assignment.
                </p>
                <select
                  value={hiddenSubName || 'none'}
                  onChange={(e) => setHiddenSubName(e.target.value === 'none' ? '' : e.target.value)}
                  className="h-9 w-full text-sm border border-input rounded-md bg-white px-2 text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="none">— Select a subcontractor —</option>
                  {activeContractors.map(con => (
                    <option key={con.name} value={con.name}>{con.name}</option>
                  ))}
                </select>
                {chosenEmail && <div className="text-[10px] text-muted-foreground/70">→ {chosenEmail}</div>}
                <Button
                  size="sm"
                  onClick={handleSendHiddenItems}
                  disabled={!hiddenSubName || sendingHiddenScope}
                  className="gap-2 bg-amber-600 hover:bg-amber-700 text-white border-0 w-full"
                >
                  {sendingHiddenScope ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  {sendingHiddenScope ? 'Sending...' : `Send ${allHidden.length} Hidden Item${allHidden.length !== 1 ? 's' : ''}`}
                </Button>
              </div>
            );
          })()}

          {/* Panel 3 — Build template + notices */}
          <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-teal-800">
              <CalendarPlus className="w-4 h-4" />
              Construction Schedule from Template
            </div>
            <p className="text-[11px] text-muted-foreground">
              {generateStart
                ? <>Builds the full task-by-task schedule starting <strong>{format(new Date(generateStart + 'T12:00:00'), 'MMM d, yyyy')}</strong>.</>
                : 'Pick a trade date above, then generate the full task-by-task build schedule.'}
            </p>
            <ScheduleTemplateGenerator quote={quote} startOverride={generateStart} onSaved={() => {}} />

            {suggestedDate && (
              <div className="flex items-center gap-2 text-[11px] bg-white/60 border border-teal-200 rounded-lg px-2.5 py-1.5 text-teal-700">
                <Package className="w-3.5 h-3.5 shrink-0" />
                Suggested from online material delivery date: <strong>{format(new Date(suggestedDate + 'T12:00:00'), 'MMM d, yyyy')}</strong>
              </div>
            )}

            {materialOrderDate && dateType === 'confirmed' && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1.5 text-xs">
                <div className="font-semibold text-amber-800 flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5" /> Notifications that will be sent:
                </div>
                <ul className="space-y-1 text-amber-700 pl-5 list-disc">
                  {selectedTrades.includes('Labour') && (
                    <li><strong>PO Orderer:</strong> Order materials by <strong>{materialOrderDate}</strong> (3 days before Labour start)</li>
                  )}
                  {selectedTrades.includes('Labour') && (
                    <li><strong>Finance:</strong> Verify 2nd payment for quote <strong>{quote?.quote_number}</strong></li>
                  )}
                </ul>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/5 sm:mr-auto"
            disabled={saving}
            onClick={async () => {
              if (!quote?.id) return;
              setSaving(true);
              try {
                const existing = { ...(quote.trade_start_dates || {}) };
                selectedTrades.forEach(t => delete existing[t]);
                await base44.entities.Quote.update(quote.id, { trade_start_dates: existing });
                toast.success('Schedule cleared for selected trades');
                onSaved?.(existing);
                handleOpenChange(false);
              } catch (e) {
                toast.error('Failed to clear schedule');
              }
              setSaving(false);
            }}
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Schedule
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleOpenChange(false)}>Cancel</Button>
          <Button
            size="sm"
            onClick={handleSave}
            disabled={saving || selectedTrades.length === 0 || selectedTrades.some(t => !tradeDates[t] || isBlockedDate(tradeDates[t]))}
            className="gap-2 bg-teal-600 hover:bg-teal-700 text-white border-0"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarDays className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : `Schedule ${selectedTrades.length} Trade${selectedTrades.length !== 1 ? 's' : ''}`}
          </Button>
        </DialogFooter>
      </DialogContent>

      {previewTrade && (
        <ScheduleScopePreview
          trade={previewTrade}
          html={previewHtml}
          sending={sendingScopeFor === previewTrade}
          onClose={() => { setPreviewTrade(null); setPreviewHtml(''); }}
          onSend={() => {
            const trade = previewTrade;
            setPreviewTrade(null);
            setPreviewHtml('');
            handleSendScope(trade);
          }}
        />
      )}
    </Dialog>
  );
}