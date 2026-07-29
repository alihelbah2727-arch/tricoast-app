import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Users, ChevronDown, ChevronUp, Save, Loader2, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';

export default function JobInstallerAssigner({ quote, assignedTrades, resolvedSubcontractor }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Build installer list from the subcontractor record
  const installerOptions = useMemo(() => {
    const list = [];
    // Primary installer (legacy)
    if (resolvedSubcontractor?.installer_name) {
      list.push({ name: resolvedSubcontractor.installer_name, phone: resolvedSubcontractor.installer_phone || '' });
    }
    // installers array
    (resolvedSubcontractor?.installers || []).forEach(i => {
      if (i.name && !list.find(x => x.name === i.name)) {
        list.push({ name: i.name, trade: i.trade, phone: i.phone || '' });
      }
    });
    return list;
  }, [resolvedSubcontractor]);

  // Local state: trade → installer name
  const [assignments, setAssignments] = useState(() => quote.job_installers || {});

  const handleSave = async () => {
    setSaving(true);
    await base44.entities.Quote.update(quote.id, { job_installers: assignments });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
    toast.success('Installer assignments saved');
  };

  const hasChanges = JSON.stringify(assignments) !== JSON.stringify(quote.job_installers || {});

  if (installerOptions.length === 0) return null;

  return (
    <div className="border-t">
      <button
        className="w-full px-5 py-3 flex items-center justify-between hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-orange-500" />
          <span className="text-sm font-semibold text-orange-800">Assign Installers</span>
          {Object.values(assignments).filter(Boolean).length > 0 && (
            <span className="text-xs bg-orange-100 text-orange-700 border border-orange-200 rounded-full px-2 py-0.5 font-semibold">
              {Object.values(assignments).filter(Boolean).length} assigned
            </span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-4 space-y-3">
          {assignedTrades.map(trade => (
            <div key={trade} className="flex items-center gap-3">
              <span className="text-sm font-medium text-foreground w-24 shrink-0">{trade}</span>
              <select
                value={assignments[trade] || ''}
                onChange={e => setAssignments(prev => ({ ...prev, [trade]: e.target.value }))}
                className="flex-1 text-sm border border-input rounded-lg px-3 py-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">— Not assigned —</option>
                {installerOptions
                  .filter(i => !i.trade || i.trade === trade || trade === 'Labour')
                  .map(i => (
                    <option key={i.name} value={i.name}>
                      {i.name}{i.phone ? ` · ${i.phone}` : ''}
                    </option>
                  ))}
              </select>
            </div>
          ))}

          {hasChanges && (
            <Button
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="gap-1.5 mt-1"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : saved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : saved ? 'Saved!' : 'Save Assignments'}
            </Button>
          )}

          {!hasChanges && Object.values(assignments).some(Boolean) && (
            <p className="text-xs text-muted-foreground">Assignments saved ✓</p>
          )}
        </div>
      )}
    </div>
  );
}