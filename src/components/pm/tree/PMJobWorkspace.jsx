import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import {
  ExternalLink, HardHat, CalendarDays, Package, PackagePlus, User, Hammer, FileText,
  CheckCircle2, XCircle, Loader2, Pencil, Send, Zap, AlertTriangle, Star, RefreshCw,
} from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import RoughMaterialsEditModal from '@/components/scheduling/RoughMaterialsEditModal';
import MaterialRequestDialog from '@/components/quote/MaterialRequestDialog';
import JobDetailDrawer from '@/components/scheduling/JobDetailDrawer';
import JobDiscussionPanel from '@/components/shared/JobDiscussionPanel';
import PMChildAddOnsPanel from './PMChildAddOnsPanel';
import PMAfsChangesPanel from './PMAfsChangesPanel';
import ScopeChangePanel from '@/components/shared/ScopeChangePanel';
import ManualRoughApprovalButton from './ManualRoughApprovalButton';
import { isAfsQuote } from '@/lib/jobAfsRollup';
import { format, differenceInDays } from 'date-fns';
import { formatPersonName } from '@/lib/displayName';

const extractDate = (v) => (v && typeof v === 'object' ? v.date : v);
const safeDate = (raw) => {
  const s = extractDate(raw);
  if (!s) return null;
  try { const d = new Date(typeof s === 'string' && !s.includes('T') ? s + 'T12:00:00' : s); return isNaN(d.getTime()) ? null : d; } catch { return null; }
};
const safeFormat = (raw, fmt = 'MMM d, yyyy') => {
  const d = safeDate(raw);
  return d ? format(d, fmt) : '';
};

const STAGES = [
  { key: 'contract', label: 'Contract' },
  { key: 'materials', label: 'Materials' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'p2', label: 'P2 Paid' },
  { key: 'complete', label: 'Complete' },
];

function getProgress(quote, materials, report) {
  const hasContract = !!(quote.customer_signature || quote.signed_contract_url);
  const onlineMats = (materials || []).filter(m => m.source === 'Online');
  const materialsReady = onlineMats.length === 0
    ? hasContract
    : onlineMats.every(m => m.online_order_status === 'Delivered' || m.received_on_site);
  const hasSchedule = quote.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0;
  const p2Paid = !!report?.payment_2_verified;
  const complete = quote.status === 'Sold Paid in Full';
  return { contract: hasContract, materials: materialsReady, scheduled: hasSchedule, p2: p2Paid, complete };
}

const RENOVATION_STEPS = [
  { key: 'intro_business_card', label: 'Introduce yourself and provide a business card to customer' },
  { key: 'tools_ready', label: 'Carry a pen, measuring tape, and a knife' },
  { key: 'floor_covered', label: 'Cover floors from entrance/s to work area + storage areas' },
  { key: 'scope_walkthrough', label: 'Walk through job and scope of work with client & contractor' },
  { key: 'pre_construction_photos', label: 'Take pre-construction job photos, upload to Buildertrend' },
  { key: 'materials_checked', label: 'Check all finish and rough materials — report missing to office' },
  { key: 'garbage_pickup', label: 'Discuss garbage pickup time with contractor & Logistics' },
  { key: 'second_payment', label: 'Collect second payment from client' },
  { key: 'contractors_scheduled', label: 'Schedule necessary contractors for upcoming days' },
  { key: 'daily_access', label: 'Discuss daily job access — enter lockbox code into Buildertrend' },
  { key: 'daily_log_posted', label: 'Post a Project Start Daily log with images' },
  { key: 'check_submitted', label: 'Ensure check is submitted to Admin team ASAP' },
];

