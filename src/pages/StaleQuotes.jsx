import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Trash2, ArrowLeft, RefreshCw, AlertTriangle, CheckSquare, Square, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';

const getDaysStale = (dateStr) => {
  return Math.floor((new Date() - new Date(dateStr)) / (1000 * 60 * 60 * 24));
};

const getStaleBadge = (days) => {
  if (days >= 90) return <Badge className="bg-red-100 text-red-700">{days}d — 90+ days</Badge>;
  if (days >= 60) return <Badge className="bg-orange-100 text-orange-700">{days}d — 60+ days</Badge>;
  if (days >= 30) return <Badge className="bg-amber-100 text-amber-700">{days}d — 30+ days</Badge>;
  return <Badge className="bg-slate-100 text-slate-600">{days}d</Badge>;
};

export default function StaleQuotes() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [threshold, setThreshold] = useState('30');
  const [selected, setSelected] = useState(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState(null);

  const { data: pendingQuotes = [], isLoading, refetch } = useQuery({
    queryKey: ['stale-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Pending' }, '-updated_date', 500),
  });

  const staleQuotes = useMemo(() => {
    const days = parseInt(threshold);
    return pendingQuotes
      .map(q => ({ ...q, daysStale: getDaysStale(q.updated_date) }))
      .filter(q => q.daysStale >= days)
      .sort((a, b) => b.daysStale - a.daysStale);
  }, [pendingQuotes, threshold]);

  const buckets = useMemo(() => ({
    '7+': pendingQuotes.filter(q => getDaysStale(q.updated_date) >= 7).length,
    '14+': pendingQuotes.filter(q => getDaysStale(q.updated_date) >= 14).length,
    '30+': pendingQuotes.filter(q => getDaysStale(q.updated_date) >= 30).length,
    '60+': pendingQuotes.filter(q => getDaysStale(q.updated_date) >= 60).length,
    '90+': pendingQuotes.filter(q => getDaysStale(q.updated_date) >= 90).length,
  }), [pendingQuotes]);

  const toggleSelect = (id) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === staleQuotes.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(staleQuotes.map(q => q.id)));
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    let deleted = 0;
    let failed = 0;
    const idsToDelete = [...selected];

    for (const qid of idsToDelete) {
      try {
        // Delete associated line items first
        const [services, materials, reports] = await Promise.all([
          base44.entities.ServiceLineItem.filter({ quote_id: qid }),
          base44.entities.MaterialLineItem.filter({ quote_id: qid }),
          base44.entities.QuoteReport.filter({ quote_id: qid }),
        ]);
        await Promise.all([
          ...services.map(s => base44.entities.ServiceLineItem.delete(s.id)),
          ...materials.map(m => base44.entities.MaterialLineItem.delete(m.id)),
          ...reports.map(r => base44.entities.QuoteReport.delete(r.id)),
        ]);
        await base44.entities.Quote.delete(qid);
        deleted++;
      } catch {
        failed++;
      }
    }

    setDeleteResult({ deleted, failed });
    setSelected(new Set());
    setDeleting(false);
    setConfirmOpen(false);
    queryClient.invalidateQueries({ queryKey: ['stale-quotes'] });
    queryClient.invalidateQueries({ queryKey: ['quotes'] });
    refetch();
  };

  if (user?.role !== 'admin') {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <AlertTriangle className="w-10 h-10 mb-3" />
        <p>Admin access required.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">Stale Quotes Cleanup</h1>
          <p className="text-sm text-muted-foreground">Identify and delete unused Pending quotes to free up space</p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {Object.entries(buckets).map(([label, count]) => (
          <Card
            key={label}
            className={`p-4 text-center cursor-pointer transition-colors hover:border-primary ${threshold === label.replace('+', '') ? 'border-primary bg-primary/5' : ''}`}
            onClick={() => setThreshold(label.replace('+', ''))}
          >
            <div className="text-2xl font-bold text-foreground">{count}</div>
            <div className="text-xs text-muted-foreground mt-0.5">{label} days stale</div>
          </Card>
        ))}
      </div>

      {/* Delete Result Banner */}
      {deleteResult && (
        <div className={`px-4 py-3 rounded-lg text-sm font-medium border ${deleteResult.failed > 0 ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
          ✓ Deleted {deleteResult.deleted} quote{deleteResult.deleted !== 1 ? 's' : ''}.
          {deleteResult.failed > 0 && ` ${deleteResult.failed} failed.`}
          <button className="ml-3 underline text-xs" onClick={() => setDeleteResult(null)}>Dismiss</button>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">Show quotes stuck for more than</span>
          <Select value={threshold} onValueChange={setThreshold}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">7 days</SelectItem>
              <SelectItem value="14">14 days</SelectItem>
              <SelectItem value="30">30 days</SelectItem>
              <SelectItem value="60">60 days</SelectItem>
              <SelectItem value="90">90 days</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </Button>
          {selected.size > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setConfirmOpen(true)}
              className="gap-2"
              disabled={deleting}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete {selected.size} Selected
            </Button>
          )}
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : staleQuotes.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">
          <CheckSquare className="w-8 h-8 mx-auto mb-2 text-emerald-500" />
          No Pending quotes older than {threshold} days. 
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {/* Header row */}
          <div className="flex items-center gap-3 px-4 py-2.5 border-b bg-muted/40 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            <button onClick={toggleAll} className="shrink-0">
              {selected.size === staleQuotes.length && staleQuotes.length > 0
                ? <CheckSquare className="w-4 h-4 text-primary" />
                : <Square className="w-4 h-4" />}
            </button>
            <span className="flex-1">Customer / Quote #</span>
            <span className="w-32 hidden sm:block">Sales Rep</span>
            <span className="w-24 hidden md:block">Region</span>
            <span className="w-28 text-right">Last Updated</span>
            <span className="w-28 text-right">Stale Duration</span>
          </div>

          <div className="divide-y">
            {staleQuotes.map(q => (
              <div
                key={q.id}
                className={`flex items-center gap-3 px-4 py-3 hover:bg-muted/20 transition-colors ${selected.has(q.id) ? 'bg-red-50/40' : ''}`}
              >
                <button onClick={() => toggleSelect(q.id)} className="shrink-0">
                  {selected.has(q.id)
                    ? <CheckSquare className="w-4 h-4 text-destructive" />
                    : <Square className="w-4 h-4 text-muted-foreground" />}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm truncate">{q.customer_name || '—'}</div>
                  <div className="text-xs text-muted-foreground font-mono">{q.quote_number}</div>
                </div>
                <div className="w-32 hidden sm:block text-sm text-muted-foreground truncate">{q.sales_rep_name || '—'}</div>
                <div className="w-24 hidden md:block text-sm text-muted-foreground truncate">{q.region || '—'}</div>
                <div className="w-28 text-right text-xs text-muted-foreground">
                  {new Date(q.updated_date).toLocaleDateString('en-CA')}
                </div>
                <div className="w-28 text-right">
                  {getStaleBadge(q.daysStale)}
                </div>
              </div>
            ))}
          </div>

          <div className="px-4 py-2.5 border-t bg-muted/20 text-xs text-muted-foreground">
            {staleQuotes.length} quotes · {selected.size} selected
          </div>
        </Card>
      )}

      {/* Confirm Delete Dialog */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-5 h-5" /> Confirm Deletion
            </AlertDialogTitle>
            <AlertDialogDescription>
              You are about to permanently delete <strong>{selected.size} quote{selected.size !== 1 ? 's' : ''}</strong> and all their associated service lines, material lines, and reports. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : `Delete ${selected.size} Quotes`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}