import React, { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2, GitMerge, Search } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '@/lib/quoteUtils';
import { toast } from 'sonner';

export default function MergePOsDialog({ open, onOpenChange, purchaseOrders = [] }) {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [merging, setMerging] = useState(false);
  const navigate = useNavigate();

  const eligible = Array.isArray(purchaseOrders) ? purchaseOrders : [];

  const filtered = useMemo(() => {
    const s = search.toLowerCase();
    const list = [...eligible].sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    if (!s) return list;
    return list.filter(
      (p) =>
        p.order_number?.toLowerCase().includes(s) ||
        p.customer_name?.toLowerCase().includes(s) ||
        p.vendor_name?.toLowerCase().includes(s)
    );
  }, [eligible, search]);

  const toggle = (id) => setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const selectedPOs = eligible.filter((p) => selectedIds.includes(p.id));
  const lockedCustomerName =
    selectedPOs.length > 0 ? (selectedPOs[0].customer_name || '').trim().toLowerCase() : null;
  const combinedTotal = selectedPOs.reduce((s, p) => s + (p.total_amount || 0), 0);

  const handleMerge = async () => {
    if (selectedIds.length < 2) {
      toast.error('Please select at least 2 POs to merge');
      return;
    }
    setMerging(true);
    try {
      const res = await base44.functions.invoke('mergePurchaseOrders', { poIds: selectedIds });
      toast.success(`Linked ${res.data.childCount} PO${res.data.childCount !== 1 ? 's' : ''} under Main PO ${res.data.mergedPONumber}`);
      onOpenChange(false);
      setSelectedIds([]);
      navigate(`/material-order-edit/${res.data.mergedPOId}`);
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
            Merge Purchase Orders
          </DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground -mt-2">
          Select 2 or more POs for the same customer. The first selected becomes the <strong>Main PO</strong>; the rest
          are linked to it as children (each keeps its own materials). No POs are deleted.
        </p>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by PO #, customer, or vendor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="flex-1 overflow-y-auto border rounded-lg divide-y min-h-0">
          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No POs found</p>
          ) : (
            filtered.map((p) => {
              const isSelected = selectedIds.includes(p.id);
              const thisCustomer = (p.customer_name || '').trim().toLowerCase();
              const isDisabled = !isSelected && !!lockedCustomerName && thisCustomer !== lockedCustomerName;
              return (
                <label
                  key={p.id}
                  className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                    isSelected ? 'bg-primary/5' : ''
                  } ${isDisabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer hover:bg-muted/40'}`}
                >
                  <Checkbox
                    checked={isSelected}
                    disabled={isDisabled}
                    onCheckedChange={() => toggle(p.id)}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-mono font-medium text-primary">{p.order_number}</span>
                      <span className="text-sm font-medium truncate">{p.customer_name}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      {p.vendor_name && <span className="text-xs text-muted-foreground">Vendor: {p.vendor_name}</span>}
                      {p.status && <span className="text-xs text-muted-foreground">· {p.status}</span>}
                    </div>
                  </div>
                  <div className="text-right shrink-0 text-sm font-semibold">
                    {formatCurrency(p.total_amount || 0)}
                  </div>
                </label>
              );
            })
          )}
        </div>

        {selectedIds.length > 0 && (
          <div className="bg-muted/50 rounded-lg px-4 py-3 text-sm flex items-center justify-between">
            <span className="text-muted-foreground">
              <strong className="text-foreground">{selectedIds.length}</strong> POs selected
            </span>
            <span>
              Combined Total: <strong className="text-primary">{formatCurrency(combinedTotal)}</strong>
            </span>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleMerge} disabled={selectedIds.length < 2 || merging} className="gap-2">
            {merging ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitMerge className="w-4 h-4" />}
            {merging ? 'Merging...' : `Merge ${selectedIds.length > 0 ? selectedIds.length : ''} POs`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}