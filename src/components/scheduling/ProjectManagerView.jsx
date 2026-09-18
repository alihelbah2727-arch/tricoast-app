import React, { useMemo, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import {
  Search, UserCog, Package, Clock, AlertTriangle,
  ExternalLink, HardHat, CalendarDays, FileText, ChevronDown, ChevronRight,
  User, CheckCircle2, XCircle, Pencil, Send, Loader2, Zap, X, Star, Hammer
} from 'lucide-react';
import RoughMaterialsEditModal from '@/components/scheduling/RoughMaterialsEditModal';
import JobDetailDrawer from '@/components/scheduling/JobDetailDrawer';
import StatusPill from '@/components/StatusPill';
import PMCharts from '@/components/dashboard/PMCharts';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import { format, differenceInDays } from 'date-fns';

// ── helpers ──────────────────────────────────────────────────────────────────

const extractDate = (v) => (v && typeof v === 'object' ? v.date : v);

const safeFormat = (raw, fmt = 'MMM d, yyyy') => {
  const dateStr = extractDate(raw);
  if (!dateStr || typeof dateStr !== 'string') return '';
  try {
    const d = new Date(dateStr.includes('T') ? dateStr : dateStr + 'T12:00:00');
    return isNaN(d.getTime()) ? dateStr : format(d, fmt);
  } catch { return dateStr; }
};

const safeDate = (raw) => {
  const dateStr = extractDate(raw);
  if (!dateStr) return null;
  try {
    const d = new Date(typeof dateStr === 'string' && !dateStr.includes('T') ? dateStr + 'T12:00:00' : dateStr);
    return isNaN(d.getTime()) ? null : d;
  } catch { return null; }
};

// ── bucket definitions (used by banner + filter logic) ────────────────────────

const buildBuckets = (jobs, roughMaterialLists) => {
  const rough_not_approved = jobs.filter(q => {
    const lists = roughMaterialLists.filter(r => r.quote_number === q.quote_number);
    return lists.length === 0 || !lists.some(r => r.status === 'approved');
  });
  const voc_not_sent = jobs.filter(q => (q.voc_review_status || 'none') === 'none');

  return [
    { key: 'rough_not_approved', label: 'Rough Materials Not Approved', ids: new Set(rough_not_approved.map(q => q.id)), color: 'text-amber-600 bg-amber-50 border-amber-200 hover:bg-amber-100', activeColor: 'text-amber-700 bg-amber-200 border-amber-400', icon: Hammer },
    { key: 'voc_not_sent', label: 'VOC Not Sent', ids: new Set(voc_not_sent.map(q => q.id)), color: 'text-purple-600 bg-purple-50 border-purple-200 hover:bg-purple-100', activeColor: 'text-purple-700 bg-purple-200 border-purple-400', icon: Star },
  ];
};

// ── StatCard ─────────────────────────────────────────────────────────────────

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <div className={`p-2 rounded-lg ${color}`}><Icon className="w-5 h-5" /></div>
        <div>
          <p className="text-xs text-muted-foreground font-medium">{label}</p>
          <p className="text-2xl font-bold">{value}</p>
        </div>
      </div>
    </Card>
  );
}

// ── Outstanding Actions Banner ────────────────────────────────────────────────