export default function PMJobWorkspace({ job, roughLists, childQuotes = [], addOnQuotes = [], materialsByQuote = {} }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [quote, setQuote] = useState(job?.quote || null);
  const [showRoughMaterials, setShowRoughMaterials] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [showMaterialRequest, setShowMaterialRequest] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);
  const [checklistSaving, setChecklistSaving] = useState(null);
  const [vocLoading, setVocLoading] = useState(false);

  // Sync local quote when the selected job changes.
  React.useEffect(() => { setQuote(job?.quote || null); setShowNote(false); setNoteText(''); }, [job?.quote?.id]);

  if (!job || !quote) {
    return (
      <div className="flex items-center justify-center h-full text-center py-20">
        <div>
          <HardHat className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground font-medium">Select a job from the tree</p>
          <p className="text-sm text-muted-foreground mt-1">Pick a job to view its project details, checklist, and actions.</p>
        </div>
      </div>
    );
  }

  const report = job.report;
  const jobMaterials = job.materials || [];
  const onlineMats = jobMaterials.filter(m => m.source === 'Online');
  const deliveredCount = onlineMats.filter(m => m.online_order_status === 'Delivered').length;
  const missingEta = onlineMats.filter(m => !m.eta).length;

  const tradeDateValues = Object.values(quote.trade_start_dates || {}).map(extractDate).filter(Boolean);
  const earliestTrade = tradeDateValues.map(safeDate).filter(Boolean).sort((a, b) => a - b)[0];
  const latestStartDate = [...tradeDateValues].sort().pop();

  const etaConflicts = onlineMats
    .filter(m => { if (!m.eta || !earliestTrade) return false; const d = safeDate(m.eta); return d && d > earliestTrade; })
    .map(m => ({ ...m, diff: differenceInDays(safeDate(m.eta), earliestTrade) }));

  const hasEtaConflict = etaConflicts.length > 0;
  const hasIssue = missingEta > 0 || hasEtaConflict;
  const isActive = earliestTrade && earliestTrade <= new Date();
  const p2Pending = report?.payment_1_verified && !report?.payment_2_verified;
  const missingContract = !quote.customer_signature && !quote.signed_contract_url;

  const progress = getProgress(quote, jobMaterials, report);
  const completedCount = Object.values(progress).filter(Boolean).length;
  const pct = Math.round((completedCount / STAGES.length) * 100);
  const barColor = pct === 100 ? 'bg-emerald-500' : pct >= 60 ? 'bg-teal-500' : pct >= 40 ? 'bg-amber-400' : 'bg-red-400';

  const jobRoughLists = (roughLists || []).filter(r => r.quote_number === quote.quote_number);
  const roughNotApproved = jobRoughLists.length === 0 || !jobRoughLists.some(r => r.status === 'approved');

  // AFS change orders belong to this job — their scope and material changes are
  // shown here, labeled with the change order they came from.
  const afsQuotes = (addOnQuotes.length ? addOnQuotes : childQuotes).filter(isAfsQuote);

  const handleVocAction = async (response) => {
    setVocLoading(true);
    try {
      const res = await base44.functions.invoke('processVocResponse', { quote_id: quote.id, response });
      const data = res.data;
      if (data?.success || data?.error === 'already_responded') {
        setQuote(q => ({ ...q, voc_review_status: response, voc_review_responded_at: new Date().toISOString() }));
        queryClient.invalidateQueries({ queryKey: ['pm-dashboard-quotes'] });
      }
    } catch (e) { console.error('VOC action failed', e); }
    setVocLoading(false);
  };

  const toggleChecklist = async (key) => {
    setChecklistSaving(key);
    const updated = { ...(quote.pm_checklist || {}), [key]: !(quote.pm_checklist || {})[key] };
    try {
      await base44.entities.Quote.update(quote.id, { pm_checklist: updated });
      setQuote(q => ({ ...q, pm_checklist: updated }));
      queryClient.invalidateQueries({ queryKey: ['pm-dashboard-quotes'] });
    } catch (e) { console.error('Checklist toggle failed', e); }
    setChecklistSaving(null);
  };

  const addNote = async () => {
    if (!noteText.trim()) return;
    setNoteSaving(true);
    const newNote = { text: noteText.trim(), author: user?.full_name || user?.email || 'PM', timestamp: new Date().toISOString() };
    const updatedNotes = [...(quote.scheduling_notes || []), newNote];
    try {
      await base44.entities.Quote.update(quote.id, { scheduling_notes: updatedNotes });
      setQuote(q => ({ ...q, scheduling_notes: updatedNotes }));
      setNoteText('');
      setShowNote(false);
      queryClient.invalidateQueries({ queryKey: ['pm-dashboard-quotes'] });
    } catch (e) { console.error('Note save failed', e); }
    setNoteSaving(false);
  };

  const voc = quote.voc_review_status || 'none';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="font-semibold text-base">{quote.customer_name}</span>
            <StatusPill status={quote.status} />
            {isActive && <span className="text-xs bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full font-medium">🔨 Active</span>}
            {hasEtaConflict && <span className="text-xs bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full font-medium">⚡ ETA Conflict</span>}
            {!hasEtaConflict && missingEta > 0 && <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">⚠️ Missing ETA</span>}
            {p2Pending && <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full font-medium">💰 P2 Pending</span>}
            {missingContract && <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium">📋 No Contract</span>}
            {roughNotApproved && <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">🔨 Rough Not Approved</span>}
            {quote.scope_change_for_scheduling && <span className="text-xs bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1"><RefreshCw className="w-3 h-3" /> Scope Changed</span>}
          </div>
          <p className="text-xs text-muted-foreground">{quote.quote_number} · {quote.renovation_type} · {quote.customer_address}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
          <Button size="sm" variant="outline" className="h-8 text-xs gap-1 text-amber-700 border-amber-200 hover:bg-amber-50" onClick={() => setShowRoughMaterials(true)}>
            <Hammer className="w-3.5 h-3.5" /> Rough Materials
          </Button>
          {roughNotApproved && <ManualRoughApprovalButton quote={quote} />}
          <Button size="sm" variant="outline" className="h-8 text-xs gap-1 text-orange-700 border-orange-200 hover:bg-orange-50" onClick={() => setShowMaterialRequest(true)}>
            <PackagePlus className="w-3.5 h-3.5" /> Request Materials
          </Button>
          <Button size="sm" variant="secondary" className="h-8 text-xs gap-1" onClick={() => setShowDetail(true)}>
            <FileText className="w-3.5 h-3.5" /> Details
          </Button>
          <Link to={`/quote/${quote.id}`}>
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1"><ExternalLink className="w-3.5 h-3.5" /> Open</Button>
          </Link>
        </div>
      </div>

      {/* Progress bar */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">Project Progress</span>
          <span className="text-[11px] font-bold text-muted-foreground">{pct}%</span>
        </div>
        <div className="flex gap-0.5 h-1.5 mb-2">
          {STAGES.map(s => <div key={s.key} className={`flex-1 rounded-full transition-colors ${progress[s.key] ? barColor : 'bg-muted'}`} />)}
        </div>
        <div className="flex">
          {STAGES.map(s => (
            <div key={s.key} className="flex-1 flex flex-col items-center gap-0.5">
              <span className={`px-0.5 text-center text-[9px] leading-tight font-medium sm:text-[10px] ${progress[s.key] ? 'text-foreground' : 'text-muted-foreground/60'}`}>
                {progress[s.key] ? '✓' : '○'} {s.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Quick stats */}
      <div className="flex flex-wrap gap-3 text-xs">
        {latestStartDate && (
          <span className="flex items-center gap-1 text-muted-foreground">
            <CalendarDays className="w-3.5 h-3.5" />
            {earliestTrade ? `Starts ${safeFormat(earliestTrade, 'MMM d')}` : `Latest: ${safeFormat(latestStartDate)}`}
          </span>
        )}
        {onlineMats.length > 0 && (
          <span className={`flex items-center gap-1 ${deliveredCount === onlineMats.length ? 'text-emerald-700' : 'text-amber-700'}`}>
            <Package className="w-3.5 h-3.5" /> {deliveredCount}/{onlineMats.length} delivered
          </span>
        )}
        {quote.store_name && <span className="flex items-center gap-1 text-muted-foreground"><HardHat className="w-3.5 h-3.5" /> {quote.store_name}</span>}
        {quote.sales_rep_name && <span className="flex items-center gap-1 text-muted-foreground"><User className="w-3.5 h-3.5" /> Rep: {formatPersonName(quote.sales_rep_name)}</span>}
      </div>

      {/* ETA conflicts */}
      {hasEtaConflict && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
          <p className="text-xs font-semibold text-rose-700 mb-1.5 flex items-center gap-1"><Zap className="w-3.5 h-3.5" /> ETA Conflicts — arrives after trade starts ({etaConflicts.length})</p>
          <div className="space-y-1">
            {etaConflicts.map(m => (
              <p key={m.id} className="text-xs text-rose-700 pl-2 border-l-2 border-rose-300">
                {m.material} — ETA {safeFormat(m.eta, 'MMM d')} ({m.diff}d late vs trade start {safeFormat(earliestTrade, 'MMM d')})
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Missing ETA */}
      {missingEta > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold text-amber-700 mb-1.5 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Missing Material ETA ({missingEta})</p>
          <div className="space-y-1">
            {onlineMats.filter(m => !m.eta).map(m => (
              <p key={m.id} className="text-xs text-muted-foreground pl-2 border-l-2 border-amber-300">{m.material}{m.sku ? ` (${m.sku})` : ''}</p>
            ))}
          </div>
        </div>
      )}

      {/* What changed after sold — recorded after-sold notes on the job itself */}
      <ScopeChangePanel quote={quote} />

      {/* AFS change orders rolled into this job */}
      {afsQuotes.length > 0 && <PMAfsChangesPanel afsQuotes={afsQuotes} />}

      {/* Trade schedule */}
      {quote.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0 && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Trade Schedule</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(quote.trade_start_dates).filter(([, v]) => extractDate(v)).map(([trade, date]) => {
              const tradeDate = safeDate(date);
              const isPast = tradeDate && tradeDate < new Date();
              return (
                <span key={trade} className={`text-xs border rounded-md px-2 py-1 ${isPast ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-card border-border'}`}>
                  <span className="font-medium">{trade}:</span> {safeFormat(date)}{isPast && ' ✓'}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Payment status */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Payment Status</p>
        <div className="flex gap-2">
          {['payment_1_verified', 'payment_2_verified', 'payment_3_verified'].map((key, i) => (
            <span key={key} className={`text-xs px-2 py-1 rounded-md border font-medium ${report?.[key] ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-muted border-border text-muted-foreground'}`}>
              {report?.[key] ? '✓' : '○'} P{i + 1}
            </span>
          ))}
        </div>
      </div>

      {/* VOC actions */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 flex items-center gap-1"><Star className="w-3.5 h-3.5" /> VOC (Voice of Customer)</p>
        {voc === 'approved' && <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-1 rounded-full font-medium inline-flex items-center gap-1"><Star className="w-3 h-3" />VOC Approved ✓</span>}
        {voc === 'declined' && <span className="text-xs bg-red-100 text-red-700 px-2 py-1 rounded-full font-medium inline-flex items-center gap-1"><Star className="w-3 h-3" />VOC Declined</span>}
        {(voc === 'none' || voc === 'requested') && (
          <div className="inline-flex items-center gap-1.5">
            {voc === 'requested' && <span className="text-xs bg-amber-100 text-amber-700 px-2 py-1 rounded-full font-medium inline-flex items-center gap-1"><Star className="w-3 h-3" />VOC Sent</span>}
            {vocLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" /> : (
              <>
                <button onClick={() => handleVocAction('approved')} className="text-xs bg-emerald-100 text-emerald-700 hover:bg-emerald-200 px-2 py-1 rounded-full font-medium inline-flex items-center gap-1 transition-colors"><CheckCircle2 className="w-3 h-3" />{voc === 'none' ? 'Send VOC' : 'Approve & Send'}</button>
                <button onClick={() => handleVocAction('declined')} className="text-xs bg-red-100 text-red-700 hover:bg-red-200 px-2 py-1 rounded-full font-medium inline-flex items-center gap-1 transition-colors"><XCircle className="w-3 h-3" />Not Ready</button>
              </>
            )}
          </div>
        )}
      </div>

      {/* PM Checklist */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Renovation Checklist</p>
          <span className="text-xs font-medium text-muted-foreground">{RENOVATION_STEPS.filter(s => (quote.pm_checklist || {})[s.key]).length}/{RENOVATION_STEPS.length} complete</span>
        </div>
        <div className="space-y-1.5">
          {RENOVATION_STEPS.map(step => {
            const done = !!(quote.pm_checklist || {})[step.key];
            return (
              <button key={step.key} onClick={() => toggleChecklist(step.key)} disabled={checklistSaving === step.key}
                className={`w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-lg border transition-all text-xs ${done ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-card border-border text-foreground hover:bg-muted/50'}`}>
                {checklistSaving === step.key ? <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-muted-foreground" />
                  : done ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                  : <XCircle className="w-3.5 h-3.5 shrink-0 text-muted-foreground/40" />}
                <span className={done ? 'line-through text-emerald-700' : ''}>{step.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scheduling notes */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> Scheduling Notes</p>
        {quote.scheduling_notes?.length > 0 && (
          <p className="text-xs text-foreground bg-card border rounded-md px-3 py-2 mb-1.5">
            {quote.scheduling_notes[quote.scheduling_notes.length - 1]?.text}
            <span className="text-muted-foreground ml-2">— {quote.scheduling_notes[quote.scheduling_notes.length - 1]?.author}</span>
          </p>
        )}
        {showNote ? (
          <div className="flex gap-2">
            <Input placeholder="Add a scheduling note..." value={noteText} onChange={e => setNoteText(e.target.value)} onKeyDown={e => e.key === 'Enter' && !e.shiftKey && addNote()} className="h-8 text-xs" />
            <Button size="sm" className="h-8 px-3 text-xs gap-1" onClick={addNote} disabled={!noteText.trim() || noteSaving}>
              {noteSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />} Save
            </Button>
          </div>
        ) : (
          <button onClick={() => setShowNote(true)} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"><Pencil className="w-3 h-3" /> Add note</button>
        )}
      </div>

      {childQuotes.length > 0 && (
        <PMChildAddOnsPanel childQuotes={childQuotes} roughLists={roughLists} materialsByQuote={materialsByQuote} />
      )}

      <JobDiscussionPanel quoteId={quote.id} />

      {showRoughMaterials && (
        <RoughMaterialsEditModal
          quote={quote}
          open={showRoughMaterials}
          onClose={() => setShowRoughMaterials(false)}
          childQuotes={addOnQuotes.length ? addOnQuotes : childQuotes}
        />
      )}
      <MaterialRequestDialog
        open={showMaterialRequest}
        onClose={() => setShowMaterialRequest(false)}
        quote={quote}
        onSubmitted={() => queryClient.invalidateQueries({ queryKey: ['pm-dashboard-quotes'] })}
      />
      {showDetail && (
        <JobDetailDrawer quote={quote} onClose={() => setShowDetail(false)} />
      )}
    </div>
  );
}