import React, { useState, useMemo, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertTriangle, RefreshCw, Loader2, Search, ArrowRight,
  Users, FileText, UserX, CheckCircle2, ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';

const STATUS_TONE = {
  // quotes
  New: 'text-slate-600 bg-slate-100',
  Pending: 'text-amber-700 bg-amber-50',
  Sent: 'text-blue-700 bg-blue-50',
  Sold: 'text-emerald-700 bg-emerald-50',
  'Sold Paid in Full': 'text-emerald-700 bg-emerald-50',
  Cancelled: 'text-red-700 bg-red-50',
  // leads
  'In Progress': 'text-blue-700 bg-blue-50',
  Lost: 'text-red-700 bg-red-50',
  'No Opportunity': 'text-slate-600 bg-slate-100',
};

function StatusPills({ counts }) {
  return (
    <div className="flex flex-wrap gap-1">
      {Object.entries(counts || {}).map(([status, n]) => (
        <span key={status} className={`px-1.5 py-0.5 rounded-full text-[11px] font-medium ${STATUS_TONE[status] || 'text-slate-600 bg-slate-100'}`}>
          {status}: {n}
        </span>
      ))}
    </div>
  );
}

export default function ReassignmentTool() {
  const { user } = useAuth();
  const canReassign = user?.role === 'admin' || user?.role === 'sales_manager';
  const [loading, setLoading] = useState(true);
  const [quotes, setQuotes] = useState([]);
  const [leads, setLeads] = useState([]);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [busyFor, setBusyFor] = useState(null);
  const [targets, setTargets] = useState({}); // orphan email -> selected userId

  const loadAll = async () => {
    setLoading(true);
    try {
      const [q, l, userRes] = await Promise.all([
        base44.entities.Quote.list('-updated_date', 5000),
        base44.entities.Lead.list('-updated_date', 5000),
        base44.functions.invoke('listAllUsers'),
      ]);
      setQuotes(q);
      setLeads(l);
      setUsers(userRes?.data?.users || userRes?.users || []);
    } catch (e) {
      toast.error('Failed to load records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []);

  const liveEmails = useMemo(
    () => new Set((users || []).map(u => (u.email || '').toLowerCase().trim()).filter(Boolean)),
    [users]
  );

  // Orphan rollups: reps whose email appears on quotes/leads but isn't a live user
  const orphans = useMemo(() => {
    const map = {};
    const touch = (email, name) => {
      const e = (email || '').toLowerCase().trim();
      if (!e || liveEmails.has(e)) return null;
      if (!map[e]) map[e] = { email: e, name: name || '', quotes: 0, leads: 0, quoteStatuses: {}, leadStatuses: {} };
      if (!map[e].name && name) map[e].name = name;
      return map[e];
    };
    quotes.forEach(q => {
      const r = touch(q.sales_rep_email, q.sales_rep_name);
      if (!r) return;
      r.quotes++;
      r.quoteStatuses[q.status] = (r.quoteStatuses[q.status] || 0) + 1;
    });
    leads.forEach(l => {
      const r = touch(l.assigned_to_email, l.assigned_to_name);
      if (!r) return;
      r.leads++;
      r.leadStatuses[l.status] = (r.leadStatuses[l.status] || 0) + 1;
    });
    return Object.values(map).sort((a, b) => (b.quotes + b.leads) - (a.quotes + a.leads));
  }, [quotes, leads, liveEmails]);

  const filtered = useMemo(() => {
    if (!search.trim()) return orphans;
    const s = search.toLowerCase();
    return orphans.filter(o => o.email.includes(s) || o.name.toLowerCase().includes(s));
  }, [orphans, search]);

  // Live users that make sense to reassign to (any active user)
  const liveReps = useMemo(
    () => (users || []).filter(u => u.email).sort((a, b) => (a.full_name || a.email || '').localeCompare(b.full_name || b.email || '')),
    [users]
  );

  const reassign = async (orph) => {
    const targetId = targets[orph.email];
    const target = liveReps.find(u => u.id === targetId);
    if (!target) { toast.error('Pick a target staff member first'); return; }
    const tEmail = (target.email || '').toLowerCase().trim();
    const tName = target.full_name || target.email;
    if (!window.confirm(
      `Reassign all of ${orph.name || orph.email}'s records to ${tName}?\n\n` +
      `This will update ${orph.quotes} quote(s) and ${orph.leads} lead(s).`
    )) return;
    setBusyFor(orph.email);
    try {
      const [qRes, lRes] = await Promise.all([
        orph.quotes > 0
          ? base44.entities.Quote.updateMany(
              { sales_rep_email: orph.email },
              { $set: { sales_rep_email: tEmail, sales_rep_name: tName } }
            )
          : Promise.resolve({ modifiedCount: 0 }),
        orph.leads > 0
          ? base44.entities.Lead.updateMany(
              { assigned_to_email: orph.email },
              { $set: { assigned_to_email: tEmail, assigned_to_name: tName } }
            )
          : Promise.resolve({ modifiedCount: 0 }),
      ]);
      toast.success(`Reassigned ${qRes.modifiedCount ?? 0} quotes + ${lRes.modifiedCount ?? 0} leads to ${tName}`);
      setTargets(prev => { const n = { ...prev }; delete n[orph.email]; return n; });
      await loadAll();
    } catch (e) {
      toast.error('Reassign failed: ' + (e.message || 'unknown error'));
    } finally {
      setBusyFor(null);
    }
  };

  if (!canReassign) {
    return (
      <div className="rounded-xl border bg-card p-10 text-center max-w-xl mx-auto mt-10">
        <ShieldCheck className="w-8 h-8 mx-auto text-muted-foreground mb-3" />
        <p className="font-semibold">Admins & Sales Managers only</p>
        <p className="text-sm text-muted-foreground mt-1">
          Reassigning jobs from departed employees requires an Admin or Sales Manager account.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <UserX className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-xl font-bold">Reassignment Tool</h1>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Recover jobs left behind by deleted or inactive employees. The tool detects
            quotes and leads whose sales-rep assignment no longer matches a live user,
            and lets you bulk-reassign them to current staff — nothing gets stranded.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Filter by departed rep name/email…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-8 h-9"
          />
        </div>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={loadAll} disabled={loading}>
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground gap-2">
          <Loader2 className="w-5 h-5 animate-spin" /> Scanning quotes, leads, and live users…
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center">
          <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500 mb-2" />
          <p className="font-semibold text-foreground">No orphaned jobs</p>
          <p className="text-sm text-muted-foreground">Every quote and lead is assigned to a current staff member.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(orph => (
            <div key={orph.email} className="rounded-xl border bg-card shadow-sm overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-center gap-3 p-4">
                {/* Rep identity */}
                <div className="flex items-center gap-3 min-w-0 md:w-72">
                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 shrink-0">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate">{orph.name || '(no name)'}</p>
                    <p className="text-xs text-muted-foreground truncate">{orph.email}</p>
                  </div>
                </div>

                {/* Counts */}
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span className="text-xs font-semibold">{orph.quotes} quote{orph.quotes !== 1 ? 's' : ''}</span>
                    {orph.quotes > 0 && <StatusPills counts={orph.quoteStatuses} />}
                  </div>
                  {orph.leads > 0 && (
                    <div className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span className="text-xs font-semibold">{orph.leads} lead{orph.leads !== 1 ? 's' : ''}</span>
                      <StatusPills counts={orph.leadStatuses} />
                    </div>
                  )}
                </div>

                {/* Reassign controls */}
                <div className="flex items-center gap-2 shrink-0">
                  <ArrowRight className="w-4 h-4 text-muted-foreground hidden md:block" />
                  <select
                    className="h-9 text-sm border border-input rounded-md px-2 bg-transparent max-w-[220px] focus:outline-none focus:ring-1 focus:ring-ring"
                    value={targets[orph.email] || ''}
                    onChange={e => setTargets(prev => ({ ...prev, [orph.email]: e.target.value }))}
                  >
                    <option value="">Reassign to…</option>
                    {liveReps.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.full_name || u.email}{u.role ? ` · ${u.role}` : ''}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    className="gap-1.5"
                    onClick={() => reassign(orph)}
                    disabled={busyFor === orph.email || !targets[orph.email]}
                  >
                    {busyFor === orph.email
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : <ArrowRight className="w-3.5 h-3.5" />}
                    Reassign
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {filtered.length} departed rep{filtered.length !== 1 ? 's' : ''} detected · {orphans.reduce((s, o) => s + o.quotes + o.leads, 0)} total jobs recoverable.
        </p>
      )}
    </div>
  );
}