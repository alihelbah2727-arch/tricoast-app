import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CalendarDays, Loader2, Bell, Package, UserCheck, Trash2, Send, CheckCircle, AlertTriangle, CalendarPlus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import ScheduleTemplateGenerator from '@/components/scheduling/ScheduleTemplateGenerator';
import { toast } from 'sonner';
import { format, subDays } from 'date-fns';
import { isBlockedDate, getBlockedReason } from '@/lib/canadianHolidays';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';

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
  const [applyAllDate, setApplyAllDate] = useState(suggestedDate || '');
  const [tradeDates, setTradeDates] = useState({});
  const [tradeTimes, setTradeTimes] = useState({});
  const [dateType, setDateType] = useState('tentative');
  const [saving, setSaving] = useState(false);
  const [selectedTrades, setSelectedTrades] = useState(['Labour']);
  const [contractorAssignments, setContractorAssignments] = useState({});
  const [tradeDurations, setTradeDurations] = useState({});
  const [showSendScopesPrompt, setShowSendScopesPrompt] = useState(false);
  const [savedDates, setSavedDates] = useState(null);
  const [sendingScopeFor, setSendingScopeFor] = useState(null);
  const [scopesSent, setScopesSent] = useState({});
  // Scope version selected per trade (defaults to first version)
  const [scopeVersions, setScopeVersions] = useState({});
  // Per-trade extras
  const [includeGeneralLabour, setIncludeGeneralLabour] = useState({});
  const [hideLineAmounts, setHideLineAmounts] = useState({});

  const { data: contractors = [] } = useQuery({
    queryKey: ['subcontractors-schedule-dialog'],
    queryFn: () => base44.entities.Subcontractor.filter({ is_active: true }, null, 200),
    enabled: open,
  });

  const { data: serviceLineItems = [] } = useQuery({
    queryKey: ['service-line-items-schedule', quote?.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote?.id && open,
  });

  // Project Managers — used by the "Assign Project Manager" field so a PM can
  // be assigned right from the Schedule Job Start panel, which marks off the
  // "Project Manager Assigned" scheduling action item.
  const { data: projectManagers = [] } = useQuery({
    queryKey: ['project-managers-schedule-dialog'],
    queryFn: () => base44.entities.User.filter({ role: 'project_manager' }),
    enabled: open,
    staleTime: 120000,
  });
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

  // When applyAllDate changes, push it to all currently selected trades
  const handleApplyAllDate = (date) => {
    setApplyAllDate(date);
    setTradeDates(prev => {
      const next = { ...prev };
      selectedTrades.forEach(t => { next[t] = date; });
      return next;
    });
  };

  const toggleTrade = (trade) => {
    setSelectedTrades(prev => {
      const next = prev.includes(trade) ? prev.filter(t => t !== trade) : [...prev, trade];
      // Seed the new trade's date with applyAllDate if set
      if (!prev.includes(trade) && applyAllDate) {
        setTradeDates(d => ({ ...d, [trade]: applyAllDate }));
      }
      return next;
    });
  };

  const handleContractorChange = (trade, contractorName) => {
    setContractorAssignments(prev => ({
      ...prev,
      [trade]: contractorName || null,
    }));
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
  const generateStart = earliestSelectedDate || applyAllDate || suggestedDate || '';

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

      await base44.entities.Quote.update(quote.id, updatePayload);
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
      setSavedDates(newDates);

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
        // Prompt to send scopes to assigned contractors
        setShowSendScopesPrompt(true);
      } else {
        onOpenChange(false);
      }
    } catch (e) {
      toast.error(e.message || 'Something went wrong');
    }
    setSaving(false);
  };

  const handleSendScope = async (trade) => {
    const contractorName = contractorAssignments[trade];
    if (!contractorName) return;

    const contractorObj = contractors.find(c => c.name === contractorName);
    const toEmail = contractorObj?.email || contractorObj?.contacts?.[0]?.email || '';
    if (!toEmail) {
      toast.error(`No email found for ${contractorName}`);
      return;
    }

    const version = scopeVersions[trade] || SCOPE_VERSIONS[0];

    // Build scope HTML client-side for the selected version
    const tradeItems = serviceLineItems.filter(s => {
      const cat = s.service_type || s.category || '';
      return cat === trade || (trade === 'Labour' && !['Plumbing', 'Electrical', 'HVAC'].includes(cat));
    });

    const forceHideLineAmounts = hideLineAmounts[trade] || false;

    const buildHtml = (v) => buildTradeScopeHtml(quote, tradeItems, trade, {
      showPrices: v.showPrices,
      showLineAmounts: forceHideLineAmounts ? false : v.showLineAmounts,
      showTotals: v.showTotals,
      showMgmtFeeOnly: v.showMgmtFeeOnly,
      hideMgmtFeeFromItems: v.hideMgmtFeeFromItems,
      mgmtFeeEnabled: quote?.management_fee_enabled || false,
      contractor: contractorObj || null,
    });

    const tradeHtml = version.all
      ? SCOPE_VERSIONS.filter(v => !v.all).map(buildHtml).join('<div style="page-break-before:always"></div>')
      : buildHtml(version);

    const generalLabourHtml = includeGeneralLabour[trade]
      ? '<div style="page-break-before:always"></div>' + buildGeneralLabourScopeHtml(quote, serviceLineItems, [])
      : '';

    const htmlContent = tradeHtml + generalLabourHtml;

    setSendingScopeFor(trade);
    try {
      await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade,
        toEmail,
        htmlContent,
        versionLabel: version.label,
      });
      setScopesSent(prev => ({ ...prev, [trade]: true }));
      toast.success(`Scope sent to ${contractorName} (${trade})`);
    } catch (e) {
      toast.error(`Failed to send scope for ${trade}`);
    }
    setSendingScopeFor(null);
  };

  const handleOpenChange = (val) => {
    if (!val) {
      setApplyAllDate(suggestedDate || '');
      setTradeDates({});
      setTradeTimes({});
      setDateType('tentative');
      setSelectedTrades(['Labour']);
      setContractorAssignments({});
      setTradeDurations({});
      setShowSendScopesPrompt(false);
      setSavedDates(null);
      setScopesSent({});
      setScopeVersions({});
      setIncludeGeneralLabour({});
      setHideLineAmounts({});
      setPmEmail('');
    }
    onOpenChange(val);
  };

  // For the prompt: separate trades into those with/without contractors
  const tradesWithContractors = selectedTrades.filter(t => contractorAssignments[t]);
  const tradesWithoutContractors = selectedTrades.filter(t => !contractorAssignments[t]);

  if (showSendScopesPrompt) {
    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="w-4 h-4 text-teal-600" />
              Send Scopes to Subcontractors?
            </DialogTitle>
            {quote?.customer_name && (
              <p className="text-sm text-muted-foreground">{quote.customer_name}{quote.quote_number ? ` · ${quote.quote_number}` : ''}</p>
            )}
          </DialogHeader>
          <div className="py-2 space-y-3">
            <p className="text-sm text-muted-foreground">
              Confirmed start dates saved. Send scope documents to assigned subcontractors:
            </p>

            {/* Trades with contractors — ready to send */}
            {tradesWithContractors.length > 0 && (
              <div className="space-y-3">
                {tradesWithContractors.map(trade => {
                  const c = TRADE_COLORS[trade] || { bg: 'bg-slate-50', text: 'text-slate-700' };
                  const sent = scopesSent[trade];
                  const contractorObj = contractors.find(con => con.name === contractorAssignments[trade]);
                  const contractorEmail = contractorObj?.email || contractorObj?.contacts?.[0]?.email || '';
                  const selectedVersion = scopeVersions[trade] || SCOPE_VERSIONS[0];
                  return (
                    <div key={trade} className="rounded-lg border bg-white overflow-hidden">
                      {/* Trade header row */}
                      <div className="flex items-center justify-between px-3 py-2 border-b border-border/50">
                        <div className="min-w-0">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded ${c.bg} ${c.text}`}>{trade}</span>
                          <span className="ml-2 text-xs text-muted-foreground">{contractorAssignments[trade]}</span>
                          {contractorEmail && <div className="text-[10px] text-muted-foreground/70 mt-0.5">{contractorEmail}</div>}
                        </div>
                        {sent ? (
                          <span className="flex items-center gap-1 text-xs text-teal-600 font-medium shrink-0 ml-2">
                            <CheckCircle className="w-3.5 h-3.5" /> Sent
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs gap-1 shrink-0 ml-2"
                            disabled={sendingScopeFor === trade}
                            onClick={() => handleSendScope(trade)}
                          >
                            {sendingScopeFor === trade ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                            Send Scope
                          </Button>
                        )}
                      </div>
                      {/* Scope version checkboxes + extra toggles */}
                      {!sent && (
                        <div className="px-3 py-2 bg-muted/20 space-y-2">
                          <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide">Scope Version</p>
                          <div className="grid grid-cols-2 gap-1">
                            {SCOPE_VERSIONS.map(v => (
                              <label key={v.label} className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="radio"
                                  name={`scope-version-${trade}`}
                                  checked={selectedVersion.label === v.label}
                                  onChange={() => setScopeVersions(prev => ({ ...prev, [trade]: v }))}
                                  className="accent-teal-600 w-3 h-3"
                                />
                                <span className={`text-[11px] ${selectedVersion.label === v.label ? 'text-teal-700 font-semibold' : 'text-muted-foreground'}`}>
                                  {v.label}
                                </span>
                              </label>
                            ))}
                          </div>
                          {/* Extra toggles */}
                          <div className="flex flex-wrap gap-3 pt-1 border-t border-border/40">
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={!!includeGeneralLabour[trade]}
                                onChange={e => setIncludeGeneralLabour(prev => ({ ...prev, [trade]: e.target.checked }))}
                                className="accent-teal-600 w-3 h-3"
                              />
                              <span className="text-[11px] text-muted-foreground">Include General Labour</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={!!hideLineAmounts[trade]}
                                onChange={e => setHideLineAmounts(prev => ({ ...prev, [trade]: e.target.checked }))}
                                className="accent-teal-600 w-3 h-3"
                              />
                              <span className="text-[11px] text-muted-foreground">Line Amounts: Hidden</span>
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Trades without contractors — not yet sent warning */}
            {tradesWithoutContractors.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 space-y-1.5">
                <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> Scopes not yet sent — no contractor assigned:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {tradesWithoutContractors.map(trade => {
                    const c = TRADE_COLORS[trade] || { bg: 'bg-slate-50', text: 'text-slate-700' };
                    return (
                      <span key={trade} className={`text-xs font-semibold px-2 py-0.5 rounded border ${c.bg} ${c.text} border-amber-200`}>
                        {trade}
                      </span>
                    );
                  })}
                </div>
                <p className="text-[10px] text-amber-700">Assign a contractor in the scope panel to send these.</p>
              </div>
            )}

            {tradesWithContractors.length === 0 && tradesWithoutContractors.length === 0 && (
              <p className="text-xs text-muted-foreground italic">No trades selected.</p>
            )}
          </div>
          <DialogFooter>
            <Button size="sm" onClick={() => handleOpenChange(false)} className="bg-teal-600 hover:bg-teal-700 text-white border-0">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <CalendarDays className="w-4 h-4 text-teal-600" />
            Schedule Job Start
          </DialogTitle>
          {quote?.customer_name && (
            <p className="text-xs text-muted-foreground -mt-1">{quote.customer_name}{quote.quote_number ? ` · ${quote.quote_number}` : ''}</p>
          )}
        </DialogHeader>

        <div className="space-y-3 py-1 max-h-[68vh] overflow-y-auto pr-1 -mr-1">

          {/* Assign Project Manager — marks off the "Project Manager Assigned" scheduling action item */}
          <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-teal-800 mb-2">
              <UserCheck className="w-4 h-4" />
              Assign Project Manager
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
            <div>
              <Label className="text-[11px] text-muted-foreground mb-1 block">
                Apply one date to all selected trades (optional)
              </Label>
              <Input
                type="date"
                value={applyAllDate}
                onChange={e => handleApplyAllDate(e.target.value)}
                className="h-9 text-sm"
                min={format(new Date(), 'yyyy-MM-dd')}
              />
            </div>
          </div>

          {/* Panel 2 — Per-trade scheduling */}
          {selectedTrades.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <UserCheck className="w-4 h-4 text-muted-foreground" />
                Date, Contractor & Duration per Trade
              </div>
              {selectedTrades.map(trade => {
                const c = TRADE_COLORS[trade] || { bg: 'bg-slate-50', text: 'text-slate-700', border: 'border-slate-200' };
                const tradeContractors = contractors.filter(con => (con.trade === trade || con.trade === 'Multiple') && con.is_active);
                const tradeDate = tradeDates[trade] || '';
                const tradeBlocked = getBlockedReason(tradeDate);
                return (
                  <div key={trade} className={`rounded-lg border p-2.5 space-y-2 ${tradeBlocked ? 'border-red-200 bg-red-50/30' : 'border-slate-200 bg-slate-50/50'}`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded ${c.bg} ${c.text}`}>{trade}</span>
                      {tradeBlocked && (
                        <span className="text-[11px] text-red-600 font-medium flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> {tradeBlocked}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Input
                        type="date"
                        value={tradeDate}
                        onChange={e => handleTradeDate(trade, e.target.value)}
                        className={`h-8 text-xs flex-1 ${tradeBlocked ? 'border-red-300' : ''}`}
                        min={format(new Date(), 'yyyy-MM-dd')}
                      />
                      <Input
                        type="time"
                        value={tradeTimes[trade] || ''}
                        onChange={e => setTradeTimes(prev => ({ ...prev, [trade]: e.target.value }))}
                        className="h-8 text-xs w-28"
                        placeholder="Time"
                      />
                    </div>
                    <Select
                      value={contractorAssignments[trade] || 'none'}
                      onValueChange={(val) => handleContractorChange(trade, val === 'none' ? null : val)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Contractor (optional)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">— No contractor —</SelectItem>
                        {tradeContractors.map(con => (
                          <SelectItem key={con.name} value={con.name}>{con.name}</SelectItem>
                        ))}
                        {tradeContractors.length === 0 && (
                          <SelectItem disabled value="unavailable">No contractors available</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        min="1"
                        placeholder="Duration (days)"
                        value={tradeDurations[trade] || ''}
                        onChange={e => setTradeDurations(prev => ({ ...prev, [trade]: e.target.value ? parseInt(e.target.value) : undefined }))}
                        className="h-7 text-xs w-full"
                      />
                      <span className="text-xs text-muted-foreground whitespace-nowrap">days</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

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
    </Dialog>
  );
}