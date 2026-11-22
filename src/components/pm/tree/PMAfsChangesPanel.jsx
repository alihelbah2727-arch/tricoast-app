import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Loader2, Layers, Package } from 'lucide-react';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import { formatCurrency } from '@/lib/quoteUtils';

// A material change recorded by an AFS change order is stored as a
// ServiceLineItem named "Added/Removed after signing — ...", everything else on
// the change order is a scope change (service adjustment / custom service).
const isMaterialChange = (line) =>
  line?.category === 'AFS Adjustment' || /after signing/i.test(line?.line_item_name || '');

const lineAmount = (line) => {
  const total = Number(line?.total_price);
  if (!Number.isNaN(total) && line?.total_price !== null && line?.total_price !== undefined) return total;
  return (Number(line?.unit_price) || 0) * (Number(line?.quantity) || 1);
};

function ChangeRow({ line, quote }) {
  const amount = lineAmount(line);
  return (
    <div className="flex items-start justify-between gap-2 px-2.5 py-1.5">
      <div className="min-w-0">
        <p className="text-xs font-medium text-foreground break-words">{line.line_item_name || 'Change'}</p>
        <p className="text-[10px] text-muted-foreground flex items-center gap-1 flex-wrap mt-0.5">
          <AddOnTypeBadge quote={quote} />
          <span className="font-mono">{quote?.quote_number || '—'}</span>
          {quote?.renovation_type && <span>· {quote.renovation_type}</span>}
        </p>
      </div>
      <span className={`text-xs font-semibold shrink-0 ${amount < 0 ? 'text-red-600' : 'text-foreground'}`}>
        {formatCurrency(amount)}
      </span>
    </div>
  );
}

function ChangeGroup({ icon: Icon, label, rows, total, tone }) {
  if (rows.length === 0) return null;
  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <div className={`px-2.5 py-1.5 border-b flex items-center justify-between gap-2 ${tone}`}>
        <span className="text-[11px] font-semibold uppercase tracking-wide flex items-center gap-1">
          <Icon className="w-3 h-3" /> {label} ({rows.length})
        </span>
        <span className={`text-[11px] font-bold ${total < 0 ? 'text-red-600' : ''}`}>{formatCurrency(total)}</span>
      </div>
      <div className="divide-y divide-border/50 bg-card">
        {rows.map(({ line, quote }) => <ChangeRow key={line.id} line={line} quote={quote} />)}
      </div>
    </div>
  );
}

/**
 * Scope and material changes a parent job picked up from its AFS change orders,
 * shown inside the main job and labeled with the change order they came from.
 * Read-only: the change order owns these lines.
 */
export default function PMAfsChangesPanel({ afsQuotes = [], sections = ['scope', 'materials'], title = 'AFS Changes' }) {
  const quotes = useMemo(() => (afsQuotes || []).filter(q => q?.id), [afsQuotes]);
  const quoteIds = useMemo(() => quotes.map(q => q.id).sort(), [quotes]);

  const { data: lines = [], isLoading } = useQuery({
    queryKey: ['pm-afs-change-lines', quoteIds.join(',')],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: { $in: quoteIds } }),
    enabled: quoteIds.length > 0,
  });

  const { scopeRows, materialRows } = useMemo(() => {
    const byId = Object.fromEntries(quotes.map(q => [q.id, q]));
    const scope = [];
    const materials = [];
    (lines || []).forEach(line => {
      if (!line?.quote_id || !byId[line.quote_id]) return;
      const row = { line, quote: byId[line.quote_id] };
      (isMaterialChange(line) ? materials : scope).push(row);
    });
    return { scopeRows: scope, materialRows: materials };
  }, [lines, quotes]);

  if (quotes.length === 0) return null;

  const sum = (rows) => rows.reduce((s, r) => s + lineAmount(r.line), 0);
  const showScope = sections.includes('scope') && scopeRows.length > 0;
  const showMaterials = sections.includes('materials') && materialRows.length > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1">
          <Layers className="w-3.5 h-3.5" /> {title}
        </p>
        <span className="text-[10px] text-muted-foreground">
          {quotes.length} change order{quotes.length !== 1 ? 's' : ''} · {quotes.map(q => q.quote_number).filter(Boolean).join(', ')}
        </span>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading change order lines…
        </div>
      ) : !showScope && !showMaterials ? (
        <p className="text-xs text-muted-foreground py-1">No scope or material changes recorded on this job's change orders.</p>
      ) : (
        <>
          {showScope && (
            <ChangeGroup icon={Layers} label="Scope Changes" rows={scopeRows} total={sum(scopeRows)} tone="bg-indigo-50 text-indigo-700" />
          )}
          {showMaterials && (
            <ChangeGroup icon={Package} label="Material Changes" rows={materialRows} total={sum(materialRows)} tone="bg-amber-50 text-amber-700" />
          )}
        </>
      )}
    </div>
  );
}