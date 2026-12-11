import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, Lock, RefreshCw, MessageSquare } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

const fmtDateTime = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

const statusStyle = (status) => {
  if (status === 'Active') return 'bg-emerald-100 text-emerald-700 border-emerald-200';
  if (status === 'Superseded') return 'bg-slate-100 text-slate-600 border-slate-200';
  return 'bg-red-100 text-red-700 border-red-200';
};

/**
 * The contract's SMS access code, shown on the quote record so a consultant can
 * read the current code back to a customer who calls, plus the resend history.
 */
export default function ContractAccessCodePanel({ quoteId, customerPhone }) {
  const [codes, setCodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const { toast } = useToast();

  const load = async () => {
    if (!quoteId) return;
    try {
      const res = await base44.entities.ContractAccessCode.filter({ quote_id: quoteId }, '-created_date', 10);
      setCodes(Array.isArray(res) ? res : (res?.items || []));
    } catch {
      setCodes([]);
    } finally {
      setLoading(false);
    }
  };

  // A code is issued when the contract is sent, so the panel follows the code
  // records themselves: it reloads when one is created or updated for this quote,
  // and on focus. No timer, so an open quote sends no requests of its own.
  useEffect(() => {
    load();
    const unsubscribe = base44.entities.ContractAccessCode.subscribe((event) => {
      if (event?.type === 'delete') return;
      const record = event?.data;
      if (record?.quote_id && record.quote_id !== quoteId) return;
      load();
    });
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      unsubscribe?.();
      window.removeEventListener('focus', onFocus);
    };
  }, [quoteId]);

  const handleResend = async () => {
    setSending(true);
    try {
      const res = await base44.functions.invoke('contractAccessCode', { action: 'resend', quote_id: quoteId });
      const data = res?.data || {};
      if (data.error) throw new Error(data.error);
      if (data.delivery_status === 'Sent') {
        toast({ title: `New code ${data.code} texted to the customer` });
      } else {
        toast({ title: 'Code created but the text failed', description: data.delivery_error || 'Check the customer phone number.', variant: 'destructive' });
      }
      await load();
    } catch (err) {
      toast({ title: err?.response?.data?.error || err?.message || 'Could not send a code', variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading contract access code…
      </div>
    );
  }

  if (!codes.length) return null;

  // The code in force is the newest one that was actually delivered.
  const current = codes.find((c) => c.status === 'Active') || codes[0];
  const expired = current.status !== 'Active'
    || (current.expires_at ? new Date(current.expires_at).getTime() <= Date.now() : false);

  return (
    <Card className="border-border">
      <CardContent className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-primary" />
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Contract access code</span>
          </div>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={handleResend} disabled={sending}>
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Text a new code
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-2">
          <div>
            <p className="text-2xl font-bold tracking-[0.25em] text-foreground">{current.code}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {current.delivery_status === 'Sent'
                ? `Texted to ${current.phone || 'the customer'}`
                : `Not delivered — ${current.delivery_error || 'text failed'}. This code will not open the contract.`}
            </p>
          </div>
          <div className="text-xs text-muted-foreground">
            <Badge variant="outline" className={statusStyle(expired ? 'Expired' : current.status)}>
              {expired ? 'Expired' : current.status}
            </Badge>
            <p className="mt-1">{expired ? 'Expired' : 'Expires'} {fmtDateTime(current.expires_at)}</p>
          </div>
        </div>

        {!customerPhone && (
          <p className="mt-2 text-xs text-amber-700">No customer phone number is on this quote — add one so the code can be texted.</p>
        )}

        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5" /> Send history ({codes.length})
          </summary>
          <div className="mt-2 space-y-1.5">
            {codes.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 text-xs border-t border-border/60 pt-1.5 first:border-0 first:pt-0">
                <span className="font-mono font-semibold">{c.code}</span>
                <span className="text-muted-foreground">{c.source}</span>
                <span className="text-muted-foreground">{fmtDateTime(c.sent_at)}</span>
                <span className={c.delivery_status === 'Sent' ? 'text-emerald-600' : 'text-red-600'}>
                  {c.delivery_status}
                </span>
              </div>
            ))}
          </div>
        </details>
      </CardContent>
    </Card>
  );
}