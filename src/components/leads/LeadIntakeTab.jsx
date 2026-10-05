import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Inbox, Search, UserCircle2, ExternalLink, Mail, MailCheck, RefreshCw } from 'lucide-react';
import LeadDetailDialog from '@/components/leads/LeadDetailDialog';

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
  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [fetching, setFetching] = useState(false);
  const queryClient = useQueryClient();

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

  // Keep current user for LeadDetailDialog (role-gated actions inside the dialog).
  React.useEffect(() => { base44.auth.me().then(setCurrentUser).catch(() => {}); }, []);

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) || null,
    [leads, selectedLeadId]
  );

  const handleLeadUpdate = (updated) => {
    queryClient.invalidateQueries({ queryKey: ['lead-automation-intake'] });
    queryClient.invalidateQueries({ queryKey: ['leads'] });
  };

  // Only leads parsed from incoming emails — the Outlook parser sets source to
  // 'Home Depot', 'Outlook Email', or 'Repeat Customer'. Leads already sitting in
  // the system (manually created, HD API, etc.) are excluded.
  const EMAIL_PARSED_SOURCES = ['Home Depot', 'Outlook Email', 'Repeat Customer'];
  const parsedLeads = useMemo(() => leads.filter((l) => EMAIL_PARSED_SOURCES.includes(l.source)), [leads]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return parsedLeads;
    return parsedLeads.filter((l) =>
      [l.customer_name, l.email, l.phone, l.store_number, l.store_name, l.renovation_type, l.assigned_to_name, l.assigned_to_email, l.booking_id, l.lead_number]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [parsedLeads, search]);

  const assignedCount = filtered.filter((l) => l.assigned_to_email).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Inbox className="w-5 h-5 text-primary" /> Lead Intake
          </h2>
          <p className="text-sm text-muted-foreground">
            {filtered.length} email-parsed leads · {assignedCount} assigned · {filtered.length - assignedCount} unassigned
          </p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search leads, stores, reps…"
              className="pl-9"
            />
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

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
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
                <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">Loading leads…</td></tr>
              )}
              {!isLoading && filtered.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">No email-parsed leads found.</td></tr>
              )}
              {filtered.map((l) => (
                <tr
                  key={l.id}
                  onClick={() => setSelectedLeadId(l.id)}
                  className="hover:bg-muted/30 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                    {l.date_lead_captured || (l.created_date ? l.created_date.slice(0, 10) : '—')}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{l.lead_number || l.booking_id || '—'}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground inline-flex items-center gap-1.5">
                      {l.customer_name || '—'}
                      <ExternalLink className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
                    </div>
                    {l.email && <div className="text-xs text-muted-foreground">{l.email}</div>}
                  </td>
                  <td className="px-4 py-3 text-foreground">{l.lead_type || l.renovation_type || l.project_type || '—'}</td>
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
                            {l.assigned_to_name || l.assigned_to_email}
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