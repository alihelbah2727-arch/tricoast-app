import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, FileX, UserX, ImageOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_COLORS = {
  Labour:     'bg-slate-100 text-slate-700 border-slate-200',
  Plumbing:   'bg-blue-50 text-blue-700 border-blue-200',
  Electrical: 'bg-amber-50 text-amber-700 border-amber-200',
  HVAC:       'bg-emerald-50 text-emerald-700 border-emerald-200',
};

// Mirror ScopePanel's getTradeItems logic to determine which trades are active for a quote
function getActiveTrades(items) {
  const active = new Set();
  items.forEach(item => {
    if (item.is_optional) return;
    // Explicit assigned scopes
    if (item.assigned_scopes?.length > 0) {
      item.assigned_scopes.forEach(s => active.add(s));
      return;
    }
    // Scope labour prices
    const prices = item.scope_labour_prices || {};
    TRADES.forEach(t => { if ((prices[t] || 0) > 0) active.add(t); });
    // Category/service_type match
    const cat = item.service_type || item.category || '';
    if (TRADES.includes(cat)) active.add(cat);
  });
  // Labour is always active if items exist and no other trade claimed everything
  if (items.filter(i => !i.is_optional).length > 0) active.add('Labour');
  return active;
}

function hasContractor(items, trade) {
  return items.some(item =>
    (item.assigned_scopes?.includes(trade) || (item.scope_labour_prices?.[trade] || 0) > 0 || (item.service_type || item.category) === trade)
    && item.assigned_contractor_name
  );
}

function hasScopeDesc(items, trade) {
  return items.some(item => {
    if (item.is_optional) return false;
    const inTrade =
      item.assigned_scopes?.includes(trade) ||
      (item.scope_labour_prices?.[trade] || 0) > 0 ||
      (item.service_type || item.category) === trade ||
      (trade === 'Labour');

    if (!inTrade) return false;
    if (item.scope_description) {
      try {
        const parsed = typeof item.scope_description === 'string' ? JSON.parse(item.scope_description) : item.scope_description;
        if (parsed[trade]) return true;
      } catch {}
    }
    if (trade === 'Labour' && item.labour_description) return true;
    if (trade === 'Plumbing' && item.plumbing_description) return true;
    if (trade === 'Electrical' && item.electrical_description) return true;
    if (trade === 'HVAC' && item.hvac_description) return true;
    if (item.description) return true;
    return false;
  });
}

export default function ScopeGapReport({ quotes, servicesByQuote }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const { data: allAttachments = [] } = useQuery({
    queryKey: ['scope-gap-attachments'],
    queryFn: () => base44.entities.QuoteAttachment.list(null, 2000),
    enabled: open,
  });

  const attachmentsByQuote = useMemo(() => {
    const map = {};
    allAttachments.forEach(a => {
      if (!map[a.quote_id]) map[a.quote_id] = [];
      map[a.quote_id].push(a);
    });
    return map;
  }, [allAttachments]);

  const gaps = useMemo(() => {
    return quotes
      .map(q => {
        const items = (servicesByQuote[q.id] || []).filter(i => !i.is_optional);
        if (items.length === 0) return null;

        const activeTrades = getActiveTrades(items);
        const quoteAttachments = attachmentsByQuote[q.id] || [];
        const tradeGaps = [];

        activeTrades.forEach(trade => {
          const issues = [];
          if (!hasScopeDesc(items, trade)) issues.push('scope');
          if (!hasContractor(items, trade)) issues.push('contractor');
          const hasPhoto = quoteAttachments.some(a => a.trade === trade);
          if (!hasPhoto) issues.push('photo');
          if (issues.length > 0) tradeGaps.push({ trade, issues });
        });

        if (tradeGaps.length === 0) return null;
        return { quote: q, tradeGaps };
      })
      .filter(Boolean);
  }, [quotes, servicesByQuote, attachmentsByQuote]);

  const totalGaps = gaps.length;

  return (
    <div className="mb-6">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 rounded-xl border bg-card shadow-sm hover:bg-muted/20 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          {totalGaps > 0
            ? <AlertTriangle className="w-4 h-4 text-amber-500" />
            : <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          }
          <span className="text-sm font-semibold text-foreground">Scope Gap Report</span>
          {totalGaps > 0 ? (
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
              {totalGaps} project{totalGaps !== 1 ? 's' : ''} with gaps
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
              All clear
            </span>
          )}
        </div>
        {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && totalGaps > 0 && (
        <div className="mt-2 border rounded-xl overflow-hidden bg-card shadow-sm divide-y">
          {gaps.map(({ quote: q, tradeGaps }) => (
            <div key={q.id} className="p-3">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <span className="text-xs font-mono text-primary font-semibold mr-2">{q.quote_number}</span>
                  <span className="text-sm font-medium text-foreground">{q.customer_name}</span>
                  {q.renovation_type && <span className="ml-2 text-xs text-muted-foreground">{q.renovation_type}</span>}
                </div>
                <button
                  onClick={() => navigate(`/quote-preview/${q.id}`)}
                  className="text-xs text-primary hover:underline shrink-0"
                >
                  View →
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {tradeGaps.map(({ trade, issues }) => (
                  <div key={trade} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs ${TRADE_COLORS[trade]}`}>
                    <span className="font-semibold">{trade}</span>
                    <span className="text-muted-foreground/60">—</span>
                    {issues.includes('scope') && (
                      <span className="flex items-center gap-0.5 text-red-600" title="Missing scope description">
                        <FileX className="w-3 h-3" /> Scope
                      </span>
                    )}
                    {issues.includes('contractor') && (
                      <span className="flex items-center gap-0.5 text-orange-600" title="No contractor assigned">
                        <UserX className="w-3 h-3" /> Contractor
                      </span>
                    )}
                    {issues.includes('photo') && (
                      <span className="flex items-center gap-0.5 text-slate-500" title="No site photo">
                        <ImageOff className="w-3 h-3" /> Photo
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {open && totalGaps === 0 && (
        <div className="mt-2 border rounded-xl p-6 text-center bg-card">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">No scope gaps found across all active projects.</p>
        </div>
      )}
    </div>
  );
}