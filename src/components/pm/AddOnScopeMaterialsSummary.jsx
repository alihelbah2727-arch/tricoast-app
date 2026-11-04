import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { getItemTrade } from '@/lib/getScopeDesc';
import { formatCurrency } from '@/lib/quoteUtils';
import { CheckCircle2, AlertTriangle, Circle, ClipboardList, Package, Paperclip, Hammer } from 'lucide-react';

/**
 * Read-only final summary shown at the end of the PM Scope & Attachments panel
 * for the selected job / add-on. It consolidates where the scope and the
 * materials stand after every change, plus progress, outstanding items and
 * blockers. Everything is derived from the live records the panel already
 * reads (service/scope line items, finished materials, attachments) and from
 * the job's rough-material list, so it recalculates as soon as an edit lands.
 */
function Row({ label, value, sub, icon: Icon }) {
  return (
    <div className="flex items-start gap-1.5 min-w-0">
      <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground leading-tight">{label}</p>
        <p className="text-xs font-semibold truncate">{value}</p>
        {sub && <p className="text-[10px] text-muted-foreground truncate">{sub}</p>}
      </div>
    </div>
  );
}

function Findings({ title, tone, entries, emptyText }) {
  const cls = tone === 'blocker'
    ? 'border-red-200 bg-red-50 text-red-800'
    : 'border-amber-200 bg-amber-50 text-amber-900';
  const Icon = tone === 'blocker' ? AlertTriangle : Circle;
  return (
    <div className={`rounded-md border px-2 py-1.5 ${entries.length ? cls : 'border-border bg-muted/30 text-muted-foreground'}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wide mb-1">{title}</p>
      {entries.length === 0 ? (
        <p className="text-[11px]">{emptyText}</p>
      ) : (
        <ul className="space-y-0.5">
          {entries.map((e) => (
            <li key={e} className="flex items-start gap-1 text-[11px] leading-snug">
              <Icon className="w-2.5 h-2.5 mt-1 shrink-0" />
              <span className="min-w-0">{e}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AddOnScopeMaterialsSummary({ quote, serviceLines = [], scopeLines = [], materialLines = [], attachments = [] }) {
  const quoteNumber = quote?.quote_number;

  const { data: roughLists = [] } = useQuery({
    queryKey: ['roughMaterialLists', quoteNumber],
    queryFn: () => base44.entities.RoughMaterialList.filter({ quote_number: quoteNumber }),
    enabled: !!quoteNumber,
  });

  const latestList = useMemo(
    () => [...roughLists].sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0],
    [roughLists]
  );

  const { data: roughItems = [] } = useQuery({
    queryKey: ['roughMaterialItems', latestList?.id],
    queryFn: () => base44.entities.RoughMaterialItem.filter({ list_id: latestList.id }, 'sort_order', 500),
    enabled: !!latestList?.id,
  });

  const m = useMemo(() => {
    // Scope of work: catalog service lines plus scope-only trade lines.
    let scopeValue = 0;
    let scopeNoPrice = 0;
    let scopeCount = 0;
    const addScope = (qty, price) => {
      scopeCount += 1;
      const value = (Number(qty) || 1) * (Number(price) || 0);
      scopeValue += value;
      if (value <= 0) scopeNoPrice += 1;
    };
    (serviceLines || []).forEach((s) => {
      const trade = getItemTrade(s) || 'Other';
      addScope(s.quantity, s.scope_labour_prices?.[trade]);
    });
    (scopeLines || []).forEach((s) => {
      const trade = s.trade || 'Other';
      addScope(s.quantity, s.scope_labour_prices?.[trade]);
    });

    const finishedTotal = (materialLines || []).reduce(
      (sum, x) => sum + (Number(x.quantity) || 0) * (Number(x.unit_price) || 0), 0
    );

    const roughTotal = roughItems.reduce(
      (sum, x) => sum + ((Number(x.store_qty) || 0) + (Number(x.shop_qty) || 0)) * (Number(x.unit_price) || 0), 0
    );
    const roughNoPrice = roughItems.filter(x => !(Number(x.unit_price) > 0)).length;
    const roughNoSku = roughItems.filter(x => !String(x.sku || '').trim()).length;
    const roughLow = roughItems.filter(x => x.confidence === 'low').length;
    const approved = latestList?.status === 'approved' || !!latestList?.manual_approval;

    const stages = [
      { label: 'Scope of work documented', done: scopeCount > 0 },
      { label: 'Finished materials listed', done: (materialLines || []).length > 0 },
      { label: 'Rough materials generated', done: roughItems.length > 0 },
      { label: 'Rough materials approved by PM', done: approved },
      { label: 'Attachments on file', done: (attachments || []).length > 0 },
    ];
    const doneCount = stages.filter(s => s.done).length;

    const blockers = [];
    if (roughNoPrice > 0) blockers.push(`${roughNoPrice} rough material item${roughNoPrice === 1 ? '' : 's'} with no price — PO can't be placed`);
    if (scopeNoPrice > 0) blockers.push(`${scopeNoPrice} scope item${scopeNoPrice === 1 ? '' : 's'} with no trade price`);
    if (roughLow > 0) blockers.push(`${roughLow} low-confidence item${roughLow === 1 ? '' : 's'} held from automatic ordering`);

    const outstanding = stages.filter(s => !s.done).map(s => s.label);
    if (roughNoSku > 0) outstanding.push(`${roughNoSku} rough item${roughNoSku === 1 ? '' : 's'} missing a SKU`);

    const status = blockers.length > 0
      ? { label: 'Needs attention', cls: 'border-red-200 bg-red-50 text-red-700' }
      : outstanding.length > 0
        ? { label: 'In progress', cls: 'border-amber-200 bg-amber-50 text-amber-800' }
        : { label: 'Ready', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' };

    return {
      scopeCount, scopeValue, finishedTotal, roughTotal, roughCount: roughItems.length,
      approved, stages, doneCount, blockers, outstanding, status,
      attachmentCount: (attachments || []).length,
      listLabel: latestList ? (approved ? 'Approved' : (latestList.status || 'draft')) : 'Not generated',
    };
  }, [serviceLines, scopeLines, materialLines, attachments, roughItems, latestList]);

  const pct = Math.round((m.doneCount / m.stages.length) * 100);

  return (
    <div className="mt-3 shrink-0 max-h-[45%] overflow-y-auto rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-2.5 py-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Final summary</p>
        <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${m.status.cls}`}>
          {m.status.label}
        </span>
      </div>

      <div className="px-2.5 py-2">
        <div className="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
          <span>Progress</span>
          <span className="font-semibold text-foreground">{m.doneCount}/{m.stages.length}</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full transition-all duration-300 ${m.blockers.length ? 'bg-red-500' : m.doneCount === m.stages.length ? 'bg-emerald-500' : 'bg-primary'}`}
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <Row icon={ClipboardList} label="Scope" value={`${m.scopeCount} item${m.scopeCount === 1 ? '' : 's'}`} sub={formatCurrency(m.scopeValue)} />
          <Row icon={Package} label="Finished materials" value={`${materialLines.length} item${materialLines.length === 1 ? '' : 's'}`} sub={formatCurrency(m.finishedTotal)} />
          <Row icon={Hammer} label="Rough materials" value={`${m.roughCount} item${m.roughCount === 1 ? '' : 's'}`} sub={`${m.listLabel} · ${formatCurrency(m.roughTotal)}`} />
          <Row icon={Paperclip} label="Attachments" value={`${m.attachmentCount} file${m.attachmentCount === 1 ? '' : 's'}`} />
        </div>

        <div className="mt-2 space-y-1.5">
          <Findings title="Still outstanding" entries={m.outstanding} emptyText="Nothing outstanding — scope and materials are complete." />
          <Findings tone="blocker" title="Blockers" entries={m.blockers} emptyText="No blockers detected." />
        </div>

        {m.approved && (
          <p className="mt-1.5 flex items-center gap-1 text-[10px] text-emerald-700">
            <CheckCircle2 className="w-3 h-3" /> Rough materials approved by PM
          </p>
        )}
      </div>
    </div>
  );
}