import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Printer, Send, Loader2 } from 'lucide-react';

// Scope preview overlay used by the Schedule Job/Scopes panel. Mirrors the
// SendScopeDialog preview step: an iframe rendering the scope HTML with
// Back, Print, and Send actions. Kept as a focused component so the parent
// dialog stays small.
export default function ScheduleScopePreview({
  trade,
  html,
  toLabel,
  sending,
  onClose,
  onSend,
}) {
  return (
    <Dialog open={!!trade} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="flex flex-col max-w-3xl max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors mr-1">
              <ArrowLeft className="w-4 h-4" />
            </button>
            Preview – {trade} Scope
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 border border-border rounded-lg overflow-hidden" style={{ minHeight: '60vh' }}>
          <iframe srcDoc={html} className="w-full h-full" style={{ minHeight: '60vh' }} title="Scope Preview" />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}><ArrowLeft className="w-4 h-4 mr-1.5" />Back</Button>
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => {
              const win = window.open('', '_blank');
              win.document.write(html);
              win.document.close();
              win.focus();
              win.print();
            }}
          >
            <Printer className="w-4 h-4" /> Print
          </Button>
          <Button onClick={onSend} disabled={sending} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : 'Send Scope'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}