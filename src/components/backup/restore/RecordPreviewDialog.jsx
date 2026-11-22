import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2, ShieldCheck } from 'lucide-react';

export default function RecordPreviewDialog({ prefix, entity, onClose }) {
  const [state, setState] = useState({ loading: true, records: [], error: '', withheld: false, message: '', total: 0 });
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (!entity) return undefined;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: '' }));
    base44.functions
      .invoke('previewBackupRecords', { prefix, entity, part: 1, offset })
      .then((res) => {
        if (cancelled) return;
        const data = res?.data ?? res;
        setState({
          loading: false,
          records: data.records || [],
          error: data.ok === false || data.error ? data.error || 'Preview failed' : '',
          withheld: !!data.withheld,
          message: data.message || '',
          total: data.total_in_part || 0,
        });
      })
      .catch((e) => !cancelled && setState((s) => ({ ...s, loading: false, error: String(e?.message || e) })));
    return () => { cancelled = true; };
  }, [prefix, entity, offset]);

  const open = !!entity;
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { setOffset(0); onClose(); } }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>{entity} — backup preview</DialogTitle>
          <DialogDescription className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" /> Read-only. Showing records straight from the backup; nothing is changed.
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-auto">
          {state.loading ? (
            <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin" /></div>
          ) : state.error ? (
            <p className="text-sm text-red-700">{state.error}</p>
          ) : state.withheld ? (
            <p className="text-sm text-muted-foreground">{state.message}</p>
          ) : (
            <div className="space-y-2">
              {state.records.map((record) => (
                <pre key={record.id} className="rounded-md border bg-muted/30 p-2 text-[11px] whitespace-pre-wrap break-all">
                  {JSON.stringify(record, null, 2)}
                </pre>
              ))}
              {!state.records.length && <p className="text-sm text-muted-foreground">No more records in this part.</p>}
            </div>
          )}
        </div>
        {!state.withheld && !state.error && (
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-muted-foreground">
              Records {offset + 1}–{offset + state.records.length} of {state.total} in the first part
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={offset === 0 || state.loading} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</Button>
              <Button variant="outline" size="sm" disabled={offset + 25 >= state.total || state.loading} onClick={() => setOffset(offset + 25)}>Next</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}