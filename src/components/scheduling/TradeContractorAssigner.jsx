import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Save, Wrench } from 'lucide-react';
import { toast } from 'sonner';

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

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-1">
        <Wrench className="w-3.5 h-3.5 text-muted-foreground" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Assign Contractors by Trade</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {TRADES.map(trade => (
          <div key={trade} className={`rounded-lg border p-2.5 ${TRADE_COLORS[trade]}`}>
            <label className="text-xs font-semibold mb-1 block">{trade}</label>
            <select
              className="w-full text-xs border border-input rounded-md px-2 py-1.5 bg-white/80 focus:outline-none focus:ring-1 focus:ring-ring"
              value={assignments[trade] || ''}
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
          </div>
        ))}
      </div>
      {hasChanges && (
        <Button size="sm" className="gap-1.5 h-8 text-xs w-full" onClick={handleSave} disabled={saving}>
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Assignments'}
        </Button>
      )}
    </div>
  );
}