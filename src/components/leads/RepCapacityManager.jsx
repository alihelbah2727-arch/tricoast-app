import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { Save, UserX, UserCheck, UserCog } from 'lucide-react';
import { useAllUsers } from '@/lib/useAllUsers';
import LeaveCoverageDialog from '@/components/leads/LeaveCoverageDialog';
import RepCapacityMobileList from '@/components/leads/RepCapacityMobileList';
import { formatPersonName } from '@/lib/displayName';

const OPEN_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Sent'];

const DEFAULT_CFG = {
  is_active: true,
  on_leave: false,
  leave_start_date: '',
  leave_end_date: '',
  max_open_leads: 0,
};

export default function RepCapacityManager() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: users = [] } = useAllUsers();
  const { data: configs = [] } = useQuery({
    queryKey: ['rep-capacity-configs'],
    queryFn: () => base44.entities.RepCapacityConfig.list('-created_date', 300),
  });
  const { data: leads = [] } = useQuery({
    queryKey: ['rep-capacity-leads'],
    queryFn: () => base44.entities.Lead.list('-created_date', 500),
  });

  const reps = useMemo(
    () => users.filter(u => u.email && (u.role === 'user' || u.role === 'consultant'))
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
    [users]
  );

  const cfgByRep = useMemo(() => {
    const m = {};
    configs.forEach(c => { if (c.rep_email) m[c.rep_email] = c; });
    return m;
  }, [configs]);

  const openCountByRep = useMemo(() => {
    const m = {};
    leads.forEach(l => {
      if (l.assigned_to_email && OPEN_STATUSES.includes(l.status)) {
        m[l.assigned_to_email] = (m[l.assigned_to_email] || 0) + 1;
      }
    });
    return m;
  }, [leads]);

  // Local editable rows keyed by rep email
  const [drafts, setDrafts] = useState({});
  const [coverageFor, setCoverageFor] = useState(null); // rep object when coverage dialog is open

  const draftFor = (email) => {
    if (drafts[email]) return drafts[email];
    const cfg = cfgByRep[email];
    return cfg ? {
      is_active: cfg.is_active !== false,
      on_leave: !!cfg.on_leave,
      leave_start_date: cfg.leave_start_date || '',
      leave_end_date: cfg.leave_end_date || '',
      max_open_leads: cfg.max_open_leads || 0,
      _id: cfg.id,
    } : { ...DEFAULT_CFG };
  };

  const setDraft = (email, patch) => {
    setDrafts(prev => ({ ...prev, [email]: { ...draftFor(email), ...patch } }));
  };

  const upsertMutation = useMutation({
    mutationFn: async ({ rep }) => {
      const draft = draftFor(rep.email);
      const payload = {
        rep_email: rep.email,
        rep_name: rep.full_name || '',
        is_active: draft.is_active,
        on_leave: draft.on_leave,
        leave_start_date: draft.leave_start_date || null,
        leave_end_date: draft.leave_end_date || null,
        max_open_leads: Number(draft.max_open_leads) || 0,
        updated_by_email: user?.email || '',
      };
      if (draft._id) {
        await base44.entities.RepCapacityConfig.update(draft._id, payload);
      } else {
        const created = await base44.entities.RepCapacityConfig.create(payload);
        return created;
      }
    },
    onSuccess: (_d, vars) => {
      const wasOnLeave = !!draftFor(vars.rep.email).on_leave;
      const leaveEnd = draftFor(vars.rep.email).leave_end_date;
      setDrafts(prev => { const n = { ...prev }; delete n[vars.rep.email]; return n; });
      queryClient.invalidateQueries({ queryKey: ['rep-capacity-configs'] });
      toast({ title: 'Saved', description: `Capacity settings updated for ${formatPersonName(vars.rep.full_name) || vars.rep.email}` });
      if (wasOnLeave && leaveEnd) setCoverageFor(vars.rep);
    },
    onError: e => toast({ variant: 'destructive', title: 'Save failed', description: e?.message || 'Could not save' }),
  });

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-primary" /> Rep Capacity & Availability
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Controls who receives auto-assigned leads. Inactive reps and reps on leave are skipped; max open leads caps their pipeline.
          </p>
        </div>
      </div>

      <RepCapacityMobileList
        reps={reps}
        draftFor={draftFor}
        setDraft={setDraft}
        dirtyFor={(email) => !!drafts[email]}
        openCountByRep={openCountByRep}
        onSave={(rep) => upsertMutation.mutate({ rep })}
        saving={upsertMutation.isPending}
        onAssignCoverage={setCoverageFor}
      />

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Rep</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Open Leads</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Active</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">On Leave</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Leave Start</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Leave End</th>
              <th className="px-3 py-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Max Open</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {reps.length === 0 && (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground text-xs">No sales reps found</td></tr>
            )}
            {reps.map(rep => {
              const draft = draftFor(rep.email);
              const open = openCountByRep[rep.email] || 0;
              const overCap = draft.max_open_leads > 0 && open >= draft.max_open_leads;
              const dirty = !!drafts[rep.email];
              return (
                <tr key={rep.email} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <p className="text-xs font-medium text-foreground">{formatPersonName(rep.full_name) || '—'}</p>
                    <p className="text-[11px] text-muted-foreground">{rep.email}</p>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <span className={`font-medium ${overCap ? 'text-red-600' : 'text-foreground'}`}>{open}</span>
                    {draft.max_open_leads > 0 && <span className="text-muted-foreground"> / {draft.max_open_leads}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <Switch checked={draft.is_active} onCheckedChange={v => setDraft(rep.email, { is_active: v })} />
                  </td>
                  <td className="px-3 py-2">
                    <Switch checked={draft.on_leave} onCheckedChange={v => setDraft(rep.email, { on_leave: v })} />
                  </td>
                  <td className="px-3 py-2">
                    <Input type="date" value={draft.leave_start_date} onChange={e => setDraft(rep.email, { leave_start_date: e.target.value })} className="h-8 w-36 text-xs" disabled={!draft.on_leave} />
                  </td>
                  <td className="px-3 py-2">
                    <Input type="date" value={draft.leave_end_date} onChange={e => setDraft(rep.email, { leave_end_date: e.target.value })} className="h-8 w-36 text-xs" disabled={!draft.on_leave} />
                  </td>
                  <td className="px-3 py-2">
                    <Input
                      type="number"
                      min={0}
                      value={draft.max_open_leads}
                      onChange={e => setDraft(rep.email, { max_open_leads: e.target.value })}
                      className="h-8 w-20 text-xs"
                      placeholder="0 = ∞"
                    />
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {draft.on_leave && draft.leave_end_date && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1 mr-2"
                        onClick={() => setCoverageFor(rep)}
                      >
                        <UserCog className="w-3 h-3" /> Assign Coverage
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={dirty ? 'default' : 'outline'}
                      className="h-7 text-xs gap-1"
                      onClick={() => upsertMutation.mutate({ rep })}
                      disabled={upsertMutation.isPending || !dirty}
                    >
                      <Save className="w-3 h-3" /> Save
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-muted-foreground mt-3 flex items-center gap-1">
        <UserX className="w-3 h-3" /> Reps without a saved row default to <strong>active</strong>, no leave, unlimited capacity.
      </p>

      {coverageFor && (
        <LeaveCoverageDialog
          rep={coverageFor}
          leaveStart={draftFor(coverageFor.email).leave_start_date}
          leaveEnd={draftFor(coverageFor.email).leave_end_date}
          onClose={() => setCoverageFor(null)}
        />
      )}
    </Card>
  );
}