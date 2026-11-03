import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FileText } from 'lucide-react';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

/**
 * Read-only view of a quote's scope documents by trade, using the exact wording
 * saved from the Scope Documents editor (Scheduling). Keeps the Detailed
 * Profitability table aligned with Quote Preview and Scheduling.
 */
export default function TradeScopeDocsDialog({ open, onOpenChange, row, docs }) {
  const trades = TRADES.filter(t => (docs?.[t] || []).length > 0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileText className="w-4 h-4 text-primary" /> Scope Documents — {row?.quote_number || ''}
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            {row?.customer_name || ''}{row?.renovation_type ? ` · ${row.renovation_type}` : ''}
          </p>
        </DialogHeader>
        {trades.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">No scope documents saved for this quote yet.</p>
        ) : (
          <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
            {trades.map(trade => (
              <div key={trade} className="rounded-lg border overflow-hidden">
                <div className="bg-secondary text-secondary-foreground px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide">
                  {trade}
                </div>
                <div className="divide-y">
                  {docs[trade].map((item, i) => (
                    <div key={i} className="px-3 py-2">
                      <p className="text-xs font-semibold text-foreground">{item.name || '—'}</p>
                      {item.desc && item.desc !== item.name && (
                        <p className="text-xs text-muted-foreground whitespace-pre-wrap mt-0.5">{item.desc}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}