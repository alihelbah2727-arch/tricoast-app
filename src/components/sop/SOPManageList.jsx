import React from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { SOP_MODULES, roleLabel } from '@/lib/sopRegistry';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export default function SOPManageList({ entries, onEdit, onRefresh }) {
  const byKey = (key) => entries.find((r) => r.sop_key === key);

  const remove = async (record) => {
    await base44.entities.SopLibraryEntry.delete(record.id);
    toast.success('Removed from Resources');
    onRefresh();
  };

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold">Manage SOP library</h3>
        <p className="text-xs text-muted-foreground">Assign an existing SOP to the one role that should see it.</p>
      </div>
      <ul className="divide-y divide-border">
        {SOP_MODULES.map((module) => {
          const record = byKey(module.key);
          return (
            <li key={module.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{module.title}</p>
                <p className="text-xs text-muted-foreground">{module.category}</p>
              </div>
              <div className="flex items-center gap-2">
                {record ? (
                  <Badge variant="secondary">{roleLabel(record.role)}</Badge>
                ) : (
                  <span className="text-xs text-muted-foreground">Not published</span>
                )}
                <Button size="sm" variant="outline" onClick={() => onEdit(module, record)}>
                  {record ? 'Change role' : 'Publish'}
                </Button>
                {record && (
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove(record)}>
                    Remove
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}