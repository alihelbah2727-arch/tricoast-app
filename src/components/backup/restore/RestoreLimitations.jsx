import React from 'react';
import { Info, Lock } from 'lucide-react';

export default function RestoreLimitations() {
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 p-3">
        <Info className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
        <div className="text-xs text-blue-900 space-y-1">
          <p><strong>Original record IDs cannot be preserved.</strong> Base44 always assigns a new id when a record is created and ignores any id supplied. A real restore must remap ids and rewrite every relationship, which the test restore below proves on a sample.</p>
          <p><strong>The test restore runs in memory.</strong> App code has no way to write into a separate test database, and the normal data connection writes to production, so the test never touches any database.</p>
        </div>
      </div>
      <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 p-3">
        <Lock className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
        <p className="text-xs text-muted-foreground">
          <strong>Production restore is not enabled.</strong> Nothing on this screen can create, overwrite or delete production records.
        </p>
      </div>
    </div>
  );
}