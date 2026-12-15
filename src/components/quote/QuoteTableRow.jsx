import React from 'react';
import { FileText, Copy, Package, MoreHorizontal, Trash2, Eye, Pin, PinOff, ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency, getAddOnType, ADD_ON_TYPE_BADGES } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { toast } from 'sonner';
import InlineDiscussionCell from '@/components/quote/InlineDiscussionCell';
import QuoteEngagementBadge from '@/components/quote/QuoteEngagementBadge';
import { formatPersonName } from '@/lib/displayName';
import { useLanguage } from '@/lib/LanguageContext';
import { localizeQuoteNote } from '@/lib/i18n/quoteNoteFr';

const QUOTE_STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'];

const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];
// Contract is considered signed when both rep + customer signatures are captured, or a signed contract file is on file
const isContractSigned = (q) =>
  !!(q && ((q.rep_signature && q.rep_signature_date && q.customer_signature && q.customer_signature_date) || q.signed_contract_url));

const STATUS_COLORS = {
  'New':              'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  'Pending':          'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  'Sent':             'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800',
  'Sold':             'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  'Sold Paid in Full':'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/50 dark:text-emerald-200 dark:border-emerald-700',
  'Merged':           'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  'Cancelled':        'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800',
};

export default function QuoteRow({
  q,
  isPurchaser, isDataAdmin, isAdmin, isSalesManager, isEstimator, isFinance, isSalesRep,
  navigate,
  duplicateMutation, addOnMutation, deleteMutation, updateStatusMutation, togglePinMutation,
  reportMap,
  indented = false,
  selectable = false,
  selected = false,
  onToggleSelect,
  mergedTypes,
  addOnCount = 0,
  expanded = false,
  onToggleExpand,
  onOpenQuote,
  engagement = null,
}) {
  const { isFrench } = useLanguage();
  // AFS add-on quotes open straight into the AFS configurator.
  const isAfs = getAddOnType(q) === 'afs';
  const quoteUrl = `/quote/${q.id}${isAfs ? '?afs=1' : ''}`;
  // When an inline opener is provided (e.g. the Sales Dashboard), open the
  // quote in a modal instead of navigating to the full editor page.
  const openQuote = () => (onOpenQuote ? onOpenQuote(q) : navigate(quoteUrl));
  return (
    <tr
      className={`group border-b last:border-0 hover:bg-muted/30 transition-colors ${isPurchaser || isDataAdmin ? 'cursor-default' : 'cursor-pointer'} ${indented ? 'bg-white' : ''} ${selected ? 'bg-primary/5' : ''}`}
      onClick={() => !isPurchaser && !isDataAdmin && openQuote()}
    >
      {selectable && (
        <td className="px-1 py-3 text-center" onClick={e => e.stopPropagation()}>
          <Checkbox
            checked={selected}
            onCheckedChange={() => onToggleSelect?.(q.id)}
            className="cursor-pointer"
          />
        </td>
      )}
      <td className="px-1 py-3 text-center">
        {indented && <span className="inline-block w-3 border-l-2 border-muted h-4 ml-1" />}
        <div className="flex flex-col items-center gap-0.5">
          {addOnCount > 0 && (
            <button
              onClick={(e) => { e.stopPropagation(); onToggleExpand?.(); }}
              className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
              title={expanded ? 'Hide add-ons' : 'Show add-ons'}
            >
              {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          )}
          {q.merged_from_quote_ids?.length > 0 && (
            <span title="Merged quote" className="inline-flex items-center px-1 py-0.5 rounded text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">M</span>
          )}
          {(() => {
            const type = getAddOnType(q);
            if (!type) return null;
            const b = ADD_ON_TYPE_BADGES[type];
            return (
              <span title={b.title} className={`inline-flex items-center px-1 py-0.5 rounded text-[10px] font-semibold border ${b.cls}`}>{b.label}</span>
            );
          })()}
        </div>
      </td>
      {!isPurchaser && !isDataAdmin && (
        <td className="px-1 py-3 text-left" onClick={e => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Quote actions"><MoreHorizontal className="w-3.5 h-3.5" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={openQuote}><FileText className="w-4 h-4 mr-2" /> Open</DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate(`/quote-preview/${q.id}`)}><Eye className="w-4 h-4 mr-2" /> Preview</DropdownMenuItem>
              <DropdownMenuItem disabled={duplicateMutation.isPending} onClick={() => duplicateMutation.mutate(q)}><Copy className="w-4 h-4 mr-2" /> {duplicateMutation.isPending ? 'Duplicating…' : 'Duplicate'}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => togglePinMutation?.mutate({ quoteId: q.id, pinned: !q.pinned })}>
                {q.pinned ? <><PinOff className="w-4 h-4 mr-2" /> Unpin</> : <><Pin className="w-4 h-4 mr-2" /> Pin to Top</>}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate(`/material-order/${q.id}`)}><Package className="w-4 h-4 mr-2" /> Material Order</DropdownMenuItem>
              {!SOLD_STATUSES.includes(q.status) && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <DropdownMenuItem onSelect={e => e.preventDefault()} className="text-destructive cursor-pointer"><Trash2 className="w-4 h-4 mr-2" /> Delete</DropdownMenuItem>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete Quote {q.quote_number}?</AlertDialogTitle>
                    <AlertDialogDescription>Quote <strong>{q.quote_number}</strong> for {q.customer_name} will be moved to the Deleted Archive and removed from active lists. It can be restored later from the Deleted Archive tab.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate(q.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">{deleteMutation.isPending ? 'Deleting…' : 'Delete'}</AlertDialogAction>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </td>
      )}
      <td className="px-2 py-3">
        <div className="flex items-center gap-1">
          {q.pinned && <Pin className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />}
          <div className="text-xs font-mono font-medium text-primary truncate">{q.quote_number}</div>
        </div>
        {q.quote_label && <div className="text-xs font-medium text-primary bg-primary/10 px-1 py-0.5 rounded-full inline-block mt-0.5 truncate max-w-full">{q.quote_label}</div>}
        {q.lead_id && !/^[a-f0-9]{24}$/.test(q.lead_id) && <div className="text-xs text-muted-foreground font-mono">Lead: {q.lead_id}</div>}
        {(() => {
          const info = (() => {
            if (q.status === 'Sold' || q.status === 'Sold Paid in Full') {
              const signedDate = q.customer_signature_date || q.sold_date;
              if (signedDate) {
                const d = new Date(signedDate.length === 10 ? signedDate + 'T12:00:00' : signedDate);
                return { date: format(d, 'MMM d yy'), label: 'signed', color: 'text-emerald-700' };
              }
              return q.quote_date ? { date: format(new Date(q.quote_date + 'T12:00:00'), 'MMM d yy'), label: null, color: 'text-muted-foreground' } : null;
            }
            if (q.status === 'Sent' && q.last_sent_at) {
              const d = new Date(q.last_sent_at);
              return { date: format(d, 'MMM d yy'), label: 'sent', color: 'text-purple-700' };
            }
            return q.quote_date ? { date: format(new Date(q.quote_date + 'T12:00:00'), 'MMM d yy'), label: null, color: 'text-muted-foreground' } : null;
          })();
          if (!info) return null;
          return (
            <div className="text-[11px] flex items-center gap-1 mt-0.5">
              <span className={`font-medium ${info.color}`}>{info.date}</span>
              {info.label && <span className="text-[9px] text-muted-foreground/60">{info.label}</span>}
            </div>
          );
        })()}
        <div className="mt-1" onClick={e => e.stopPropagation()}>
          <QuoteEngagementBadge engagement={engagement} />
        </div>
      </td>
      <td className="px-2 py-3 text-xs">
        <div className="font-medium truncate flex items-center gap-1.5">
          <span className="truncate">{q.customer_name}</span>
          {addOnCount > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold shrink-0">+{addOnCount} add-on{addOnCount !== 1 ? 's' : ''}</span>
          )}
        </div>
        {q.customer_address && <div className="text-xs text-muted-foreground truncate">{q.customer_address}</div>}
      </td>
      {(isAdmin || isSalesManager || isEstimator || isFinance) && (
        <td className="px-2 py-3 text-xs text-muted-foreground truncate">{formatPersonName(q.sales_rep_name) || '—'}</td>
      )}
      <td className="px-2 py-3">
        {q.notes ? (
          <p className="text-xs text-muted-foreground line-clamp-2 whitespace-pre-wrap">{localizeQuoteNote(q.notes, isFrench)}</p>
        ) : (
          <span className="text-xs text-muted-foreground/40 italic">—</span>
        )}
      </td>
      <td className="px-2 py-3"><InlineDiscussionCell quoteId={q.id} /></td>
      <td className="px-2 py-3 text-xs text-muted-foreground truncate" title={mergedTypes && mergedTypes.length > 1 ? mergedTypes.join(' + ') : q.renovation_type}>
        {mergedTypes && mergedTypes.length > 0 ? (
          <span className="inline-flex flex-wrap gap-1">
            {mergedTypes.map((t, i) => (
              <span key={i} className="inline-flex items-center px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-medium">{t}</span>
            ))}
          </span>
        ) : q.renovation_type}
      </td>
      <td className="px-2 py-3" onClick={e => e.stopPropagation()}>
        <div className="flex flex-col gap-1">
          {(isAdmin || isSalesManager || !SOLD_STATUSES.includes(q.status)) ? (
            <Select value={q.status} onValueChange={(status) => {
              if (SOLD_STATUSES.includes(status) && !isContractSigned(q)) {
                toast.error('Contract must be signed before marking as Sold');
                return;
              }
              updateStatusMutation.mutate({ quoteId: q.id, status, currentStatus: q.status });
            }}>
              <SelectTrigger className={`w-full h-7 text-xs font-medium border ${STATUS_COLORS[q.status] || 'bg-muted text-foreground border-input'}`}><SelectValue /></SelectTrigger>
              <SelectContent>{QUOTE_STATUSES.map(s => (
                <SelectItem key={s} value={s} disabled={SOLD_STATUSES.includes(s) && !isContractSigned(q)} className={SOLD_STATUSES.includes(s) && !isContractSigned(q) ? 'opacity-40 cursor-not-allowed' : ''}>{s}</SelectItem>
              ))}</SelectContent>
            </Select>
          ) : (
            <span data-testid="quote-status-readonly" className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-medium ${STATUS_COLORS[q.status] || 'bg-muted text-foreground border-input'}`}>{q.status}</span>
          )}
        </div>
      </td>
      <td className="px-2 py-3" onClick={e => e.stopPropagation()}>
        {(q.status === 'Sold' || q.status === 'Sold Paid in Full') ? (() => {
          const r = reportMap[q.id] || {};
          const amounts = [r.payment_1_amount || 0, r.payment_2_amount || 0, r.payment_3_amount || 0];
          const amountSum = amounts.reduce((s, a) => s + a, 0);
          // Share of the contract each installment represents, so a single-payment
          // job (Tile Install) reads as one 100% bar instead of a 40% slice.
          const pctOf = (i, fallback) => (amountSum > 0 ? Math.round((amounts[i] / amountSum) * 100) : fallback);
          const milestones = [
            { pct: pctOf(0, 40), amount: r.payment_1_amount, date: r.payment_1_date },
            { pct: pctOf(1, 40), amount: r.payment_2_amount, date: r.payment_2_date },
            { pct: pctOf(2, 20), amount: r.payment_3_amount, date: r.payment_3_date },
          ];
          const hasAny = milestones.some(m => m.amount > 0);
          if (!hasAny) return <span className="text-xs text-muted-foreground">—</span>;
          const collected = milestones.filter(m => m.date).reduce((s, m) => s + (m.pct || 0), 0);
          return (
            <div>
              <div className="flex gap-0.5 mb-1">
                {milestones.map((m, i) => (
                  <div key={i} title={m.date ? `${m.pct}% received` : `${m.pct}% pending`} style={{ width: `${m.pct}%` }} className={`h-2 rounded-sm ${m.date ? 'bg-emerald-500' : m.amount > 0 ? 'bg-amber-300' : 'bg-muted'}`} />
                ))}
              </div>
              <span className="text-xs text-muted-foreground">{collected}%</span>
            </div>
          );
        })() : <span className="text-xs text-muted-foreground">—</span>}
      </td>
      {!isPurchaser && (
        <td className={`px-2 py-3 text-xs font-semibold text-right sticky right-0 z-20 border-l border-border ${selected ? 'bg-primary/5' : indented ? 'bg-white' : 'bg-card'} group-hover:bg-muted/30`}>
          {formatCurrency(q.total)}
        </td>
      )}
    </tr>
  );
}