function OutstandingActionsBanner({ buckets, activeAction, onActionClick }) {
  const activeBuckets = buckets.filter(b => b.ids.size > 0);

  if (!activeBuckets.length) {
    return (
      <Card className="p-4 flex items-center gap-3 border-emerald-200 bg-emerald-50">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
        <p className="text-sm font-medium text-emerald-800">All jobs are on track — no outstanding actions.</p>
      </Card>
    );
  }

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5" /> Outstanding Actions
        </p>
        {activeAction && (
          <button onClick={() => onActionClick(null)} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
            <X className="w-3 h-3" /> Clear filter
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {activeBuckets.map(b => {
          const isActive = activeAction === b.key;
          return (
            <button
              key={b.key}
              onClick={() => onActionClick(isActive ? null : b.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${isActive ? b.activeColor : b.color}`}
            >
              <b.icon className="w-3.5 h-3.5" />
              {b.ids.size} · {b.label}
              {isActive && <X className="w-3 h-3 ml-0.5" />}
            </button>
          );
        })}
      </div>
      {activeAction && (
        <p className="text-xs text-muted-foreground mt-2 italic">
          Showing {buckets.find(b => b.key === activeAction)?.ids.size ?? 0} job(s) with this issue ↓
        </p>
      )}
    </Card>
  );
}

// ── PM Checklist ──────────────────────────────────────────────────────────────

const RENOVATION_STEPS = [
  { key: 'intro_business_card', label: 'Introduce yourself and provide a business card to customer' },
  { key: 'tools_ready', label: 'Carry a pen, measuring tape, and a knife' },
  { key: 'floor_covered', label: 'Cover floors from entrance/s to area being worked on + storage areas and staff use washroom' },
  { key: 'scope_walkthrough', label: 'Walk through job and scope of work with client & contractor' },
  { key: 'pre_construction_photos', label: 'Take pre-construction job photos, upload to BT Pre Construction Images (include walkways and material storage areas)' },
  { key: 'materials_checked', label: 'Check all finish and rough materials — if anything is missing, report to office to resolve ASAP' },
  { key: 'garbage_pickup', label: 'Discuss garbage pick up time with contractor and schedule with Logistics immediately' },
  { key: 'second_payment', label: 'Collect second payment from client' },
  { key: 'contractors_scheduled', label: 'Schedule necessary contractors (e.g. plumbers, electricians) for upcoming days — discuss with on-site contractors for accurate dates' },
  { key: 'daily_access', label: 'Discuss daily job access — if a lockbox is required, enter code into Buildertred' },
  { key: 'daily_log_posted', label: 'Post a Project Start Daily log outlining your start with images' },
  { key: 'check_submitted', label: 'Ensure check is submitted to Admin team as soon as possible' },
];

function PMChecklist({ quoteId, checklist, onUpdate }) {
  const [saving, setSaving] = useState(null);

  const toggle = async (key) => {
    setSaving(key);
    const updated = { ...checklist, [key]: !checklist[key] };
    await base44.entities.Quote.update(quoteId, { pm_checklist: updated });
    onUpdate(updated);
    setSaving(null);
  };

  const doneCount = RENOVATION_STEPS.filter(s => checklist[s.key]).length;

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5" /> Renovation Checklist
        </p>
        <span className="text-xs font-medium text-muted-foreground">{doneCount}/{RENOVATION_STEPS.length} complete</span>
      </div>
      <div className="space-y-1.5">
        {RENOVATION_STEPS.map(step => {
          const done = !!checklist[step.key];
          return (
            <button
              key={step.key}
              onClick={() => toggle(step.key)}
              disabled={saving === step.key}
              className={`w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-lg border transition-all text-xs
                ${done ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-card border-border text-foreground hover:bg-muted/50'}`}
            >
              {saving === step.key
                ? <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-muted-foreground" />
                : done
                  ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                  : <XCircle className="w-3.5 h-3.5 shrink-0 text-muted-foreground/40" />
              }
              <span className={done ? 'line-through text-emerald-700' : ''}>{step.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Quick Note Input ──────────────────────────────────────────────────────────

function QuickNote({ quoteId, currentNotes, onSaved }) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!text.trim()) return;
    setSaving(true);
    const newNote = { text: text.trim(), author: user?.full_name || user?.email || 'PM', timestamp: new Date().toISOString() };
    const updatedNotes = [...(currentNotes || []), newNote];
    await base44.entities.Quote.update(quoteId, { scheduling_notes: updatedNotes });
    setText('');
    onSaved(updatedNotes);
    setSaving(false);
  };

  return (
    <div className="flex gap-2 mt-2">
      <Input
        placeholder="Add a scheduling note..."
        value={text}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSave()}
        className="h-8 text-xs"
      />
      <Button size="sm" className="h-8 px-3 text-xs gap-1" onClick={handleSave} disabled={!text.trim() || saving}>
        {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
        Save
      </Button>
    </div>
  );
}

// ── ETA Conflict Detail ───────────────────────────────────────────────────────

function EtaConflicts({ quote, materialLineItems }) {
  const tradeDates = Object.values(quote.trade_start_dates || {}).map(extractDate).filter(Boolean);
  if (!tradeDates.length) return null;
  const earliestTrade = tradeDates.map(d => safeDate(d)).filter(Boolean).sort((a, b) => a - b)[0];
  if (!earliestTrade) return null;

  const conflicts = materialLineItems
    .filter(m => m.quote_id === quote.id && m.source === 'Online' && m.eta)
    .filter(m => { const d = safeDate(m.eta); return d && d > earliestTrade; })
    .map(m => ({ ...m, diff: differenceInDays(safeDate(m.eta), earliestTrade) }));

  if (!conflicts.length) return null;

  return (
    <div>
      <p className="text-xs font-semibold text-rose-700 mb-1.5 flex items-center gap-1">
        <Zap className="w-3.5 h-3.5" /> ETA Conflicts — arrives after trade starts ({conflicts.length})
      </p>
      <div className="space-y-1">
        {conflicts.map(m => (
          <p key={m.id} className="text-xs text-rose-700 pl-2 border-l-2 border-rose-300">
            {m.material} — ETA {safeFormat(m.eta, 'MMM d')} ({m.diff}d late vs trade start {safeFormat(earliestTrade, 'MMM d')})
          </p>
        ))}
      </div>
    </div>
  );
}

// ── Job Progress Bar ──────────────────────────────────────────────────────────

const STAGES = [
  { key: 'contract', label: 'Contract' },
  { key: 'materials', label: 'Materials' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'p2', label: 'P2 Paid' },
  { key: 'complete', label: 'Complete' },
];

function getJobProgress(quote, materialLineItems, report) {
  const hasContract = !!(quote.customer_signature || quote.signed_contract_url);
  const onlineMats = materialLineItems.filter(m => m.quote_id === quote.id && m.source === 'Online');
  const materialsReady = onlineMats.length === 0
    ? hasContract
    : onlineMats.every(m => m.online_order_status === 'Delivered' || m.received_on_site);
  const hasSchedule = quote.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0;
  const p2Paid = !!report?.payment_2_verified;
  const isComplete = quote.status === 'Sold Paid in Full' || !!report?.payment_3_verified;

  return { contract: hasContract, materials: materialsReady, scheduled: hasSchedule, p2: p2Paid, complete: isComplete };
}

function JobProgressBar({ quote, materialLineItems, report }) {
  const progress = getJobProgress(quote, materialLineItems, report);
  const completedCount = Object.values(progress).filter(Boolean).length;
  const pct = Math.round((completedCount / STAGES.length) * 100);

  const barColor = pct === 100 ? 'bg-emerald-500' : pct >= 60 ? 'bg-teal-500' : pct >= 40 ? 'bg-amber-400' : 'bg-red-400';

  return (
    <div className="mt-3">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Project Progress</span>
        <span className="text-[10px] font-bold text-muted-foreground">{pct}%</span>
      </div>
      {/* Segmented bar */}
      <div className="flex gap-0.5 h-1.5 mb-2">
        {STAGES.map((stage) => (
          <div
            key={stage.key}
            className={`flex-1 rounded-full transition-colors ${progress[stage.key] ? barColor : 'bg-muted'}`}
          />
        ))}
      </div>
      {/* Stage labels */}
      <div className="flex">
        {STAGES.map((stage) => (
          <div key={stage.key} className="flex-1 flex flex-col items-center gap-0.5">
            <span className={`text-[10px] font-medium ${progress[stage.key] ? 'text-foreground' : 'text-muted-foreground/60'}`}>
              {progress[stage.key] ? '✓' : '○'} {stage.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── JobCard ───────────────────────────────────────────────────────────────────

function JobCard({ quote: initialQuote, materialLineItems, quoteReports }) {
  const [expanded, setExpanded] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [quote, setQuote] = useState(initialQuote);
  const [showRoughMaterials, setShowRoughMaterials] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [vocLoading, setVocLoading] = useState(false);

  const handleVocAction = async (response) => {
    setVocLoading(true);
    try {
      const res = await base44.functions.invoke('processVocResponse', {
        quote_id: quote.id,
        response,
      });
      const data = res.data;
      if (data?.success || data?.error === 'already_responded') {
        setQuote(q => ({ ...q, voc_review_status: response, voc_review_responded_at: new Date().toISOString() }));
      }
    } catch (e) {
      console.error('VOC action failed', e);
    }
    setVocLoading(false);
  };

  const report = quoteReports.find(r => r.quote_id === quote.id);
  const jobMaterials = materialLineItems.filter(m => m.quote_id === quote.id);
  const onlineMats = jobMaterials.filter(m => m.source === 'Online');
  const deliveredCount = onlineMats.filter(m => m.online_order_status === 'Delivered').length;
  const missingEta = onlineMats.filter(m => !m.eta).length;

  const tradeDateValues = Object.values(quote.trade_start_dates || {}).map(extractDate).filter(Boolean);
  const earliestTrade = tradeDateValues.map(d => safeDate(d)).filter(Boolean).sort((a, b) => a - b)[0];
  const latestStartDate = [...tradeDateValues].sort().pop();

  const hasEtaConflict = onlineMats.some(m => {
    if (!m.eta || !earliestTrade) return false;
    const d = safeDate(m.eta);
    return d && d > earliestTrade;
  });

  const hasIssue = missingEta > 0 || hasEtaConflict;
  const isActive = earliestTrade && earliestTrade <= new Date();
  const p2Pending = report?.payment_1_verified && !report?.payment_2_verified;
  const missingContract = !quote.customer_signature && !quote.signed_contract_url;

  const borderColor = hasEtaConflict ? 'border-rose-300' : hasIssue ? 'border-amber-200' : 'border-border';

  return (
    <Card className={`border ${borderColor}`}>
      <div className="p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="font-semibold text-sm">{quote.customer_name}</span>
              <StatusPill status={quote.status} />
              {isActive && <span className="text-xs bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full font-medium">🔨 Active</span>}
              {hasEtaConflict && <span className="text-xs bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full font-medium">⚡ ETA Conflict</span>}
              {!hasEtaConflict && missingEta > 0 && <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">⚠️ Missing ETA</span>}
              {p2Pending && <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full font-medium">💰 P2 Pending</span>}
              {missingContract && <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium">📋 No Contract</span>}
              {/* VOC status badge / actions */}
              {(() => {
                const voc = quote.voc_review_status || 'none';
                if (voc === 'approved') return <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-medium flex items-center gap-1"><Star className="w-3 h-3" />VOC Approved ✓</span>;
                if (voc === 'declined') return <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium flex items-center gap-1"><Star className="w-3 h-3" />VOC Declined</span>;
                // 'none' or 'requested' — PM can send VOC directly or approve/decline
                return (
                  <span className="inline-flex items-center gap-1">
                    {voc === 'requested' && <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium flex items-center gap-1"><Star className="w-3 h-3" />VOC Sent</span>}
                    {vocLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" /> : (
                      <>
                        <button onClick={() => handleVocAction('approved')} title="Send VOC survey to customer now" className="text-xs bg-emerald-100 text-emerald-700 hover:bg-emerald-200 px-2 py-0.5 rounded-full font-medium flex items-center gap-1 transition-colors"><CheckCircle2 className="w-3 h-3" />{voc === 'none' ? 'Send VOC' : 'Approve & Send'}</button>
                        <button onClick={() => handleVocAction('declined')} title="Mark customer not ready for VOC" className="text-xs bg-red-100 text-red-700 hover:bg-red-200 px-2 py-0.5 rounded-full font-medium flex items-center gap-1 transition-colors"><XCircle className="w-3 h-3" />Not Ready</button>
                      </>
                    )}
                  </span>
                );
              })()}
            </div>
            <p className="text-xs text-muted-foreground">{quote.quote_number} · {quote.renovation_type} · {quote.customer_address}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => { setShowNote(n => !n); if (!expanded) setExpanded(true); }}
              className={`p-1.5 rounded hover:bg-muted transition-colors ${showNote ? 'text-primary' : 'text-muted-foreground'}`}
              title="Add note"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1 text-amber-700 border-amber-200 hover:bg-amber-50"
              onClick={() => setShowRoughMaterials(true)}
            >
              <Hammer className="w-3 h-3" />Rough Materials
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="h-7 text-xs gap-1"
              onClick={() => setShowDetail(true)}
            >
              <FileText className="w-3 h-3" />Details
            </Button>
            <Link to={`/quote/${quote.id}`}>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1"><ExternalLink className="w-3 h-3" />Open</Button>
            </Link>
            <button onClick={() => setExpanded(e => !e)} className="text-muted-foreground hover:text-foreground transition-colors p-1">
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <JobProgressBar quote={quote} materialLineItems={jobMaterials} report={report} />

        {/* Quick Stats Row */}
        <div className="flex flex-wrap gap-3 mt-3 text-xs">
          {latestStartDate && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <CalendarDays className="w-3.5 h-3.5" />
              {earliestTrade ? `Starts ${safeFormat(earliestTrade, 'MMM d')}` : `Latest: ${safeFormat(latestStartDate)}`}
            </span>
          )}
          {onlineMats.length > 0 && (
            <span className={`flex items-center gap-1 ${deliveredCount === onlineMats.length ? 'text-emerald-700' : 'text-amber-700'}`}>
              <Package className="w-3.5 h-3.5" />
              {deliveredCount}/{onlineMats.length} delivered
            </span>
          )}
          {quote.store_name && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <HardHat className="w-3.5 h-3.5" />
              {quote.store_name}
            </span>
          )}
          {quote.sales_rep_name && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <User className="w-3.5 h-3.5" />
              Rep: {quote.sales_rep_name}
            </span>
          )}
        </div>
      </div>

      {showRoughMaterials && (
        <RoughMaterialsEditModal
          quote={quote}
          open={showRoughMaterials}
          onClose={() => setShowRoughMaterials(false)}
        />
      )}

      {showDetail && (
        <JobDetailDrawer
          quote={quote}
          onClose={() => setShowDetail(false)}
        />
      )}

      {/* Expanded Detail */}
      {expanded && (
        <div className="border-t px-4 py-3 bg-muted/20 space-y-3">
          <EtaConflicts quote={quote} materialLineItems={materialLineItems} />

          {missingEta > 0 && (
            <div>
              <p className="text-xs font-semibold text-amber-700 mb-1.5 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />Missing Material ETA ({missingEta})
              </p>
              <div className="space-y-1">
                {onlineMats.filter(m => !m.eta).map(m => (
                  <p key={m.id} className="text-xs text-muted-foreground pl-2 border-l-2 border-amber-300">
                    {m.material}{m.sku ? ` (${m.sku})` : ''}
                  </p>
                ))}
              </div>
            </div>
          )}

          {quote.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Trade Schedule</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(quote.trade_start_dates).filter(([, v]) => extractDate(v)).map(([trade, date]) => {
                  const tradeDate = safeDate(date);
                  const isPast = tradeDate && tradeDate < new Date();
                  return (
                    <span key={trade} className={`text-xs border rounded-md px-2 py-1 ${isPast ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-card border-border'}`}>
                      <span className="font-medium">{trade}:</span> {safeFormat(date, 'MMM d, yyyy')}
                      {isPast && ' ✓'}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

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

          <PMChecklist
            quoteId={quote.id}
            checklist={quote.pm_checklist || {}}
            onUpdate={(updated) => setQuote(q => ({ ...q, pm_checklist: updated }))}
          />

          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 flex items-center gap-1">
              <FileText className="w-3.5 h-3.5" />Scheduling Notes
            </p>
            {quote.scheduling_notes?.length > 0 && (
              <p className="text-xs text-foreground bg-card border rounded-md px-3 py-2 mb-1.5">
                {quote.scheduling_notes[quote.scheduling_notes.length - 1]?.text}
                <span className="text-muted-foreground ml-2">— {quote.scheduling_notes[quote.scheduling_notes.length - 1]?.author}</span>
              </p>
            )}
            {showNote && (
              <QuickNote
                quoteId={quote.id}
                currentNotes={quote.scheduling_notes}
                onSaved={(notes) => {
                  setQuote(q => ({ ...q, scheduling_notes: notes }));
                  setShowNote(false);
                }}
              />
            )}
            {!showNote && (
              <button onClick={() => setShowNote(true)} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mt-1">
                <Pencil className="w-3 h-3" /> Add note
              </button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

// ── Main View ─────────────────────────────────────────────────────────────────

export default function ProjectManagerView({ quotes, quoteReports, materialLineItems, roughMaterialLists }) {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('my_jobs');
  const [activeAction, setActiveAction] = useState(null);
  const [sortBy, setSortBy] = useState('start_asc');

  const isAdmin = user?.role === 'admin';

  const myJobs = useMemo(() => {
    if (!user) return [];
    return quotes.filter(q =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      q.is_active !== false &&
      (isAdmin || q.project_manager_email?.toLowerCase() === user.email?.toLowerCase())
    );
  }, [quotes, user, isAdmin]);

  // P2 verified = payment_2_verified is true on the associated report
  const myActiveJobs = useMemo(() =>
    myJobs.filter(q => quoteReports.find(r => r.quote_id === q.id)?.payment_2_verified),
    [myJobs, quoteReports]
  );

  const allSoldJobs = useMemo(() =>
    quotes.filter(q => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && q.is_active !== false),
    [quotes]
  );

  const sourceJobs = filter === 'my_jobs' ? myActiveJobs : filter === 'my_jobs_all' ? myJobs : allSoldJobs;

  const buckets = useMemo(() => buildBuckets(myJobs, roughMaterialLists), [myJobs, roughMaterialLists]);

  const activeBucket = activeAction ? buckets.find(b => b.key === activeAction) : null;

  const filtered = useMemo(() => {
    let jobs = sourceJobs;
    // Action drilldown filter
    if (activeBucket) jobs = jobs.filter(q => activeBucket.ids.has(q.id));
    // Search filter
    if (search) {
      const s = search.toLowerCase();
      jobs = jobs.filter(q =>
        q.customer_name?.toLowerCase().includes(s) ||
        q.quote_number?.toLowerCase().includes(s) ||
        q.renovation_type?.toLowerCase().includes(s) ||
        q.customer_address?.toLowerCase().includes(s)
      );
    }
    // Sort jobs per the selected sort option. Jobs without the relevant date
    // always sink to the bottom so the list stays useful.
    const earliestStart = (q) => {
      const dates = Object.values(q.trade_start_dates || {}).map(extractDate).filter(Boolean).map(d => safeDate(d)).filter(Boolean);
      return dates.length ? dates.sort((a, b) => a - b)[0].getTime() : null;
    };
    const cmpNullsLast = (a, b, dir) => {
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return dir === 'asc' ? a - b : b - a;
    };
    return [...jobs].sort((a, b) => {
      switch (sortBy) {
        case 'start_desc':
          return cmpNullsLast(earliestStart(a), earliestStart(b), 'desc');
        case 'customer_asc':
          return (a.customer_name || '').localeCompare(b.customer_name || '');
        case 'customer_desc':
          return (b.customer_name || '').localeCompare(a.customer_name || '');
        case 'updated_desc': {
          const av = new Date(a.updated_date || 0).getTime();
          const bv = new Date(b.updated_date || 0).getTime();
          return bv - av;
        }
        case 'quote_asc':
          return (a.quote_number || '').localeCompare(b.quote_number || '');
        case 'start_asc':
        default:
          return cmpNullsLast(earliestStart(a), earliestStart(b), 'asc');
      }
    });
  }, [sourceJobs, search, activeBucket, sortBy]);

  const roughNotApprovedCount = useMemo(() => buckets.find(b => b.key === 'rough_not_approved')?.ids.size ?? 0, [buckets]);
  const vocNotSentCount = useMemo(() => buckets.find(b => b.key === 'voc_not_sent')?.ids.size ?? 0, [buckets]);

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={HardHat} label="Ongoing Jobs" value={myActiveJobs.length} color="bg-teal-50 text-teal-600" />
        <StatCard icon={Hammer} label="Rough Materials Not Approved" value={roughNotApprovedCount} color="bg-amber-50 text-amber-600" />
        <StatCard icon={Star} label="VOC Not Sent" value={vocNotSentCount} color="bg-purple-50 text-purple-600" />
      </div>

      {/* Outstanding Actions — clickable to drilldown */}
      <OutstandingActionsBanner buckets={buckets} activeAction={activeAction} onActionClick={setActiveAction} />

      {/* Charts — between outstanding actions and the job list */}
      <PMCharts quotes={quotes} quoteReports={quoteReports} />

      {/* Filter + Search + Sort */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => { setFilter('my_jobs'); setActiveAction(null); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${filter === 'my_jobs' ? 'bg-teal-500 text-white border-teal-500' : 'bg-card border-border text-muted-foreground hover:border-teal-400'}`}
          >
            Ongoing Jobs ({myActiveJobs.length})
          </button>
          <button
            onClick={() => { setFilter('my_jobs_all'); setActiveAction(null); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${filter === 'my_jobs_all' ? 'bg-teal-600 text-white border-teal-600' : 'bg-card border-border text-muted-foreground hover:border-teal-400'}`}
          >
            Assigned - Not started ({myJobs.length})
          </button>
          <button
            onClick={() => { setFilter('all_sold'); setActiveAction(null); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${filter === 'all_sold' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
          >
            All Projects ({allSoldJobs.length})
          </button>
        </div>
        <div className="flex items-center gap-2">
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="h-9 w-[180px] text-sm">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="start_asc">Start Date (earliest)</SelectItem>
              <SelectItem value="start_desc">Start Date (latest)</SelectItem>
              <SelectItem value="customer_asc">Customer (A–Z)</SelectItem>
              <SelectItem value="customer_desc">Customer (Z–A)</SelectItem>
              <SelectItem value="updated_desc">Recently updated</SelectItem>
              <SelectItem value="quote_asc">Quote number</SelectItem>
            </SelectContent>
          </Select>
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search jobs..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9 text-sm" />
          </div>
        </div>
      </div>

      {/* Job List */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <UserCog className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground font-medium">No projects found</p>
          <p className="text-sm text-muted-foreground mt-1">
            {activeAction
              ? <span>No jobs match this filter. <button onClick={() => setActiveAction(null)} className="underline text-primary">Clear filter</button></span>
              : filter === 'my_jobs' ? 'No P2-verified jobs assigned to you. Switch to "Assigned - Not started" to see all your assigned projects.' : filter === 'my_jobs_all' ? 'No jobs assigned to you as PM.' : 'No sold jobs match your search.'}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(q => (
            <JobCard
              key={q.id}
              quote={q}
              materialLineItems={materialLineItems}
              quoteReports={quoteReports}
            />
          ))}
        </div>
      )}
    </div>
  );
}