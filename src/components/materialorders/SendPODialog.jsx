import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Send, Loader2, X, Plus } from 'lucide-react';

export default function SendPODialog({ open, onClose, onSend, sending, defaultEmail = '', poNumber = '' }) {
  const [toEmail, setToEmail] = useState('');
  const [ccEmails, setCcEmails] = useState(['']);

  useEffect(() => {
    if (open) {
      setToEmail(defaultEmail);
      setCcEmails(['']);
    }
  }, [open, defaultEmail]);

  const addCc = () => setCcEmails(prev => [...prev, '']);
  const updateCc = (idx, val) => setCcEmails(prev => prev.map((e, i) => i === idx ? val : e));
  const removeCc = (idx) => setCcEmails(prev => prev.filter((_, i) => i !== idx));

  const handleSend = (e) => {
    e.preventDefault();
    const validCcs = ccEmails.filter(cc => cc.trim());
    onSend(toEmail.trim(), validCcs);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Send Purchase Order {poNumber}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">To <span className="text-destructive">*</span></Label>
            <Input
              type="email"
              placeholder="customer@email.com"
              value={toEmail}
              onChange={e => setToEmail(e.target.value)}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label className="text-xs text-muted-foreground">CC</Label>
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
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSend} disabled={!toEmail.trim()} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : 'Send PO'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}