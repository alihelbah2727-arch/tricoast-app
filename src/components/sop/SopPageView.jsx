import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { roleLabel } from '@/lib/sopRegistry';

export default function SopPageView({ record, module, onBack }) {
  const SopContent = module?.Component;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="ghost" size="sm" className="gap-2 -ml-2 shrink-0" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
            All SOPs
          </Button>
          <div className="min-w-0">
            <h2 className="font-semibold text-foreground truncate">{record.title}</h2>
            <p className="text-xs text-muted-foreground">{module?.category || 'SOP'}</p>
          </div>
        </div>
        <Badge variant="secondary">{roleLabel(record.role)}</Badge>
      </div>

      {record.notes ? <p className="text-sm text-muted-foreground">{record.notes}</p> : null}

      <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
        {SopContent ? (
          <SopContent />
        ) : (
          <p className="text-sm text-muted-foreground">This SOP is no longer available.</p>
        )}
      </div>
    </div>
  );
}