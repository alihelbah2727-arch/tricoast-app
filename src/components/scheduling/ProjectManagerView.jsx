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
  User, CheckCircle2, XCircle, Pencil, Send, Loader2, Zap
} from 'lucide-react';
import StatusPill from '@/components/StatusPill';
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

function OutstandingActionsBanner({ jobs, materialLineItems, quoteReports }) {
  const buckets = useMemo(() => {
    const missing_contract = jobs.filter(q => !q.customer_signature && !q.signed_contract_url);
    const unscheduled_trades = jobs.filter(q => !q.trade_start_dates || Object.keys(q.trade_start_dates).length === 0);
    const missing_materials = jobs.filter(q => {
      const mats = materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online' && !m.eta);
      return mats.length > 0;
    });
    const p2_pending = jobs.filter(q => {
      const r = quoteReports.find(r => r.quote_id === q.id);
      return r?.payment_1_verified && !r?.payment_2_verified;
    });
    const doc_flagged = jobs.filter(q => q.documentation_status === 'flagged');
    const eta_conflicts = jobs.filter(q => {
      const tradeDates = Object.values(q.trade_start_dates || {}).map(extractDate).filter(Boolean);
      if (!tradeDates.length) return false;
      const earliestTrade = tradeDates.map(d => safeDate(d)).filter(Boolean).sort((a, b) => a - b)[0];
      if (!earliestTrade) return false;
      const mats = materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online' && m.eta);
      return mats.some(m => {
        const etaDate = safeDate(m.eta);
        return etaDate && etaDate > earliestTrade;
      });
    });

    return [
      { key: 'missing_contract', label: 'Missing Signed Contract', count: missing_contract.length, color: 'text-red-600 bg-red-50 border-red-200', icon: XCircle },
      { key: 'unscheduled', label: 'No Trades Scheduled', count: unscheduled_trades.length, color: 'text-orange-600 bg-orange-50 border-orange-200', icon: CalendarDays },
      { key: 'eta_conflict', label: 'Material Arrives After Trade Start', count: eta_conflicts.length, color: 'text-rose-600 bg-rose-50 border-rose-200', icon: Zap },
      { key: 'missing_mat_eta', label: 'Missing Material ETA', count: missing_materials.length, color: 'text-amber-600 bg-amber-50 border-amber-200', icon: Package },
      { key: 'p2_pending', label: 'P2 Payment Pending', count: p2_pending.length, color: 'text-purple-600 bg-purple-50 border-purple-200', icon: Clock },
      { key: 'doc_flagged', label: 'Documentation Flagged', count: doc_flagged.length, color: 'text-slate-600 bg-slate-50 border-slate-200', icon: AlertTriangle },
    ].filter(b => b.count > 0);
  }, [jobs, materialLineItems, quoteReports]);

  if (!buckets.length) {
    return (
      <Card className="p-4 flex items-center gap-3 border-emerald-200 bg-emerald-50">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
        <p className="text-sm font-medium text-emerald-800">All jobs are on track — no outstanding actions.</p>
      </Card>
    );
  }

  return (
    <Card className="p-4">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-1.5">
        <AlertTriangle className="w-3.5 h-3.5" /> Outstanding Actions
      </p>
      <div className="flex flex-wrap gap-2">
        {buckets.map(b => (
          <span key={b.key} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${b.color}`}>
            <b.icon className="w-3.5 h-3.5" />
            {b.count} · {b.label}
          </span>
        ))}
      </div>
    </Card>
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
    .filter(m => {
      const etaDate = safeDate(m.eta);
      return etaDate && etaDate > earliestTrade;
    })
    .map(m => {
      const etaDate = safeDate(m.eta);
      const diff = differenceInDays(etaDate, earliestTrade);
      return { ...m, diff };
    });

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

// ── JobCard ───────────────────────────────────────────────────────────────────

function JobCard({ quote: initialQuote, materialLineItems, quoteReports }) {
  const [expanded, setExpanded] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [quote, setQuote] = useState(initialQuote);

  const report = quoteReports.find(r => r.quote_id === quote.id);
  const jobMaterials = materialLineItems.filter(m => m.quote_id === quote.id);
  const onlineMats = jobMaterials.filter(m => m.source === 'Online');
  const deliveredCount = onlineMats.filter(m => m.online_order_status === 'Delivered').length;
  const missingEta = onlineMats.filter(m => !m.eta).length;

  const tradeDateValues = Object.values(quote.trade_start_dates || {}).map(extractDate).filter(Boolean);
  const earliestTrade = tradeDateValues.map(d => safeDate(d)).filter(Boolean).sort((a, b) => a - b)[0];

  const latestStartDate = tradeDateValues.sort().pop();
  const hasEtaConflict = onlineMats.some(m => {
    if (!m.eta || !earliestTrade) return false;
    const etaDate = safeDate(m.eta);
    return etaDate && etaDate > earliestTrade;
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
            <Link to={`/quote/${quote.id}`}>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1"><ExternalLink className="w-3 h-3" />Open</Button>
            </Link>
            <button onClick={() => setExpanded(e => !e)} className="text-muted-foreground hover:text-foreground transition-colors p-1">
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
        </div>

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

      {/* Expanded Detail */}
      {expanded && (
        <div className="border-t px-4 py-3 bg-muted/20 space-y-3">

          {/* ETA Conflicts */}
          <EtaConflicts quote={quote} materialLineItems={materialLineItems} />

          {/* Missing ETA */}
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

          {/* Trade Schedule */}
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

          {/* Payment Status */}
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

          {/* Latest Scheduling Note + Quick Note */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1"><FileText className="w-3.5 h-3.5" />Scheduling Notes</span>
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

export default function ProjectManagerView({ quotes, quoteReports, materialLineItems }) {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('my_jobs');

  const isAdmin = user?.role === 'admin';

  const myJobs = useMemo(() => {
    if (!user) return [];
    return quotes.filter(q =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      q.is_active !== false &&
      (isAdmin || q.project_manager_email?.toLowerCase() === user.email?.toLowerCase())
    );
  }, [quotes, user, isAdmin]);

  const allSoldJobs = useMemo(() =>
    quotes.filter(q => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && q.is_active !== false),
    [quotes]
  );

  const sourceJobs = filter === 'my_jobs' ? myJobs : allSoldJobs;

  const filtered = useMemo(() => {
    if (!search) return sourceJobs;
    const s = search.toLowerCase();
    return sourceJobs.filter(q =>
      q.customer_name?.toLowerCase().includes(s) ||
      q.quote_number?.toLowerCase().includes(s) ||
      q.renovation_type?.toLowerCase().includes(s) ||
      q.customer_address?.toLowerCase().includes(s)
    );
  }, [sourceJobs, search]);

  const materialIssues = myJobs.filter(q => {
    const mats = materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online' && !m.eta);
    return mats.length > 0;
  });

  const p2Pending = myJobs.filter(q => {
    const r = quoteReports.find(r => r.quote_id === q.id);
    return r?.payment_1_verified && !r?.payment_2_verified;
  });

  const etaConflicts = myJobs.filter(q => {
    const tradeDates = Object.values(q.trade_start_dates || {}).map(extractDate).filter(Boolean);
    if (!tradeDates.length) return false;
    const earliestTrade = tradeDates.map(d => safeDate(d)).filter(Boolean).sort((a, b) => a - b)[0];
    if (!earliestTrade) return false;
    return materialLineItems
      .filter(m => m.quote_id === q.id && m.source === 'Online' && m.eta)
      .some(m => { const d = safeDate(m.eta); return d && d > earliestTrade; });
  });

  return (
    <div className="space-y-5">
      {/* PM Banner */}
      <div className="flex items-center gap-3 p-4 bg-teal-50 border border-teal-200 rounded-xl">
        <UserCog className="w-5 h-5 text-teal-600 shrink-0" />
        <div>
          <p className="text-sm font-semibold text-teal-900">Project Manager View</p>
          <p className="text-xs text-teal-700">
            {isAdmin
              ? `Viewing all ${allSoldJobs.length} active sold jobs across all PMs.`
              : myJobs.length > 0
                ? `You are assigned as PM on ${myJobs.length} active project${myJobs.length !== 1 ? 's' : ''}.`
                : 'No projects are currently assigned to you as Project Manager.'}
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={HardHat} label="My Active Jobs" value={myJobs.length} color="bg-teal-50 text-teal-600" />
        <StatCard icon={Zap} label="ETA Conflicts" value={etaConflicts.length} color="bg-rose-50 text-rose-600" />
        <StatCard icon={Clock} label="P2 Payment Pending" value={p2Pending.length} color="bg-purple-50 text-purple-600" />
      </div>

      {/* Outstanding Actions */}
      <OutstandingActionsBanner jobs={myJobs} materialLineItems={materialLineItems} quoteReports={quoteReports} />

      {/* Filter + Search */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div className="flex gap-2">
          <button
            onClick={() => setFilter('my_jobs')}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${filter === 'my_jobs' ? 'bg-teal-500 text-white border-teal-500' : 'bg-card border-border text-muted-foreground hover:border-teal-400'}`}
          >
            My Jobs ({myJobs.length})
          </button>
          <button
            onClick={() => setFilter('all_sold')}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${filter === 'all_sold' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
          >
            All Sold Jobs ({allSoldJobs.length})
          </button>
        </div>
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search jobs..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9 text-sm" />
        </div>
      </div>

      {/* Job List */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <UserCog className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground font-medium">No projects found</p>
          <p className="text-sm text-muted-foreground mt-1">
            {filter === 'my_jobs' ? 'Ask an admin or scheduling team to assign you as PM on a quote.' : 'No sold jobs match your search.'}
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