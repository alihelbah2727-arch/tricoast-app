import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { HardHat, User, X, ChevronDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_COLORS = {
  Labour:     { bg: 'bg-blue-50',    border: 'border-blue-200',   text: 'text-blue-700',   badge: 'bg-blue-100 text-blue-700' },
  Plumbing:   { bg: 'bg-cyan-50',    border: 'border-cyan-200',   text: 'text-cyan-700',   badge: 'bg-cyan-100 text-cyan-700' },
  Electrical: { bg: 'bg-amber-50',   border: 'border-amber-200',  text: 'text-amber-700',  badge: 'bg-amber-100 text-amber-700' },
  HVAC:       { bg: 'bg-orange-50',  border: 'border-orange-200', text: 'text-orange-700', badge: 'bg-orange-100 text-orange-700' },
};

export default function TradeContractorCards({ tradeContractors = {}, onChange, readOnly = false }) {
  const [openTrade, setOpenTrade] = useState(null);
  const [search, setSearch] = useState('');

  const { data: contractors = [] } = useQuery({
    queryKey: ['contractors-for-assignment'],
    queryFn: () => base44.entities.Contractor.list(),
    staleTime: 60000,
  });

  const handleAssign = (trade, contractor) => {
    onChange({ ...tradeContractors, [trade]: { name: contractor.name, email: contractor.email || '', trade: contractor.trade } });
    setOpenTrade(null);
    setSearch('');
  };

  const handleClear = (trade, e) => {
    e.stopPropagation();
    const updated = { ...tradeContractors };
    delete updated[trade];
    onChange(updated);
  };

  // Trades that have service items with scope prices > 0 could be highlighted,
  // but we keep it simple and show all 4 trades always.
  const activeTrades = TRADES.filter(t =>
    Object.values(tradeContractors).some(c => c) || true
  );

  return (
    <div className="mb-4">
      <div className="flex items-center gap-2 mb-2">
        <HardHat className="w-3.5 h-3.5 text-muted-foreground" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Trade Contractors</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {TRADES.map(trade => {
          const assigned = tradeContractors[trade];
          const colors = TRADE_COLORS[trade];
          const filtered = contractors.filter(c => {
            const matchTrade = !c.trade || c.trade === trade || c.trade === 'General';
            const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || (c.email || '').toLowerCase().includes(search.toLowerCase());
            return matchTrade && matchSearch;
          });

          if (readOnly) {
            return (
              <div key={trade} className={`rounded-lg border p-2.5 ${assigned ? `${colors.bg} ${colors.border}` : 'border-border bg-muted/30'}`}>
                <div className={`text-xs font-semibold mb-1 ${assigned ? colors.text : 'text-muted-foreground'}`}>{trade}</div>
                {assigned ? (
                  <div className="flex items-center gap-1.5">
                    <User className={`w-3 h-3 shrink-0 ${colors.text}`} />
                    <span className="text-xs font-medium truncate">{assigned.name}</span>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground/60 italic">Unassigned</span>
                )}
              </div>
            );
          }

          return (
            <Popover key={trade} open={openTrade === trade} onOpenChange={open => { setOpenTrade(open ? trade : null); setSearch(''); }}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={`rounded-lg border p-2.5 text-left w-full transition-colors hover:opacity-90 ${assigned ? `${colors.bg} ${colors.border}` : 'border-dashed border-border bg-muted/20 hover:bg-muted/40'}`}
                >
                  <div className={`text-xs font-semibold mb-1 ${assigned ? colors.text : 'text-muted-foreground'}`}>{trade}</div>
                  {assigned ? (
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <User className={`w-3 h-3 shrink-0 ${colors.text}`} />
                        <span className="text-xs font-medium truncate">{assigned.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={e => handleClear(trade, e)}
                        className={`shrink-0 rounded-full p-0.5 hover:bg-black/10 ${colors.text}`}
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 text-muted-foreground/60">
                      <span className="text-xs">+ Assign</span>
                      <ChevronDown className="w-3 h-3" />
                    </div>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-64 p-0" align="start">
                <div className="p-2 border-b">
                  <input
                    autoFocus
                    className="w-full text-xs px-2 py-1.5 border border-input rounded-md bg-transparent focus:outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground"
                    placeholder={`Search ${trade} contractors...`}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </div>
                <div className="max-h-48 overflow-y-auto">
                  {filtered.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-muted-foreground text-center">No contractors found</div>
                  ) : filtered.map(c => (
                    <button
                      key={c.id}
                      type="button"
                      className={`w-full text-left px-3 py-2 text-xs hover:bg-accent transition-colors flex items-center justify-between gap-2 ${assigned?.name === c.name ? 'bg-accent/50 font-semibold' : ''}`}
                      onClick={() => handleAssign(trade, c)}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{c.name}</div>
                        {c.email && <div className="text-muted-foreground truncate">{c.email}</div>}
                      </div>
                      {c.trade && (
                        <span className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded-full ${colors.badge}`}>{c.trade}</span>
                      )}
                    </button>
                  ))}
                </div>
                {assigned && (
                  <div className="p-2 border-t">
                    <Button variant="ghost" size="sm" className="w-full h-7 text-xs text-destructive hover:text-destructive hover:bg-destructive/10" onClick={e => handleClear(trade, e)}>
                      <X className="w-3 h-3 mr-1" /> Remove Assignment
                    </Button>
                  </div>
                )}
              </PopoverContent>
            </Popover>
          );
        })}
      </div>
    </div>
  );
}