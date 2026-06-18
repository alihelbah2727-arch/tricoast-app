import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { CheckCircle2, XCircle, ArrowRight, Loader2, ClipboardList } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';

export default function QuoteApprovalsTable() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [actionQuote, setActionQuote] = useState(null); // { quote, type: 'approve'|'reject' }
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: pendingQuotes = [], isLoading } = useQuery({
    queryKey: ['quotes-pending-approval'],
    queryFn: () => base44.entities.Quote.filter({ approval_status: 'Pending Approval' }),
    refetchInterval: 30000,
  });

  const handleDecision = async () => {
    if (!actionQuote) return;
    setSaving(true);
    const isApprove = actionQuote.type === 'approve';
    await base44.entities.Quote.update(actionQuote.quote.id, {
      approval_status: isApprove ? 'Approved' : 'Rejected',
      approval_notes: notes,
      approved_by_name: user?.full_name || '',
      approved_by_email: user?.email || '',
      approval_date: new Date().toISOString(),
    });
    queryClient.invalidateQueries({ queryKey: ['quotes-pending-approval'] });
    queryClient.invalidateQueries({ queryKey: ['quotes'] });
    toast.success(isApprove ? 'Quote approved — consultant can now send it.' : 'Quote rejected — consultant has been notified.');
    setActionQuote(null);
    setNotes('');
    setSaving(false);
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-amber-600" />
            <h2 className="font-semibold text-sm">Quotes Pending Approval</h2>
            {pendingQuotes.length > 0 && (
              <span className="bg-amber-500 text-white text-xs rounded-full px-2 py-0.5 leading-none font-semibold">
                {pendingQuotes.length}
              </span>
            )}
          </div>
        </div>

        {pendingQuotes.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground text-sm">
            <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-400" />
            No quotes pending approval
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/30">
                <tr>
                  <th className="text-left px-5 py-3 font-medium text-xs">Customer</th>
                  <th className="text-left px-5 py-3 font-medium text-xs">Quote #</th>
                  <th className="text-left px-5 py-3 font-medium text-xs">Consultant</th>
                  <th className="text-left px-5 py-3 font-medium text-xs">Type</th>
                  <th className="text-left px-5 py-3 font-medium text-xs">Region</th>
                  <th className="text-right px-5 py-3 font-medium text-xs">Total</th>
                  <th className="text-left px-5 py-3 font-medium text-xs">Submitted</th>
                  <th className="text-center px-5 py-3 font-medium text-xs">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pendingQuotes.map(q => (
                  <tr key={q.id} className="hover:bg-amber-50/30">
                    <td className="px-5 py-3 font-medium">{q.customer_name}</td>
                    <td className="px-5 py-3 text-muted-foreground font-mono text-xs">{q.quote_number || '—'}</td>
                    <td className="px-5 py-3 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                    <td className="px-5 py-3 text-muted-foreground">{q.renovation_type || '—'}</td>
                    <td className="px-5 py-3 text-muted-foreground">{q.region || '—'}</td>
                    <td className="px-5 py-3 text-right font-semibold">{formatCurrency(q.total || 0)}</td>
                    <td className="px-5 py-3 text-muted-foreground text-xs">
                      {q.updated_date ? new Date(q.updated_date).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                          onClick={() => { setActionQuote({ quote: q, type: 'approve' }); setNotes(''); }}
                        >
                          <CheckCircle2 className="w-3 h-3" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 text-xs border-red-300 text-red-700 hover:bg-red-50"
                          onClick={() => { setActionQuote({ quote: q, type: 'reject' }); setNotes(''); }}
                        >
                          <XCircle className="w-3 h-3" /> Reject
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 gap-1 text-xs"
                          onClick={() => navigate(`/quote/${q.id}`)}
                        >
                          View <ArrowRight className="w-3 h-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Approve / Reject Dialog */}
      <Dialog open={!!actionQuote} onOpenChange={() => { setActionQuote(null); setNotes(''); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className={actionQuote?.type === 'approve' ? 'text-emerald-700' : 'text-red-700'}>
              {actionQuote?.type === 'approve' ? '✓ Approve Quote' : '✕ Reject Quote'}
            </DialogTitle>
          </DialogHeader>
          {actionQuote && (
            <div className="space-y-4">
              <div className="rounded-lg bg-muted/50 p-3 text-sm space-y-1">
                <div><span className="text-muted-foreground">Customer:</span> <span className="font-medium">{actionQuote.quote.customer_name}</span></div>
                <div><span className="text-muted-foreground">Quote #:</span> <span className="font-mono">{actionQuote.quote.quote_number || '—'}</span></div>
                <div><span className="text-muted-foreground">Total:</span> <span className="font-semibold">{formatCurrency(actionQuote.quote.total || 0)}</span></div>
                <div><span className="text-muted-foreground">Consultant:</span> {actionQuote.quote.sales_rep_name || '—'}</div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground font-medium mb-1 block">
                  Notes {actionQuote.type === 'reject' ? '(required — will be visible to consultant)' : '(optional)'}
                </label>
                <Textarea
                  placeholder={actionQuote.type === 'approve' ? 'Optional notes for the consultant...' : 'Reason for rejection (required)...'}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  rows={3}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setActionQuote(null); setNotes(''); }}>Cancel</Button>
            <Button
              onClick={handleDecision}
              disabled={saving || (actionQuote?.type === 'reject' && !notes.trim())}
              className={actionQuote?.type === 'approve' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'}
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : actionQuote?.type === 'approve' ? 'Approve Quote' : 'Reject Quote'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}