import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Save, Wrench, Eye } from 'lucide-react';
import { toast } from 'sonner';
import SubcontractorQuickViewDialog from '@/components/scheduling/SubcontractorQuickViewDialog';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_COLORS = {
  Labour:     'bg-amber-50 border-amber-200 text-amber-800',
  Plumbing:   'bg-blue-50 border-blue-200 text-blue-800',
  Electrical: 'bg-yellow-50 border-yellow-200 text-yellow-800',
  HVAC:       'bg-emerald-50 border-emerald-200 text-emerald-800',
};

export default function TradeContractorAssigner({ quote, onSaved }) {
  const queryClient = useQueryClient();
  const [assignments, setAssignments] = useState(quote?.trade_contractors || {});
  const [saving, setSaving] = useState(false);
  const [viewSub, setViewSub] = useState(null);

  const { data: subcontractors = [] } = useQuery({
    queryKey: ['subcontractors-for-assigner'],
    queryFn: () => base44.entities.Subcontractor.list('name', 500),
    staleTime: 5 * 60 * 1000,
  });

  const handleSave = async () => {
    setSaving(true);
    await base44.entities.Quote.update(quote.id, { trade_contractors: assignments });
    queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
    queryClient.invalidateQueries({ queryKey: ['quote', quote.id] });
    setSaving(false);
    toast.success('Trade contractors saved');
    onSaved?.();
  };

  const hasChanges = JSON.stringify(assignments) !== JSON.stringify(quote?.trade_contractors || {});

  const findSubByName = (name) => subcontractors.find(s => s.name === name);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-1">
        <Wrench className="w-3.5 h-3.5 text-muted-foreground" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Assign Contractors by Trade</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {TRADES.map(trade => {
          const assignedName = assignments[trade] || '';
          const assignedSub = assignedName ? findSubByName(assignedName) : null;
          return (
            <div key={trade} className={`rounded-lg border p-2.5 ${TRADE_COLORS[trade]}`}>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold">{trade}</label>
                {assignedSub && (
                  <button
                    type="button"
                    onClick={() => setViewSub(assignedSub)}
                    className="text-xs text-primary hover:underline flex items-center gap-1"
                  >
                    <Eye className="w-3 h-3" /> View
                  </button>
                )}
              </div>
              <select
                className="w-full text-xs border border-input rounded-md px-2 py-1.5 bg-white/80 focus:outline-none focus:ring-1 focus:ring-ring"
                value={assignedName}
                onChange={e => setAssignments(prev => ({ ...prev, [trade]: e.target.value }))}
              >
                <option value="">— Unassigned —</option>
                {subcontractors
                  .filter(s => !s.trade || s.trade === trade || s.trade === 'General')
                  .map(s => (
                    <option key={s.id} value={s.name}>{s.name}</option>
                  ))
                }
              </select>
              {assignedSub && (
                <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5">
                  {assignedSub.compliance_status && (
                    <span className={`text-[10px] px-1.5 py-0 rounded-full border ${
                      assignedSub.compliance_status === 'Active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                      assignedSub.compliance_status === 'Expired' ? 'bg-red-50 text-red-700 border-red-200' :
                      'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>{assignedSub.compliance_status}</span>
                  )}
                  {assignedSub.email && (
                    <span className="text-[10px] text-muted-foreground flex items-center gap-0.5 truncate max-w-[140px]">
                      <a href={`mailto:${assignedSub.email}`} className="hover:text-foreground truncate">{assignedSub.email}</a>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {hasChanges && (
        <Button size="sm" className="gap-1.5 h-8 text-xs w-full" onClick={handleSave} disabled={saving}>
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Assignments'}
        </Button>
      )}
      <SubcontractorQuickViewDialog
        subcontractor={viewSub}
        open={!!viewSub}
        onClose={() => setViewSub(null)}
      />
    </div>
  );
}