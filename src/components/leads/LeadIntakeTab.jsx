import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Inbox, Search, UserCircle2, ExternalLink, Mail, MailCheck, RefreshCw, Bot, Hand } from 'lucide-react';
import LeadDetailDialog from '@/components/leads/LeadDetailDialog';
import LeadOriginBadge from '@/components/leads/LeadOriginBadge';
import MetaLeadBadge from '@/components/leads/MetaLeadBadge';
import { filterIntakeLeads } from '@/lib/leadIntakeScope';
import { metaLeadType, isMetaLead } from '@/lib/metaLead';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import LeadIntakeSelectionBar from '@/components/leads/LeadIntakeSelectionBar';
import { formatPersonName } from '@/lib/displayName';

const STATUS_TONE = {
  New: 'bg-blue-50 text-blue-700',
  'In Progress': 'bg-amber-50 text-amber-700',
  'On Hold': 'bg-slate-100 text-slate-700',
  Pending: 'bg-purple-50 text-purple-700',
  Lost: 'bg-red-50 text-red-700',
  Sold: 'bg-emerald-50 text-emerald-700',
  'No Opportunity': 'bg-slate-100 text-slate-500',
};

export default function LeadIntakeTab() {
  const [search, setSearch] = useState('');
  const [originFilter, setOriginFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [consultantFilter, setConsultantFilter] = useState('all');
  const [leadTypeFilter, setLeadTypeFilter] = useState('all');
  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleting, setDeleting] = useState(false);
  const { user: currentUser } = useAuth();
  const [fetching, setFetching] = useState(false);
  const queryClient = useQueryClient();
  // Deleting a lead also removes the quotes raised from it, so it stays admin /
  // data-admin only — the same roles Lead.delete allows.
  const canDelete = ['admin', 'data_admin'].includes(currentUser?.role);

  const handleFetchNewLeads = async () => {
    setFetching(true);
    try {
      const res = await base44.functions.invoke('pollOutlookInboxForLeads', {});
      const result = res.data || {};
      await queryClient.invalidateQueries({ queryKey: ['lead-automation-intake'] });
      await queryClient.invalidateQueries({ queryKey: ['leads'] });
      // The poll function returns { success, polled, results: [...] }, where each
      // result.parse.results[] entry is either { created: true } or { skipped, reason }.
      // Count actually-created vs skipped leads so the toast reflects reality.
      const outcomes = (result.results || []).flatMap((r) => r?.parse?.results || []);
      const created = outcomes.filter((o) => o.created).length;
      const skipped = outcomes.filter((o) => o.skipped).length;
      if (created > 0) {
        toast.success(`Fetched ${created} new lead${created !== 1 ? 's' : ''}.`);
      } else if (skipped > 0) {
        toast.info(`Inbox polled — 0 new leads. ${skipped} email${skipped !== 1 ? 's' : ''} skipped (not a matching service type).`);
      } else {
        toast.info('No new lead emails found.');
      }
    } catch (err) {
      console.error('fetch new leads error', err);
      const msg = err?.response?.data?.error || err?.message || 'Failed to poll inbox.';
      toast.error(msg);
    } finally {
      setFetching(false);
    }
  };
  const { data: leads = [], isLoading } = useQuery({
    queryKey: ['lead-automation-intake'],
    queryFn: () => base44.entities.Lead.list('-created_date', 500),
  });

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) || null,
    [leads, selectedLeadId]
  );

  const handleLeadUpdate = (updated) => {
    queryClient.invalidateQueries({ queryKey: ['lead-automation-intake'] });
    queryClient.invalidateQueries({ queryKey: ['leads'] });
  };

  // Only leads the intake itself wrote: the Outlook/HD parser creates them with
  // the app's service identity and sets the source to 'Home Depot', 'Outlook
  // Email' or 'Repeat Customer'. A lead a rep typed into the app carries that
  // rep's own account (even when its source reads 'Home Depot'), so it never
  // appears here.
  const parsedLeads = useMemo(() => filterIntakeLeads(leads), [leads]);

  // The lead type shown in the table, used for both the column and the filter so
  // they always agree.
  const leadTypeOf = (l) => metaLeadType(l) || l.lead_type || l.renovation_type || l.project_type || '';

  const consultantOptions = useMemo(() => {
    const map = new Map();
    parsedLeads.forEach((l) => {
      if (l.assigned_to_email) map.set(l.assigned_to_email, l.assigned_to_name || l.assigned_to_email);
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [parsedLeads]);

  const leadTypeOptions = useMemo(
    () => Array.from(new Set(parsedLeads.map(leadTypeOf).filter(Boolean))).sort(),
    [parsedLeads]
  );

  const isAutomated = (l) => String(l.created_by || '').startsWith('service+');

  // Intake channel split: Meta lead-form imports vs. the Outlook inbox parser
  // (Home Depot / Outlook Email / Repeat Customer emails).
  const metaCount = useMemo(() => parsedLeads.filter(isMetaLead).length, [parsedLeads]);
  const outlookCount = parsedLeads.length - metaCount;

  const sourceLeads = useMemo(() => {
    if (sourceFilter === 'meta') return parsedLeads.filter(isMetaLead);
    if (sourceFilter === 'outlook') return parsedLeads.filter((l) => !isMetaLead(l));
    return parsedLeads;
  }, [parsedLeads, sourceFilter]);

  const byOrigin = useMemo(() => {
    if (originFilter === 'all') return sourceLeads;
    if (originFilter === 'automated') return sourceLeads.filter(isAutomated);
    if (originFilter === 'manual') return sourceLeads.filter((l) => !isAutomated(l));
    if (originFilter === 'unassigned') return sourceLeads.filter((l) => !l.assigned_to_email);
    return sourceLeads;
  }, [sourceLeads, originFilter]);

  const filtered = useMemo(() => {
    let rows = byOrigin;
    if (consultantFilter === '__unassigned') {
      rows = rows.filter((l) => !l.assigned_to_email);
    } else if (consultantFilter !== 'all') {
      rows = rows.filter((l) => l.assigned_to_email === consultantFilter);
    }
    if (leadTypeFilter !== 'all') {
      rows = rows.filter((l) => leadTypeOf(l) === leadTypeFilter);
    }
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((l) =>
      [l.customer_name, l.email, l.phone, l.store_number, l.store_name, l.renovation_type, l.assigned_to_name, l.assigned_to_email, l.booking_id, l.lead_number]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [byOrigin, search, consultantFilter, leadTypeFilter]);

  const assignedCount = filtered.filter((l) => l.assigned_to_email).length;
  const automatedCount = filtered.filter(isAutomated).length;
  const manualCount = filtered.length - automatedCount;

  const visibleIds = filtered.map((l) => l.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
  const someVisibleSelected = visibleIds.some((id) => selectedIds.includes(id));

  const toggleSelected = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) =>
      allVisibleSelected
        ? prev.filter((id) => !visibleIds.includes(id))
        : Array.from(new Set([...prev, ...visibleIds]))
    );
  };

  const handleDeleteSelected = async () => {
    const ids = selectedIds;
    if (!ids.length) return;
    setDeleting(true);
    try {
      await base44.functions.invoke('deleteLeadCascade', { lead_ids: ids });
      toast.success(`Deleted ${ids.length} lead${ids.length !== 1 ? 's' : ''}.`);
      if (selectedLeadId && ids.includes(selectedLeadId)) setSelectedLeadId(null);
      setSelectedIds([]);
      await queryClient.invalidateQueries({ queryKey: ['lead-automation-intake'] });
      await queryClient.invalidateQueries({ queryKey: ['leads'] });
      await queryClient.invalidateQueries({ queryKey: ['quotes'] });
    } catch (err) {
      console.error('delete leads error', err);
      toast.error(err?.response?.data?.error || err?.message || 'Failed to delete leads.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Inbox className="w-5 h-5 text-primary" /> Lead Intake
          </h2>
          <p className="text-sm text-muted-foreground">
            {filtered.length} leads · {automatedCount} automated · {manualCount} manual · {assignedCount} assigned · {filtered.length - assignedCount} unassigned
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search leads, stores, reps…"
              className="pl-9"
            />
          </div>
          <div className="flex items-center rounded-md border border-input bg-card p-0.5 shrink-0">
            {[
              { key: 'all', label: 'All', icon: null },
              { key: 'automated', label: 'Automated', icon: Bot },
              { key: 'manual', label: 'Manual', icon: Hand },
              { key: 'unassigned', label: 'Unassigned', icon: UserCircle2 },
            ].map((opt) => {
              const active = originFilter === opt.key;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setOriginFilter(opt.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                  title={`Show ${opt.label.toLowerCase()} leads only`}
                >
                  {Icon && <Icon className="w-3.5 h-3.5" />}
                  {opt.label}
                </button>
              );
            })}
          </div>
          <Button
            onClick={handleFetchNewLeads}
            disabled={fetching}
            className="shrink-0 gap-1.5"
            title="Poll the connected Outlook inbox for new Home Depot lead emails and parse them into leads"
          >
            <RefreshCw className={`w-4 h-4 ${fetching ? 'animate-spin' : ''}`} />
            {fetching ? 'Fetching…' : 'Fetch new leads'}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Source</span>
        <div className="flex items-center rounded-md border border-input bg-card p-0.5">
          {[
            { key: 'all', label: 'All', count: parsedLeads.length },
            { key: 'meta', label: 'Meta', count: metaCount },
            { key: 'outlook', label: 'Outlook', count: outlookCount },
          ].map((opt) => {
            const active = sourceFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setSourceFilter(opt.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors ${
                  active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
                title={`Show ${opt.label === 'All' ? 'leads from every source' : `${opt.label} leads only`}`}
              >
                {opt.label}
                <span className={`text-[11px] ${active ? 'opacity-80' : 'opacity-60'}`}>{opt.count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 sm:ml-2">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Consultant</span>
          <Select value={consultantFilter} onValueChange={setConsultantFilter}>
            <SelectTrigger className="h-8 w-[190px] text-xs">
              <SelectValue placeholder="All consultants" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All consultants</SelectItem>
              <SelectItem value="__unassigned" className="text-xs">Unassigned</SelectItem>
              {consultantOptions.map(([email, name]) => (
                <SelectItem key={email} value={email} className="text-xs">
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Lead type</span>
          <Select value={leadTypeFilter} onValueChange={setLeadTypeFilter}>
            <SelectTrigger className="h-8 w-[180px] text-xs">
              <SelectValue placeholder="All lead types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All lead types</SelectItem>
              {leadTypeOptions.map((type) => (
                <SelectItem key={type} value={type} className="text-xs">
                  {type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {canDelete && (
        <LeadIntakeSelectionBar
          count={selectedIds.length}
          deleting={deleting}
          onDelete={handleDeleteSelected}
          onClear={() => setSelectedIds([])}
        />
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                {canDelete && (
                  <th className="w-10 px-3 py-3">
                    <Checkbox
                      checked={allVisibleSelected ? true : someVisibleSelected ? 'indeterminate' : false}
                      onCheckedChange={toggleAllVisible}
                      aria-label={allVisibleSelected ? 'Clear selection' : 'Select all visible leads'}
                      disabled={visibleIds.length === 0 || deleting}
                    />
                  </th>
                )}
                <th className="text-left font-medium px-4 py-3">Received</th>
                <th className="text-left font-medium px-4 py-3">Lead #</th>
                <th className="text-left font-medium px-4 py-3">Customer</th>
                <th className="text-left font-medium px-4 py-3">Lead Type</th>
                <th className="text-left font-medium px-4 py-3">Store</th>
                <th className="text-left font-medium px-4 py-3">Status</th>
                <th className="text-left font-medium px-4 py-3">Assigned To</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading && (
                <tr><td colSpan={canDelete ? 8 : 7} className="px-4 py-10 text-center text-muted-foreground">Loading leads…</td></tr>
              )}
              {!isLoading && filtered.length === 0 && (
                <tr><td colSpan={canDelete ? 8 : 7} className="px-4 py-10 text-center text-muted-foreground">
                  {originFilter === 'unassigned'
                    ? 'No unassigned leads found.'
                    : sourceFilter === 'meta'
                      ? 'No Meta leads found.'
                      : sourceFilter === 'outlook'
                        ? 'No Outlook leads found.'
                        : 'No email-parsed leads found.'}
                </td></tr>
              )}
              {filtered.map((l) => (
                <tr
                  key={l.id}
                  onClick={() => setSelectedLeadId(l.id)}
                  className={`cursor-pointer transition-colors ${
                    selectedIds.includes(l.id) ? 'bg-primary/5' : 'hover:bg-muted/30'
                  }`}
                >
                  {canDelete && (
                    <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selectedIds.includes(l.id)}
                        onCheckedChange={() => toggleSelected(l.id)}
                        aria-label={`Select lead ${l.lead_number || l.customer_name || ''}`}
                        disabled={deleting}
                      />
                    </td>
                  )}
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                    {l.date_lead_captured || (l.created_date ? l.created_date.slice(0, 10) : '—')}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs">{l.lead_number || l.booking_id || '—'}</span>
                      <MetaLeadBadge lead={l} />
                      <LeadOriginBadge lead={l} />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground inline-flex items-center gap-1.5">
                      {l.customer_name || '—'}
                      <ExternalLink className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
                    </div>
                    {l.email && <div className="text-xs text-muted-foreground">{l.email}</div>}
                  </td>
                  <td className="px-4 py-3 text-foreground">{leadTypeOf(l) || '—'}</td>
                  <td className="px-4 py-3 text-foreground whitespace-nowrap">
                    {l.store_number ? `${l.store_number}${l.store_name ? ' · ' + l.store_name : ''}` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_TONE[l.status] || 'bg-slate-100 text-slate-600'}`}>
                      {l.status || 'New'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {l.assigned_to_email ? (
                      <div className="flex items-center gap-2">
                        <UserCircle2 className="w-4 h-4 text-primary shrink-0" />
                        <div className="min-w-0">
                          <div className="font-medium text-foreground inline-flex items-center gap-1.5">
                            {formatPersonName(l.assigned_to_name) || l.assigned_to_email}
                            {l.assignment_email_sent_at ? (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700"
                                title={`Rep notified ${new Date(l.assignment_email_sent_at).toLocaleString()}`}
                              >
                                <MailCheck className="w-2.5 h-2.5" /> Sent
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700"
                                title="Rep has not yet been emailed about this lead"
                              >
                                <Mail className="w-2.5 h-2.5" /> Pending
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">{l.assigned_to_name ? l.assigned_to_email : ''}</div>
                          {l.assigned_at && (
                            <div className="text-[11px] text-muted-foreground/80">
                              Assigned {new Date(l.assigned_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-amber-600 font-medium">Unassigned</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {selectedLead && (
        <LeadDetailDialog
          lead={selectedLead}
          open={true}
          onClose={() => setSelectedLeadId(null)}
          currentUser={currentUser}
          onLeadUpdate={handleLeadUpdate}
          allLeads={leads}
        />
      )}
    </div>
  );
}