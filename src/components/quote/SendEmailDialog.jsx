import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { X, Plus, Loader2 } from 'lucide-react';

export default function SendEmailDialog({ open, onClose, onSend, sending, title, primaryEmail }) {
  const [extraEmails, setExtraEmails] = useState([]);
  const [newEmail, setNewEmail] = useState('');

  const addEmail = () => {
    const trimmed = newEmail.trim();
    if (trimmed && !extraEmails.includes(trimmed)) {
      setExtraEmails(prev => [...prev, trimmed]);
    }
    setNewEmail('');
  };

  const removeEmail = (email) => {
    setExtraEmails(prev => prev.filter(e => e !== email));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addEmail(); }
  };

  const handleSend = () => {
    onSend([primaryEmail, ...extraEmails].filter(Boolean));
  };

  const handleClose = () => {
    setExtraEmails([]);
    setNewEmail('');
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Primary Recipient</Label>
            <div className="h-9 flex items-center px-3 rounded-md border border-input bg-muted/40 text-sm text-muted-foreground">
              {primaryEmail || '—'}
            </div>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Additional Recipients</Label>
            <div className="flex gap-2">
              <Input
                type="email"
                placeholder="Add email address..."
                value={newEmail}
                onChange={e => setNewEmail(e.target.value)}
                onKeyDown={handleKeyDown}
                className="flex-1"
              />
              <Button variant="outline" size="icon" onClick={addEmail} type="button">
                <Plus className="w-4 h-4" />
              </Button>
            </div>
            {extraEmails.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {extraEmails.map(email => (
                  <span key={email} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted text-sm">
                    {email}
                    <button onClick={() => removeEmail(email)} className="text-muted-foreground hover:text-foreground">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending || !primaryEmail}>
            {sending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            {sending ? 'Sending...' : 'Send'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}