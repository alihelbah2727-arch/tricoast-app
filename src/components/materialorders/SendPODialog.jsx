import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Send, Loader2, X, Plus } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';

// vendors: optional array of {id, name, trade, email} for vendor picker
// poDetails: optional {quoteNumber, customerName, total, itemCount} for summary block
// materials: optional array of {id, material, sku} for material selection
export default function SendPODialog({ open, onClose, onSend, sending, defaultEmail = '', poNumber = '', vendors = [], poDetails = null, materials = [] }) {
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [toEmail, setToEmail] = useState('');
  const [ccEmails, setCcEmails] = useState(['']);
  const [message, setMessage] = useState('');
  const [selectedMaterialIds, setSelectedMaterialIds] = useState(new Set());

  useEffect(() => {
    if (open) {
      setToEmail(defaultEmail);
      setCcEmails(['']);
      setSelectedVendorId('');
      setMessage('');
      setSelectedMaterialIds(new Set());
    }
  }, [open, defaultEmail]);

  const handleVendorSelect = (vendorId) => {
    setSelectedVendorId(vendorId);
    const vendor = vendors.find(v => v.id === vendorId);
    if (vendor?.email) setToEmail(vendor.email);
  };

  const addCc = () => setCcEmails(prev => [...prev, '']);
  const updateCc = (idx, val) => setCcEmails(prev => prev.map((e, i) => i === idx ? val : e));
  const removeCc = (idx) => setCcEmails(prev => prev.filter((_, i) => i !== idx));

  const toggleMaterial = (id) => {
    setSelectedMaterialIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleSend = (e) => {
    e.preventDefault();
    const validCcs = ccEmails.filter(cc => cc.trim());
    const selectedIds = selectedMaterialIds.size > 0 ? Array.from(selectedMaterialIds) : null;
    onSend(toEmail.trim(), validCcs, message.trim(), selectedIds);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Send Purchase Order {poNumber}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {vendors.length > 0 && (
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Select Vendor (optional)</Label>
              <Select value={selectedVendorId} onValueChange={handleVendorSelect}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose from existing vendors..." />
                </SelectTrigger>
                <SelectContent>
                  {vendors.map(v => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.name}{v.trade ? ` (${v.trade})` : ''}{v.email ? ` — ${v.email}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">To <span className="text-destructive">*</span></Label>
            <Input
              type="email"
              placeholder="vendor@example.com"
              value={toEmail}
              onChange={e => setToEmail(e.target.value)}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label className="text-xs text-muted-foreground">CC (optional)</Label>
              <button onClick={addCc} className="text-xs text-primary hover:underline flex items-center gap-1">
                <Plus className="w-3 h-3" /> Add CC
              </button>
            </div>
            <div className="space-y-2">
              {ccEmails.map((cc, idx) => (
                <div key={idx} className="flex gap-2">
                  <Input
                    type="email"
                    placeholder="cc@email.com"
                    value={cc}
                    onChange={e => updateCc(idx, e.target.value)}
                  />
                  {ccEmails.length > 1 && (
                    <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground" onClick={() => removeCc(idx)}>
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Message (optional)</Label>
            <Textarea
              placeholder="Add a message to include with the PO email..."
              value={message}
              onChange={e => setMessage(e.target.value)}
              className="min-h-[80px] resize-none text-sm"
            />
          </div>

          {materials.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label className="text-xs text-muted-foreground">Select Materials (optional — all sent if none selected)</Label>
                {selectedMaterialIds.size > 0 && (
                  <button onClick={() => setSelectedMaterialIds(new Set())} className="text-xs text-muted-foreground hover:text-foreground">Clear</button>
                )}
              </div>
              <div className="max-h-40 overflow-y-auto border rounded-md divide-y">
                {materials.map(m => (
                  <label key={m.id} className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-muted/40 transition-colors ${selectedMaterialIds.has(m.id) ? 'bg-primary/5' : ''}`}>
                    <input
                      type="checkbox"
                      checked={selectedMaterialIds.has(m.id)}
                      onChange={() => toggleMaterial(m.id)}
                      className="w-4 h-4 rounded border-gray-300 text-primary"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{m.material}</p>
                      {m.sku && <p className="text-xs text-muted-foreground font-mono">{m.sku}</p>}
                    </div>
                  </label>
                ))}
              </div>
              {selectedMaterialIds.size > 0 && (
                <p className="text-xs text-primary mt-1">{selectedMaterialIds.size} of {materials.length} selected</p>
              )}
            </div>
          )}

          {poDetails && (
            <div className="bg-muted/50 p-3 rounded-lg">
              <p className="text-xs text-muted-foreground mb-1">PO Details:</p>
              <p className="text-sm font-medium">{poDetails.quoteNumber} — {poDetails.customerName}</p>
              {poDetails.total != null && (
                <p className="text-sm font-semibold mt-1">Total: ${poDetails.total.toFixed(2)}</p>
              )}
              {poDetails.itemCount != null && (
                <p className="text-xs text-muted-foreground mt-0.5">{poDetails.itemCount} item{poDetails.itemCount !== 1 ? 's' : ''}</p>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending || !toEmail.trim()} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : 'Send PO'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}