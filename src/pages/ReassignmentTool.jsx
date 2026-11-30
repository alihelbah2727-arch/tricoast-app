import React, { useState, useMemo, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useAllUsers } from '@/lib/useAllUsers';
import { canAssignLeads } from '@/lib/leadAssignment';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertTriangle, RefreshCw, Loader2, Search, ArrowRight,
  Users, FileText, UserX, CheckCircle2, ArrowLeftRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatPersonName } from '@/lib/displayName';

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
  const [loading, setLoading] = useState(true);
  const [quotes, setQuotes] = useState([]);
  const [leads, setLeads] = useState([]);
  const { user: currentUser } = useAuth();
  const canReassign = canAssignLeads(currentUser);
  const { data: users = [] } = useAllUsers();
  const [search, setSearch] = useState('');
  const [busyFor, setBusyFor] = useState(null);
  const [targets, setTargets] = useState({}); // orphan email -> selected userId
  const [expanded, setExpanded] = useState({}); // orphan email -> bool (split view open)
  const [rowTargets, setRowTargets] = useState({}); // `${entity}|${id}` -> selected userId
  const [busyRow, setBusyRow] = useState(null);
  const [mode, setMode] = useState('departed'); // 'departed' | 'active'

  const loadAll = async () => {
    setLoading(true);
    try {
      const [q, l] = await Promise.all([
        base44.entities.Quote.list('-updated_date', 5000),
        base44.entities.Lead.list('-updated_date', 5000),
      ]);
      setQuotes(q);
      setLeads(l);
    } catch (e) {
      toast.error('Failed to load records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { if (canReassign) loadAll(); }, []);

  const liveEmails = useMemo(
    () => new Set((users || []).map(u => (u.email || '').toLowerCase().trim()).filter(Boolean)),
    [users]
  );

  // Rep rollups: every rep (live or orphan) that owns or originated quotes/leads.
  // A departed user is surfaced not only when records are still assigned to them,
  // but also when they CREATED records (created_by) — so a deleted user's
  // portfolio (e.g. leads a sales manager created and assigned to others) still
  // appears in the Departed Reps tab for review/reassignment.
  const reps = useMemo(() => {
    const map = {};
    const nameFromEmail = (email) => {
      const local = (email.split('@')[0] || '').replace(/[._+-]+/g, ' ').trim();
      if (!local) return '';
      return local.split(' ').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
    };
    const touch = (email, name) => {
      const e = (email || '').toLowerCase().trim();
      if (!e) return null;
      if (!map[e]) map[e] = { email: e, name: name || '', quoteIds: new Set(), leadIds: new Set(), quoteStatuses: {}, leadStatuses: {}, isLive: liveEmails.has(e) };
      if (!map[e].name && name) map[e].name = name;
      return map[e];
    };
    const addQuote = (r, q) => {
      if (!r || r.quoteIds.has(q.id)) return;
      r.quoteIds.add(q.id);
      r.quoteStatuses[q.status] = (r.quoteStatuses[q.status] || 0) + 1;
    };
    const addLead = (r, l) => {
      if (!r || r.leadIds.has(l.id)) return;
      r.leadIds.add(l.id);
      r.leadStatuses[l.status] = (r.leadStatuses[l.status] || 0) + 1;
    };
    quotes.forEach(q => {
      addQuote(touch(q.sales_rep_email, q.sales_rep_name), q);
      const creator = (q.created_by || '').toLowerCase().trim();
      if (creator && !liveEmails.has(creator) && creator !== (q.sales_rep_email || '').toLowerCase().trim()) {
        addQuote(touch(creator, nameFromEmail(creator)), q);
      }
    });
    leads.forEach(l => {
      addLead(touch(l.assigned_to_email, l.assigned_to_name), l);
      const creator = (l.created_by || '').toLowerCase().trim();
      if (creator && !liveEmails.has(creator) && creator !== (l.assigned_to_email || '').toLowerCase().trim()) {
        addLead(touch(creator, nameFromEmail(creator)), l);
      }
    });
    return Object.values(map)
      .map(r => ({ ...r, quotes: r.quoteIds.size, leads: r.leadIds.size }))
      .sort((a, b) => (b.quotes + b.leads) - (a.quotes + a.leads));
  }, [quotes, leads, liveEmails]);

  const orphans = useMemo(() => reps.filter(r => !r.isLive), [reps]);
  const activeReps = useMemo(() => reps.filter(r => r.isLive && (r.quotes > 0 || r.leads > 0)), [reps]);

  const filtered = useMemo(() => {
    const base = mode === 'active' ? activeReps : orphans;
    if (!search.trim()) return base;
    const s = search.toLowerCase();
    return base.filter(o => o.email.includes(s) || o.name.toLowerCase().includes(s));
  }, [orphans, activeReps, mode, search]);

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
              { $or: [ { sales_rep_email: orph.email }, { created_by: orph.email } ] },
              { $set: { sales_rep_email: tEmail, sales_rep_name: tName } }
            )
          : Promise.resolve({ modifiedCount: 0 }),
        orph.leads > 0
          ? base44.entities.Lead.updateMany(
              { $or: [ { assigned_to_email: orph.email }, { created_by: orph.email } ] },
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

  // A departed rep's records are those currently assigned to them OR that they
  // created (created_by) — so a deleted user's originated portfolio is included
  // even when those records are now sitting under a different (live) rep.
  const orphanQuotes = (email) => quotes.filter(q => {
    const rep = (q.sales_rep_email || '').toLowerCase().trim();
    const cr = (q.created_by || '').toLowerCase().trim();
    return rep === email || cr === email;
  });
  const orphanLeads = (email) => leads.filter(l => {
    const rep = (l.assigned_to_email || '').toLowerCase().trim();
    const cr = (l.created_by || '').toLowerCase().trim();
    return rep === email || cr === email;
  });

  // Reassign a single quote or lead to a different rep — lets admins split
  // a departed rep's jobs across multiple people instead of one bulk move.
  const applyRow = async (entity, rec) => {
    const key = `${entity}|${rec.id}`;
    const targetId = rowTargets[key];
    const target = liveReps.find(u => u.id === targetId);
    if (!target) { toast.error('Pick a target staff member first'); return; }
    const tEmail = (target.email || '').toLowerCase().trim();
    const tName = target.full_name || target.email;
    setBusyRow(key);
    try {
      if (entity === 'quote') {
        await base44.entities.Quote.update(rec.id, { sales_rep_email: tEmail, sales_rep_name: tName });
        // A quote is usually tied to a lead — carry the lead along to the same
        // rep so the pipeline stays with the job, not stranded on the old owner.
        if (rec.lead_id) {
          try {
            await base44.entities.Lead.update(rec.lead_id, {
              assigned_to_email: tEmail,
              assigned_to_name: tName,
              assigned_at: new Date().toISOString(),
            });
          } catch (e) { /* lead may be missing or already moved — non-fatal */ }
        }
      } else {
        await base44.entities.Lead.update(rec.id, {
          assigned_to_email: tEmail,
          assigned_to_name: tName,
          assigned_at: new Date().toISOString(),
        });
        // Record the ownership change for accountability + manager alerts.
        try {
          await base44.functions.invoke('logLeadAssignmentChange', {
            lead_id: rec.id,
            old_rep_email: rec.assigned_to_email || '',
            new_rep_email: tEmail,
            source: 'Reassignment tool',
          });
        } catch (logErr) {
          console.warn('logLeadAssignmentChange failed:', logErr?.message || logErr);
        }
      }
      toast.success(`Reassigned ${entity} to ${tName}`);
      setRowTargets(prev => { const n = { ...prev }; delete n[key]; return n; });
      await loadAll();
    } catch (e) {
      toast.error('Reassign failed: ' + (e.message || 'unknown error'));
    } finally {
      setBusyRow(null);
    }
  };

  if (!canReassign) {
    return (
      <div className="max-w-xl mx-auto mt-12 rounded-xl border bg-card p-8 text-center">
        <AlertTriangle className="w-8 h-8 mx-auto text-amber-500 mb-3" />
        <p className="font-semibold text-foreground">Reassignment is a manager task</p>
        <p className="text-sm text-muted-foreground mt-1">
          Sales consultants cannot move leads or quotes to another rep. Ask your manager or an admin
          to reassign this work.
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
            Reassign quotes and leads between sales reps. Use <strong>Departed reps</strong> to
            recover jobs left behind by deleted or inactive employees, or <strong>Active reps</strong>
            to rebalance work across current staff — nothing gets stranded.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex rounded-lg border border-input p-0.5 bg-card">
          <button
            type="button"
            onClick={() => setMode('departed')}
            className={`h-8 px-3 rounded-md text-sm font-medium flex items-center gap-1.5 transition-colors ${mode === 'departed' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
          >
            <UserX className="w-3.5 h-3.5" /> Departed reps
          </button>
          <button
            type="button"
            onClick={() => setMode('active')}
            className={`h-8 px-3 rounded-md text-sm font-medium flex items-center gap-1.5 transition-colors ${mode === 'active' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" /> Active reps
          </button>
        </div>
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder={`Filter by ${mode === 'active' ? 'rep' : 'departed rep'} name/email…`}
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
          <p className="font-semibold text-foreground">
            {mode === 'active' ? 'No active reps with jobs' : 'No orphaned jobs'}
          </p>
          <p className="text-sm text-muted-foreground">
            {mode === 'active'
              ? 'No current staff members hold quotes or leads to reassign.'
              : 'Every quote and lead is assigned to a current staff member.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(orph => (
            <div key={orph.email} className="rounded-xl border bg-card shadow-sm overflow-hidden">
              <div className="flex flex-col md:flex-row md:items-center gap-3 p-4">
                {/* Rep identity */}
                <div className="flex items-center gap-3 min-w-0 md:w-72">
                  <div className={`p-2 rounded-lg border shrink-0 ${orph.isLive ? 'bg-blue-50 border-blue-200' : 'bg-amber-50 border-amber-200'}`}>
                    {orph.isLive
                      ? <Users className="w-4 h-4 text-blue-600" />
                      : <AlertTriangle className="w-4 h-4 text-amber-600" />}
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
                    {liveReps.filter(u => (u.email || '').toLowerCase().trim() !== orph.email).map(u => (
                      <option key={u.id} value={u.id}>
                        {formatPersonName(u.full_name) || u.email}{u.role ? ` · ${u.role}` : ''}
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
                    Reassign all
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => setExpanded(prev => ({ ...prev, [orph.email]: !prev[orph.email] }))}
                  >
                    {expanded[orph.email] ? 'Collapse' : 'Split…'}
                  </Button>
                </div>
              </div>

              {expanded[orph.email] && (
                <div className="border-t bg-muted/30 p-4 space-y-4">
                  <div className="text-xs text-muted-foreground">
                    Split this rep's jobs across different staff — pick a target for each row, then Apply.
                  </div>

                  {orphanQuotes(orph.email).length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                        Quotes · {orphanQuotes(orph.email).length}
                      </p>
                      <div className="space-y-1.5">
                        {orphanQuotes(orph.email).map(q => {
                          const key = `quote|${q.id}`;
                          return (
                            <div key={q.id} className="flex items-center gap-2 bg-card border rounded-md px-2 py-1.5">
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium truncate">{q.customer_name || q.quote_number || q.id}</p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  {q.quote_number || '—'} · {q.status || '—'}
                                  {(q.sales_rep_email || '').toLowerCase().trim() !== orph.email && q.sales_rep_email
                                    ? ` · now: ${q.sales_rep_email}` : ''}
                                </p>
                              </div>
                              <select
                                className="h-8 text-xs border border-input rounded-md px-2 bg-transparent max-w-[200px] focus:outline-none focus:ring-1 focus:ring-ring"
                                value={rowTargets[key] || ''}
                                onChange={e => setRowTargets(prev => ({ ...prev, [key]: e.target.value }))}
                              >
                                <option value="">Assign to…</option>
                                {liveReps.filter(u => (u.email || '').toLowerCase().trim() !== orph.email).map(u => (
                                  <option key={u.id} value={u.id}>{formatPersonName(u.full_name) || u.email}</option>
                                ))}
                              </select>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 px-2 text-xs"
                                onClick={() => applyRow('quote', q)}
                                disabled={busyRow === key || !rowTargets[key]}
                              >
                                {busyRow === key ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Apply'}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {orphanLeads(orph.email).length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                        Leads · {orphanLeads(orph.email).length}
                      </p>
                      <div className="space-y-1.5">
                        {orphanLeads(orph.email).map(l => {
                          const key = `lead|${l.id}`;
                          return (
                            <div key={l.id} className="flex items-center gap-2 bg-card border rounded-md px-2 py-1.5">
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium truncate">{l.customer_name || l.id}</p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  Lead #{l.lead_number || '—'} · {l.renovation_type || '—'} · {l.status || '—'}
                                  {(l.assigned_to_email || '').toLowerCase().trim() !== orph.email && l.assigned_to_email
                                    ? ` · now: ${l.assigned_to_email}` : ''}
                                </p>
                              </div>
                              <select
                                className="h-8 text-xs border border-input rounded-md px-2 bg-transparent max-w-[200px] focus:outline-none focus:ring-1 focus:ring-ring"
                                value={rowTargets[key] || ''}
                                onChange={e => setRowTargets(prev => ({ ...prev, [key]: e.target.value }))}
                              >
                                <option value="">Assign to…</option>
                                {liveReps.filter(u => (u.email || '').toLowerCase().trim() !== orph.email).map(u => (
                                  <option key={u.id} value={u.id}>{formatPersonName(u.full_name) || u.email}</option>
                                ))}
                              </select>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 px-2 text-xs"
                                onClick={() => applyRow('lead', l)}
                                disabled={busyRow === key || !rowTargets[key]}
                              >
                                {busyRow === key ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Apply'}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {orphanQuotes(orph.email).length === 0 && orphanLeads(orph.email).length === 0 && (
                    <p className="text-xs text-muted-foreground">No jobs for this rep.</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {filtered.length} {mode === 'active' ? 'active rep' : 'departed rep'}{filtered.length !== 1 ? 's' : ''} ·{' '}
          {(mode === 'active' ? activeReps : orphans).reduce((s, o) => s + o.quotes + o.leads, 0)} total jobs available to reassign.
        </p>
      )}
    </div>
  );
}