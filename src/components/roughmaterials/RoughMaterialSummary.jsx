import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Clock, DollarSign, Package, ClipboardCheck } from 'lucide-react';

const STATUS_STYLES = {
  draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-600' },
  final: { label: 'Final', cls: 'bg-blue-50 text-blue-700' },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700' },
};

function StatTile({ icon: Icon, label, value, tone = 'default' }) {
  const toneCls = tone === 'warn' ? 'text-amber-600 bg-amber-50' : tone === 'good' ? 'text-emerald-600 bg-emerald-50' : 'text-gray-700 bg-gray-50';
  return (
    <div className="flex items-center gap-3 rounded-lg border border-gray-100 bg-white px-3 py-2.5">
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${toneCls}`}>
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-wide text-gray-400 font-semibold">{label}</p>
        <p className="text-sm font-bold text-gray-900 truncate">{value}</p>
      </div>
    </div>
  );
}

export default function RoughMaterialSummary({ list, items }) {
  const { estCost, flagged, flaggedItems, pricedCount } = useMemo(() => {
    let cost = 0;
    let priced = 0;
    const flags = [];
    items.forEach((it) => {
      const price = Number(it.unit_price) || 0;
      const qty = Number(it.store_qty) || 0;
      if (price > 0) priced += 1;
      cost += price * qty;
      const noSku = !it.sku || !String(it.sku).trim();
      const noPrice = price === 0;
      const note = (it.notes || '').toUpperCase();
      const flaggedNote = note.includes('SKU REQUIRED') || note.includes('PRICE NOT FOUND');
      if (noSku || noPrice || flaggedNote) {
        flags.push({
          description: it.description || 'Untitled item',
          reason: [noSku && 'Missing SKU', noPrice && 'No price', flaggedNote && 'Flagged in notes'].filter(Boolean).join(' · '),
        });
      }
    });
    return { estCost: cost, flagged: flags, flaggedItems: flags.length, pricedCount: priced };
  }, [items]);

  const status = STATUS_STYLES[list?.status] || STATUS_STYLES.final;
  const allPriced = pricedCount === items.length && items.length > 0;
  const durSec = Number(list?.generation_duration_seconds) || 0;
  const hasDur = durSec > 0;
  const fmtDur = (s) => { const m = Math.floor(s / 60); const sec = s % 60; return m > 0 ? `${m}m ${sec}s` : `${sec}s`; };

  return (
    <div className="px-6 py-3 border-b bg-amber-50/40">
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 text-orange-600" />
          <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">Summary</h3>
        </div>
        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${status.cls}`}>
          {status.label}{list?.approved_by ? ` · ${list.approved_by}` : ''}
        </span>
      </div>

      <div className={`grid grid-cols-2 ${hasDur ? 'md:grid-cols-5' : 'md:grid-cols-4'} gap-2.5`}>
        <StatTile icon={DollarSign} label="Est. Material Cost" value={estCost ? `$${estCost.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'} />
        <StatTile icon={Package} label="Total Items" value={items.length} />
        <StatTile
          icon={flaggedItems > 0 ? AlertTriangle : CheckCircle2}
          label="Needs Review"
          value={flaggedItems}
          tone={flaggedItems > 0 ? 'warn' : 'good'}
        />
        <StatTile
          icon={CheckCircle2}
          label="Priced"
          value={`${pricedCount}/${items.length}`}
          tone={allPriced ? 'good' : 'warn'}
        />
        {hasDur && (
          <StatTile icon={Clock} label="Generated In" value={fmtDur(durSec)} />
        )}
      </div>

      {flagged.length > 0 && (
        <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
          <p className="text-[11px] font-semibold text-amber-800 mb-1 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" /> {flagged.length} item{flagged.length === 1 ? '' : 's'} need attention before ordering
          </p>
          <ul className="space-y-0.5">
            {flagged.slice(0, 5).map((f, i) => (
              <li key={i} className="text-[11px] text-amber-900">
                <span className="font-medium">{f.description}</span>
                <span className="text-amber-600"> — {f.reason}</span>
              </li>
            ))}
            {flagged.length > 5 && (
              <li className="text-[11px] text-amber-600 italic">+ {flagged.length - 5} more…</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}