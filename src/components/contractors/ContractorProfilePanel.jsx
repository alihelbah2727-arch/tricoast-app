import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Phone, Mail, MapPin, FileText, ExternalLink, Briefcase, DollarSign, ClipboardList, Calendar } from 'lucide-react';
import { format } from 'date-fns';
import { formatCurrency } from '@/lib/quoteUtils';
import { Link } from 'react-router-dom';

const TRADE_COLORS = {
  General: 'bg-slate-100 text-slate-700',
  Plumbing: 'bg-blue-100 text-blue-700',
  Electrical: 'bg-yellow-100 text-yellow-700',
  HVAC: 'bg-emerald-100 text-emerald-700',
};

const STATUS_COLORS = {
  'Sold': 'bg-emerald-100 text-emerald-700',
  'Sold Paid in Full': 'bg-emerald-100 text-emerald-700',
  'Ready for Scheduling': 'bg-blue-100 text-blue-700',
  'Sent': 'bg-amber-100 text-amber-700',
  'Pending': 'bg-slate-100 text-slate-600',
  'New': 'bg-slate-100 text-slate-600',
  'Merged': 'bg-purple-100 text-purple-700',
};

export default function ContractorProfilePanel({ contractor, open, onClose }) {
  const { data: assignedItems = [], isLoading } = useQuery({
    queryKey: ['contractor-assignments', contractor?.name],
    queryFn: () =>
      contractor?.name
        ? base44.entities.ServiceLineItem.filter({ assigned_contractor_name: contractor.name })
        : Promise.resolve([]),
    enabled: !!contractor?.name && open,
  });

  const quoteIds = [...new Set(assignedItems.map(i => i.quote_id).filter(Boolean))];

  const { data: quotes = [], isLoading: quotesLoading } = useQuery({
    queryKey: ['contractor-quotes', quoteIds.join(',')],
    queryFn: async () => {
      if (quoteIds.length === 0) return [];
      const all = await base44.entities.Quote.list(null, 1000);
      return all.filter(q => quoteIds.includes(q.id));
    },
    enabled: quoteIds.length > 0 && open,
  });

  if (!contractor) return null;

  const quoteMap = {};
  quotes.forEach(q => { quoteMap[q.id] = q; });

  const quoteRows = quoteIds.map(qid => {
    const q = quoteMap[qid];
    const items = assignedItems.filter(i => i.quote_id === qid);
    const tradeTotal = items.reduce((sum, i) => {
      const price = (i.scope_labour_prices?.[i.assigned_contractor_trade] || 0) * (i.quantity || 1);
      return sum + price + (i.include_management_fee ? price * 0.25 : 0);
    }, 0);
    const trades = [...new Set(items.map(i => i.assigned_contractor_trade).filter(Boolean))];
    return { qid, q, items, tradeTotal, trades };
  }).sort((a, b) => {
    const da = a.q?.quote_date || a.q?.created_date || '';
    const db = b.q?.quote_date || b.q?.created_date || '';
    return db.localeCompare(da);
  });

  const totalValue = quoteRows.reduce((sum, r) => sum + r.tradeTotal, 0);
  const loading = isLoading || quotesLoading;

  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader className="pb-4 border-b">
          <div>
            <SheetTitle className="text-xl">{contractor.name}</SheetTitle>
            <Badge className={`mt-1 text-xs ${TRADE_COLORS[contractor.trade] || TRADE_COLORS.General}`}>
              {contractor.trade || 'General'}
            </Badge>
          </div>

          <div className="flex flex-wrap gap-3 mt-3 text-sm text-muted-foreground">
            {contractor.email && (
              <a href={`mailto:${contractor.email}`} className="flex items-center gap-1.5 hover:text-primary">
                <Mail className="w-4 h-4" />{contractor.email}
              </a>
            )}
            {contractor.phone && (
              <span className="flex items-center gap-1.5">
                <Phone className="w-4 h-4" />{contractor.phone}
              </span>
            )}
            {contractor.region && (
              <span className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4" />{contractor.region}
              </span>
            )}
          </div>
          {contractor.notes && (
            <p className="text-sm text-muted-foreground mt-1 italic">{contractor.notes}</p>
          )}
        </SheetHeader>

        {/* Summary KPIs */}
        <div className="grid grid-cols-3 gap-4 py-4 border-b">
          <div className="text-center">
            <div className="text-2xl font-bold">{quoteIds.length}</div>
            <div className="text-xs text-muted-foreground mt-0.5 flex items-center justify-center gap-1">
              <Briefcase className="w-3.5 h-3.5" /> Total Jobs
            </div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold">{assignedItems.length}</div>
            <div className="text-xs text-muted-foreground mt-0.5 flex items-center justify-center gap-1">
              <ClipboardList className="w-3.5 h-3.5" /> Line Items
            </div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold">{totalValue > 0 ? formatCurrency(totalValue) : '—'}</div>
            <div className="text-xs text-muted-foreground mt-0.5 flex items-center justify-center gap-1">
              <DollarSign className="w-3.5 h-3.5" /> Scope Value
            </div>
          </div>
        </div>

        {/* Documents */}
        {contractor.documents?.length > 0 && (
          <div className="py-4 border-b">
            <h3 className="text-sm font-semibold mb-2 flex items-center gap-1.5">
              <FileText className="w-4 h-4" /> Documents
            </h3>
            <div className="space-y-1.5">
              {contractor.documents.map((doc, i) => (
                <a
                  key={i}
                  href={doc.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 p-2 rounded-lg border hover:border-primary/50 hover:bg-muted/30 transition-colors text-sm"
                >
                  <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span className="flex-1 font-medium">{doc.label || doc.name}</span>
                  {doc.uploaded_date && (
                    <span className="text-xs text-muted-foreground">{format(new Date(doc.uploaded_date), 'MMM d, yyyy')}</span>
                  )}
                  <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Work History */}
        <div className="py-4">
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-1.5">
            <Briefcase className="w-4 h-4" /> Work History ({quoteIds.length} quote{quoteIds.length !== 1 ? 's' : ''})
          </h3>

          {loading ? (
            <div className="flex justify-center py-10">
              <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : quoteRows.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8 italic">No quotes assigned yet.</p>
          ) : (
            <div className="space-y-3">
              {quoteRows.map(({ qid, q, items, tradeTotal, trades }) => (
                <div key={qid} className="rounded-xl border bg-card p-4 space-y-2 hover:border-primary/40 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm">{q?.customer_name || 'Unknown Customer'}</span>
                        {q?.quote_number && (
                          <span className="text-xs text-muted-foreground font-mono">#{q.quote_number}</span>
                        )}
                        {q?.status && (
                          <Badge className={`text-[10px] ${STATUS_COLORS[q.status] || 'bg-slate-100 text-slate-600'}`}>
                            {q.status}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                        {q?.renovation_type && <span>{q.renovation_type}</span>}
                        {q?.store_name && <span>{q.store_name}</span>}
                        {q?.quote_date && (
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {format(new Date(q.quote_date), 'MMM d, yyyy')}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      {tradeTotal > 0 && (
                        <div className="text-sm font-semibold">{formatCurrency(tradeTotal)}</div>
                      )}
                      <div className="flex gap-1 mt-1 justify-end flex-wrap">
                        {trades.map(t => (
                          <Badge key={t} className={`text-[10px] ${TRADE_COLORS[t] || TRADE_COLORS.General}`}>{t}</Badge>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1 pt-1 border-t">
                    {items.map((item, i) => (
                      <div key={i} className="flex justify-between text-xs text-muted-foreground">
                        <span className="truncate">• {item.line_item_name}</span>
                        {(item.scope_labour_prices?.[item.assigned_contractor_trade] || 0) > 0 && (
                          <span className="shrink-0 ml-2 font-medium text-foreground">
                            {formatCurrency((item.scope_labour_prices[item.assigned_contractor_trade] || 0) * (item.quantity || 1))}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {q?.id && (
                    <div className="pt-1">
                      <Link
                        to={`/quote/${q.id}`}
                        className="text-xs text-primary hover:underline flex items-center gap-1"
                        onClick={onClose}
                      >
                        <ExternalLink className="w-3 h-3" /> Open Quote
                      </Link>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}