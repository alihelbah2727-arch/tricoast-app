import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Checkbox } from '@/components/ui/checkbox';
import { ChevronDown, ChevronUp, ClipboardList } from 'lucide-react';

const DEFAULT_STEPS = [
  { key: 'demo_complete', label: 'Demolition complete' },
  { key: 'rough_in_done', label: 'Rough-in done' },
  { key: 'inspection_passed', label: 'Inspection passed' },
  { key: 'fixtures_installed', label: 'Fixtures installed' },
  { key: 'tile_complete', label: 'Tile / flooring complete' },
  { key: 'finishing_done', label: 'Finishing & paint done' },
  { key: 'cleanup_done', label: 'Site cleanup done' },
  { key: 'final_walkthrough', label: 'Final walkthrough complete' },
];

export default function JobCompletionChecklist({ quoteId, quoteNumber, contractorEmail }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(null);
  const queryClient = useQueryClient();

  const { data: checklists = [] } = useQuery({
    queryKey: ['job-checklist', quoteId],
    queryFn: () => base44.entities.JobChecklist.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  const checklist = checklists[0];
  const items = checklist?.items?.length ? checklist.items : DEFAULT_STEPS.map(s => ({ ...s, completed: false }));
  const completedCount = items.filter(i => i.completed).length;
  const pct = Math.round((completedCount / items.length) * 100);

  const toggleItem = async (key) => {
    setSaving(key);
    const updatedItems = items.map(i =>
      i.key === key
        ? { ...i, completed: !i.completed, completed_at: !i.completed ? new Date().toISOString() : null }
        : i
    );
    if (checklist) {
      await base44.entities.JobChecklist.update(checklist.id, { items: updatedItems });
    } else {
      await base44.entities.JobChecklist.create({
        quote_id: quoteId,
        quote_number: quoteNumber,
        contractor_email: contractorEmail,
        items: updatedItems,
      });
    }
    queryClient.invalidateQueries({ queryKey: ['job-checklist', quoteId] });
    setSaving(null);
  };

  const progressColor = pct === 100 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-400' : 'bg-blue-400';

  return (
    <div className="border-t">
      <button
        className="w-full flex items-center justify-between px-5 py-3 hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-purple-600" />
          <span className="text-sm font-semibold text-purple-800">Job Checklist</span>
          <span className="text-xs text-muted-foreground">({completedCount}/{items.length})</span>
        </div>
        <div className="flex items-center gap-3">
          {/* Mini progress bar */}
          <div className="hidden sm:flex items-center gap-2">
            <div className="w-20 h-1.5 bg-muted rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all ${progressColor}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="text-xs font-medium text-muted-foreground">{pct}%</span>
          </div>
          {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {open && (
        <div className="px-5 pb-4 bg-purple-50/40">
          {/* Full progress bar */}
          <div className="mb-4">
            <div className="flex justify-between text-xs text-muted-foreground mb-1">
              <span>Progress</span><span>{pct}% complete</span>
            </div>
            <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all duration-500 ${progressColor}`} style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div className="space-y-2">
            {items.map(item => (
              <div
                key={item.key}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${item.completed ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-border'}`}
                onClick={() => !saving && toggleItem(item.key)}
              >
                <Checkbox
                  checked={!!item.completed}
                  disabled={saving === item.key}
                  onCheckedChange={() => toggleItem(item.key)}
                />
                <span className={`text-sm flex-1 ${item.completed ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                  {item.label}
                </span>
                {item.completed && item.completed_at && (
                  <span className="text-xs text-emerald-600 shrink-0 text-right">
                    <span className="block">{new Date(item.completed_at).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                    <span className="block opacity-75">{new Date(item.completed_at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit', hour12: true })}</span>
                  </span>
                )}
              </div>
            ))}
          </div>

          {pct === 100 && (
            <div className="mt-3 px-3 py-2 bg-emerald-100 border border-emerald-300 rounded-lg text-sm text-emerald-800 font-medium text-center">
              ✅ All steps complete — job ready for final review!
            </div>
          )}
        </div>
      )}
    </div>
  );
}