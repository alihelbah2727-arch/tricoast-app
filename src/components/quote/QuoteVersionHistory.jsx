import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Clock, RotateCcw, Trash2, PenLine, UserCheck, Eye, Loader2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { loadQuoteVersionSnapshot } from '@/lib/quoteVersionSnapshot';
import { formatPersonName } from '@/lib/displayName';

export default function QuoteVersionHistory({ quoteId, onRestore, quote: quoteProp }) {
  const queryClient = useQueryClient();
  const [confirmRestore, setConfirmRestore] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const [viewVersion, setViewVersion] = useState(null);
  const [viewPayload, setViewPayload] = useState(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);

  const openVersion = async (version) => {
    setViewVersion(version);
    setViewPayload(null);
    setLoadingSnapshot(true);
    try {
      setViewPayload(await loadQuoteVersionSnapshot(version));
    } catch (e) {
      toast.error(`Could not open version ${version.version_number}: ${e?.message || 'unknown error'}`);
    } finally {
      setLoadingSnapshot(false);
    }
  };

  const { data: versions = [], isLoading } = useQuery({
    queryKey: ['quoteVersions', quoteId],
    queryFn: () => base44.entities.QuoteVersion.filter({ quote_id: quoteId }),
    enabled: !!quoteId && quoteId !== 'new',
  });

  // Prefer the quote the parent page already holds (passed as a prop) — avoids a
  // second read of the same record under a key that collided with the parent's
  // ['quote', id] cache entry (which is array-shaped, so the audit trail never
  // rendered). Falls back to its own read only when used standalone.
  const { data: fetchedQuote } = useQuery({
    queryKey: ['quote-for-versions', quoteId],
    queryFn: () => base44.entities.Quote.get(quoteId),
    enabled: !quoteProp && !!quoteId && quoteId !== 'new',
  });
  const quote = quoteProp || fetchedQuote;

  const sorted = [...versions].sort((a, b) => (b.version_number || 0) - (a.version_number || 0));

  const handleRestore = async (version) => {
    setRestoring(true);
    try {
      const snapshot = await loadQuoteVersionSnapshot(version);
      onRestore(snapshot);
      toast.success(`Restored to Version ${version.version_number}${version.label ? ` — ${version.label}` : ''}`);
    } catch (e) {
      toast.error(`Failed to restore version: ${e?.message || 'unknown error'}`);
    }
    setRestoring(false);
    setConfirmRestore(null);
  };

  const handleDelete = async (version) => {
    await base44.entities.QuoteVersion.delete(version.id);
    queryClient.invalidateQueries({ queryKey: ['quoteVersions', quoteId] });
    toast.success('Version deleted');
  };

  if (isLoading) return <div className="text-xs text-muted-foreground py-2">Loading versions...</div>;

  if (sorted.length === 0) {
    return (
      <div className="text-center py-6 text-sm text-muted-foreground">
        <Clock className="w-8 h-8 mx-auto mb-2 opacity-30" />
        No saved versions yet. Use "Save Version" to capture a snapshot before making changes.
      </div>
    );
  }

  return (
    <>
      {/* Signature Audit Trail */}
      {quote && (quote.rep_signature_date || quote.customer_signature_date) && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex items-center gap-2 mb-3">
            <UserCheck className="w-4 h-4 text-emerald-600" />
            <h4 className="text-sm font-semibold text-emerald-800">Signature Audit Trail</h4>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {quote.rep_signature_date && (
              <div className="flex items-center gap-2 text-sm">
                <PenLine className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700 font-medium">Sales Rep:</span>
                <span className="text-emerald-600">{formatPersonName(quote.sales_rep_name) || quote.rep_signature?.split('@')[0] || 'Signed'}</span>
                <span className="text-emerald-400">·</span>
                <span className="text-emerald-600">{format(new Date(quote.rep_signature_date), 'MMM d, yyyy h:mm a')}</span>
              </div>
            )}
            {quote.customer_signature_date && (
              <div className="flex items-center gap-2 text-sm">
                <PenLine className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700 font-medium">Customer:</span>
                <span className="text-emerald-600">{quote.customer_printed_name || quote.customer_name || 'Signed'}</span>
                <span className="text-emerald-400">·</span>
                <span className="text-emerald-600">{format(new Date(quote.customer_signature_date), 'MMM d, yyyy h:mm a')}</span>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="space-y-2">
        {sorted.map((v) => (
          <div key={v.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 bg-muted/20 hover:bg-muted/40 transition-colors">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-xs font-bold text-primary">v{v.version_number}</span>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">
                  {v.label || `Version ${v.version_number}`}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                  <span>{v.saved_by_name || v.saved_by_email || 'Unknown'}</span>
                  <span>·</span>
                  <span>{v.created_date ? format(new Date(v.created_date), 'MMM d, yyyy h:mm a') : '—'}</span>
                  {v.total > 0 && (
                    <>
                      <span>·</span>
                      <span className="font-semibold text-foreground">{formatCurrency(v.total)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs h-8"
                onClick={() => openVersion(v)}
              >
                <Eye className="w-3.5 h-3.5" /> Open
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs h-8"
                onClick={() => setConfirmRestore(v)}
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restore
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                onClick={() => handleDelete(v)}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={!!confirmRestore} onOpenChange={() => setConfirmRestore(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restore Version {confirmRestore?.version_number}?</DialogTitle>
            <DialogDescription>
              This will load the saved snapshot into the editor. Your current unsaved changes will be replaced. You'll need to save the quote to apply the restore.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmRestore(null)}>Cancel</Button>
            <Button onClick={() => handleRestore(confirmRestore)} disabled={restoring}>
              {restoring ? 'Restoring...' : 'Restore'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewVersion} onOpenChange={() => setViewVersion(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Version {viewVersion?.version_number}
              {viewVersion?.label ? ` — ${viewVersion.label}` : ''}
            </DialogTitle>
            <DialogDescription>
              Read-only snapshot saved
              {viewVersion?.saved_by_name ? ` by ${viewVersion.saved_by_name}` : ''}
              {viewVersion?.created_date ? ` · ${format(new Date(viewVersion.created_date), 'MMM d, yyyy h:mm a')}` : ''}.
            </DialogDescription>
          </DialogHeader>
          {viewVersion && loadingSnapshot && (
            <div className="py-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading saved snapshot…
            </div>
          )}
          {viewVersion && !loadingSnapshot && viewPayload && (() => {
            const { quoteSnapshot, servicesSnapshot, materialsSnapshot } = viewPayload;
            return (
              <div className="space-y-5 py-2">
                <div className="rounded-lg border bg-muted/20 p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                  <div>
                    <div className="text-xs text-muted-foreground">Customer</div>
                    <div className="font-medium truncate">{quoteSnapshot.customer_name || '—'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Status</div>
                    <div className="font-medium">{quoteSnapshot.status || '—'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Quote Date</div>
                    <div className="font-medium">{quoteSnapshot.quote_date ? format(new Date(quoteSnapshot.quote_date), 'MMM d, yyyy') : '—'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Total</div>
                    <div className="font-semibold text-primary">{quoteSnapshot.total ? formatCurrency(quoteSnapshot.total) : (viewVersion.total ? formatCurrency(viewVersion.total) : '—')}</div>
                  </div>
                </div>

                {servicesSnapshot.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2">Services ({servicesSnapshot.length})</h4>
                    <div className="overflow-x-auto rounded-lg border">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/40">
                          <tr>
                            <th className="text-left font-medium px-3 py-2">Line Item</th>
                            <th className="text-left font-medium px-3 py-2">Category</th>
                            <th className="text-center font-medium px-3 py-2">Qty</th>
                            <th className="text-right font-medium px-3 py-2">Unit Price</th>
                            <th className="text-right font-medium px-3 py-2">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {servicesSnapshot.map((s, i) => (
                            <tr key={i} className="border-t">
                              <td className="px-3 py-2">{s.line_item_name || '—'}</td>
                              <td className="px-3 py-2 text-muted-foreground">{s.service_type || s.category || '—'}</td>
                              <td className="px-3 py-2 text-center">{s.quantity ?? 1}</td>
                              <td className="px-3 py-2 text-right">{formatCurrency(s.unit_price || 0)}</td>
                              <td className="px-3 py-2 text-right font-medium">{formatCurrency(s.total_price || (s.unit_price || 0) * (s.quantity || 1))}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {materialsSnapshot.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2">Materials ({materialsSnapshot.length})</h4>
                    <div className="overflow-x-auto rounded-lg border">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/40">
                          <tr>
                            <th className="text-left font-medium px-3 py-2">Material</th>
                            <th className="text-left font-medium px-3 py-2">SKU</th>
                            <th className="text-center font-medium px-3 py-2">Qty</th>
                            <th className="text-right font-medium px-3 py-2">Unit Price</th>
                          </tr>
                        </thead>
                        <tbody>
                          {materialsSnapshot.map((m, i) => (
                            <tr key={i} className="border-t">
                              <td className="px-3 py-2">{m.material || '—'}</td>
                              <td className="px-3 py-2 text-muted-foreground font-mono">{m.sku || '—'}</td>
                              <td className="px-3 py-2 text-center">{m.quantity ?? 1}</td>
                              <td className="px-3 py-2 text-right">{formatCurrency(m.unit_price || 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {servicesSnapshot.length === 0 && materialsSnapshot.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-4">This version has no line items.</p>
                )}
              </div>
            );
          })()}
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewVersion(null)}>Close</Button>
            <Button onClick={() => { const v = viewVersion; setViewVersion(null); setConfirmRestore(v); }}>
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Restore this version
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}