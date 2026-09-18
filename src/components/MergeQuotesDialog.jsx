import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Loader2, GitMerge, Search } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';
import { toast } from 'sonner';

export default function MergeQuotesDialog({ open, onOpenChange, quotes = [] }) {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [merging, setMerging] = useState(false);
  const navigate = useNavigate();

  const eligibleQuotes = Array.isArray(quotes) ? quotes.filter(q => q.status !== 'Merged' && q.status !== 'Sold' && q.status !== 'Sold Paid in Full') : [];

  const filtered = eligibleQuotes.filter(q => {
    const s = search.toLowerCase();
    return (
      !s ||
      q.customer_name?.toLowerCase().includes(s) ||
      q.quote_number?.toLowerCase().includes(s)
    );
  });

  const toggle = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const selectedQuotes = eligibleQuotes.filter(q => selectedIds.includes(q.id));
  const combinedTotal = selectedQuotes.reduce((s, q) => s + (q.total || 0), 0);
  const lockedCustomerName = selectedQuotes.length > 0 ? selectedQuotes[0].customer_name : null;

  const handleMerge = async () => {
    if (selectedIds.length < 2) {
      toast.error('Please select at least 2 quotes to merge');
      return;
    }
    setMerging(true);
    try {
      const res = await base44.functions.invoke('mergeQuotes', { quoteIds: selectedIds });
      // mergeQuotes returns { success, mergedQuoteId, mergedQuoteNumber } at the
      // top level (functions.invoke returns the response body directly, not
      // nested under .data) — reading res.data.* throws a TypeError and makes
      // the merge appear to fail even though it succeeded server-side.
      toast.success(`Merged into Quote ${res.mergedQuoteNumber}`);
      onOpenChange(false);
      setSelectedIds([]);
      navigate(`/quote/${res.mergedQuoteId}`);
    } catch (err) {
      const msg = err?.response?.data?.error || err?.message || 'Merge failed';
      toast.error(msg);
    } finally {
      setMerging(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitMerge className="w-5 h-5 text-primary" />
            Merge Quotes
          </DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground -mt-2">
          Select 2 or more quotes to combine into a single contract. Original quotes will be marked as <strong>Merged</strong>.
        </p>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by customer or quote number..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* Quote List */}
        <div className="flex-1 overflow-y-auto border rounded-lg divide-y min-h-0">
          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No quotes found</p>
          ) : (
            filtered.map(q => {
              const isSelected = selectedIds.includes(q.id);
              const isDisabled = !isSelected && lockedCustomerName && q.customer_name !== lockedCustomerName;
              return (
              <label
                key={q.id}
                className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                  isSelected ? 'bg-primary/5' : ''
                } ${isDisabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer hover:bg-muted/40'}`}
              >
                <Checkbox
                  checked={isSelected}
                  disabled={isDisabled}
                  onCheckedChange={() => toggle(q.id)}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono font-medium text-primary">{q.quote_number}</span>
                    <span className="text-sm font-medium truncate">{q.customer_name}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs text-muted-foreground">{q.renovation_type || '—'}</span>
                    {q.region && <span className="text-xs text-muted-foreground">· {q.region}</span>}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-semibold">{formatCurrency(q.total)}</div>
                  <Badge variant="outline" className="text-xs">{q.status}</Badge>
                </div>
              </label>
              );
            })
          )}
        </div>

        {/* Summary */}
        {selectedIds.length > 0 && (
          <div className="bg-muted/50 rounded-lg px-4 py-3 text-sm flex items-center justify-between">
            <span className="text-muted-foreground">
              <strong className="text-foreground">{selectedIds.length}</strong> quotes selected
            </span>
            <span>
              Combined Total: <strong className="text-primary">{formatCurrency(combinedTotal)}</strong>
            </span>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            onClick={handleMerge}
            disabled={selectedIds.length < 2 || merging}
            className="gap-2"
          >
            {merging ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitMerge className="w-4 h-4" />}
            {merging ? 'Merging...' : `Merge ${selectedIds.length > 0 ? selectedIds.length : ''} Quotes`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}