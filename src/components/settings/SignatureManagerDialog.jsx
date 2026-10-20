import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2 } from 'lucide-react';
import SignatureEditor from '@/components/settings/SignatureEditor';

function buildPlainText(r) {
  const lines = [r.full_name, r.job_title, 'Tri Coast Renovations'].filter(Boolean);
  if (r.phone) lines.push(`T: ${r.phone}`);
  if (r.mobile) lines.push(`M: ${r.mobile}`);
  if (r.email) lines.push(`E: ${r.email}`);
  if (r.website) lines.push(`W: ${r.website}`);
  if (r.tagline) lines.push(r.tagline);
  return lines.join('\n');
}

/**
 * When `onInsert` is provided, clicking inserts the user's saved email signature
 * directly into the parent message field (one click). If no signature is saved
 * yet, the builder dialog opens so they can create one. Without `onInsert` it
 * just opens the builder (legacy behavior).
 */
export default function SignatureManagerDialog({ triggerLabel = 'My Email Signature', className = '', onInsert }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    if (!onInsert) { setOpen(true); return; }
    setLoading(true);
    try {
      const me = user;
      if (!me) { setOpen(true); return; }
      const rows = await base44.entities.EmailSignature.filter({ user_email: me.email });
      const existing = rows && rows[0];
      if (existing && existing.signature_html) {
        onInsert({ html: existing.signature_html, plainText: buildPlainText(existing), record: existing });
        return;
      }
      setOpen(true); // none saved yet — open the builder to create one
    } catch (e) {
      setOpen(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        className={`text-xs text-primary hover:underline inline-flex items-center gap-1 disabled:opacity-50 ${className}`}
      >
        {loading && <Loader2 className="w-3 h-3 animate-spin" />}
        {triggerLabel}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>My Email Signature</DialogTitle>
          </DialogHeader>
          <SignatureEditor embedded />
        </DialogContent>
      </Dialog>
    </>
  );
}