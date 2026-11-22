import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Clock, DollarSign, Package, ClipboardCheck, XCircle, AlertCircle, TrendingUp, TrendingDown } from 'lucide-react';

const STATUS_STYLES = {
  draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-600' },
  final: { label: 'Final', cls: 'bg-blue-50 text-blue-700' },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700' },
};

const RULE_ICON = { pass: CheckCircle2, warn: AlertCircle, fail: XCircle };
const RULE_TONE = { pass: 'text-emerald-600', warn: 'text-amber-600', fail: 'text-red-600' };

function deriveConf(m) {
  const price = Number(m.unit_price) || 0;
  const sku = String(m.sku || '').trim();
  const qty = (Number(m.store_qty) || 0) + (Number(m.shop_qty) || 0);
  const notes = String(m.notes || '').toUpperCase();
  const guessed = /GUESS|INFERRED|PHOTO|ASSUMED|ESTIMAT|UNVERIFIED|SKU REQUIRED|PRICE NOT FOUND/.test(notes);
  if (guessed || !sku) return 'low';
  if (price <= 0 || qty <= 0) return 'medium';
  return 'high';
}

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

export default function RoughMaterialSummary({ list, items, validation, priceChanges }) {
  const { estCost, lowItems, pricedCount } = useMemo(() => {
    let cost = 0;
    let priced = 0;
    const low = [];
    items.forEach((it) => {
      const price = Number(it.unit_price) || 0;
      const qty = Number(it.store_qty) || 0;
      if (price > 0) priced += 1;
      cost += price * qty;
      if (deriveConf(it) === 'low') low.push(it);
    });
    return { estCost: cost, lowItems: low, pricedCount: priced };
  }, [items]);

  const status = STATUS_STYLES[list?.status] || STATUS_STYLES.final;
  const lowCount = validation?.lowConfidenceCount ?? lowItems.length;
  const allPriced = pricedCount === items.length && items.length > 0;
  const durSec = Number(list?.generation_duration_seconds) || 0;
  const hasDur = durSec > 0;
  const fmtDur = (s) => { const m = Math.floor(s / 60); const sec = s % 60; return m > 0 ? `${m}m ${sec}s` : `${sec}s`; };

  const rules = validation?.rules || [];
  const overall = validation?.overall;
  const changes = priceChanges?.changes || [];

  return (
    <div className="px-6 py-3 border-b bg-amber-50/40 space-y-3">
      <div>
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
            icon={lowCount > 0 ? AlertTriangle : CheckCircle2}
            label="Needs Review"
            value={lowCount}
            tone={lowCount > 0 ? 'warn' : 'good'}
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
      </div>

      {rules.length > 0 && (
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-2.5">
          <div className="flex items-center gap-2 mb-2">
            <ClipboardCheck className="w-3.5 h-3.5 text-gray-600" />
            <h4 className="text-[11px] font-bold uppercase tracking-wide text-gray-700">Validation Checklist</h4>
            {overall && (
              <span className={`ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                overall === 'pass' ? 'bg-emerald-50 text-emerald-700' : overall === 'warn' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'
              }`}>
                {overall === 'pass' ? 'All rules pass' : overall === 'warn' ? 'Warnings' : 'Failing'}
              </span>
            )}
          </div>
          <ul className="space-y-1">
            {rules.map((r) => {
              const Icon = RULE_ICON[r.status] || AlertCircle;
              return (
                <li key={r.id} className="flex items-start gap-2 text-[11px]">
                  <Icon className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${RULE_TONE[r.status]}`} />
                  <div className="min-w-0">
                    <span className="font-medium text-gray-800">{r.label}</span>
                    <span className="text-gray-500"> — {r.detail}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {lowItems.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
          <p className="text-[11px] font-semibold text-amber-800 mb-1 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" /> {lowItems.length} item{lowItems.length === 1 ? '' : 's'} need human review before ordering
          </p>
          <ul className="space-y-0.5">
            {lowItems.slice(0, 5).map((it, i) => (
              <li key={i} className="text-[11px] text-amber-900">
                <span className="font-medium">{it.description || 'Untitled item'}</span>
                <span className="text-amber-600"> — {it.confidence_reason || 'low confidence'}</span>
              </li>
            ))}
            {lowItems.length > 5 && (
              <li className="text-[11px] text-amber-600 italic">+ {lowItems.length - 5} more…</li>
            )}
          </ul>
        </div>
      )}

      {changes.length > 0 && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2">
          <p className="text-[11px] font-semibold text-blue-800 mb-1 flex items-center gap-1">
            <TrendingUp className="w-3 h-3" /> {changes.length} item{changes.length === 1 ? '' : 's'} changed price {'>'} 5% since this list was generated
          </p>
          <ul className="space-y-0.5">
            {changes.slice(0, 5).map((c) => (
              <li key={c.item_id} className="text-[11px] text-blue-900 flex items-center gap-1">
                {c.direction === 'up'
                  ? <TrendingUp className="w-3 h-3 text-red-500 shrink-0" />
                  : <TrendingDown className="w-3 h-3 text-emerald-600 shrink-0" />}
                <span className="font-medium">{c.description}</span>
                <span className="text-blue-600">
                  ${c.original_price.toFixed(2)} → ${c.current_price.toFixed(2)} ({c.pct_change > 0 ? '+' : ''}{c.pct_change}%)
                </span>
              </li>
            ))}
            {changes.length > 5 && (
              <li className="text-[11px] text-blue-600 italic">+ {changes.length - 5} more…</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}