import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CalendarDays, Loader2, Bell, Package } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { format, subDays } from 'date-fns';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_COLORS = {
  Labour:     { bg: 'bg-slate-50',   text: 'text-slate-700',   border: 'border-slate-200' },
  Plumbing:   { bg: 'bg-blue-50',    text: 'text-blue-700',    border: 'border-blue-200' },
  Electrical: { bg: 'bg-amber-50',   text: 'text-amber-700',   border: 'border-amber-200' },
  HVAC:       { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
};

export default function ScheduleAllTradesDialog({ open, onOpenChange, quote, suggestedDate, onSaved }) {
  const [startDate, setStartDate] = useState(suggestedDate || '');
  const [dateType, setDateType] = useState('tentative');
  const [saving, setSaving] = useState(false);
  const [selectedTrades, setSelectedTrades] = useState(TRADES);

  const toggleTrade = (trade) => {
    setSelectedTrades(prev =>
      prev.includes(trade) ? prev.filter(t => t !== trade) : [...prev, trade]
    );
  };

  const materialOrderDate = startDate
    ? format(subDays(new Date(startDate + 'T12:00:00'), 2), 'MMMM d, yyyy')
    : null;

  const handleSave = async () => {
    if (!startDate) {
      toast.error('Please select a start date');
      return;
    }
    if (selectedTrades.length === 0) {
      toast.error('Please select at least one trade');
      return;
    }
    setSaving(true);
    try {
      const entry = { date: startDate, type: dateType };
      const existing = quote?.trade_start_dates || {};
      const newDates = { ...existing };
      selectedTrades.forEach(t => { newDates[t] = entry; });

      await base44.entities.Quote.update(quote.id, { trade_start_dates: newDates });

      // Notify for each selected trade
      await Promise.all(selectedTrades.map(trade =>
        base44.functions.invoke('notifyTradeScheduled', {
          quoteId: quote.id,
          trade,
          startDate,
          dateType,
        })
      ));

      const label = dateType === 'tentative' ? 'tentative' : 'confirmed';
      const tradeLabel = selectedTrades.length === 4 ? 'All trades' : selectedTrades.join(', ');
      toast.success(`${tradeLabel} ${label} start set to ${format(new Date(startDate + 'T12:00:00'), 'MMM d, yyyy')}`);
      onSaved?.(newDates);
      onOpenChange(false);
    } catch (e) {
      toast.error(e.message || 'Something went wrong');
    }
    setSaving(false);
  };

  const handleOpenChange = (val) => {
    if (!val) {
      setStartDate(suggestedDate || '');
      setDateType('tentative');
      setSelectedTrades(TRADES);
    }
    onOpenChange(val);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4" />
            Schedule Project Start
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Trade selector */}
          <div>
            <p className="text-xs text-muted-foreground mb-2">Select trades to schedule:</p>
            <div className="flex flex-wrap gap-1.5">
              {TRADES.map(trade => {
                const c = TRADE_COLORS[trade];
                const active = selectedTrades.includes(trade);
                return (
                  <button
                    key={trade}
                    type="button"
                    onClick={() => toggleTrade(trade)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold border transition-all ${
                      active
                        ? `${c.bg} ${c.text} ${c.border} shadow-sm`
                        : 'bg-muted/30 text-muted-foreground border-border opacity-50'
                    }`}
                  >
                    {trade}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Suggested ETA notice */}
          {suggestedDate && (
            <div className="flex items-center gap-2 text-xs bg-teal-50 border border-teal-200 rounded-lg px-3 py-2 text-teal-700">
              <Package className="w-3.5 h-3.5 shrink-0" />
              Suggested from online material delivery date: <strong>{format(new Date(suggestedDate + 'T12:00:00'), 'MMM d, yyyy')}</strong>
            </div>
          )}

          {/* Tentative / Confirmed toggle */}
          <div className="flex rounded-lg border border-input overflow-hidden text-xs font-medium">
            <button
              type="button"
              onClick={() => setDateType('tentative')}
              className={`flex-1 py-2 transition-colors ${dateType === 'tentative' ? 'bg-secondary text-secondary-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted/40'}`}
            >
              Tentative
            </button>
            <button
              type="button"
              onClick={() => setDateType('confirmed')}
              className={`flex-1 py-2 border-l border-input transition-colors ${dateType === 'confirmed' ? 'bg-secondary text-secondary-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted/40'}`}
            >
              Confirmed
            </button>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">
              {dateType === 'tentative' ? 'Tentative' : 'Confirmed'} Start Date
            </Label>
            <Input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="h-9 text-sm"
              min={format(new Date(), 'yyyy-MM-dd')}
            />
          </div>

          {materialOrderDate && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1.5 text-xs">
              <div className="font-semibold text-amber-800 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5" /> Notifications that will be sent:
              </div>
              <ul className="space-y-1 text-amber-700 pl-5 list-disc">
                <li><strong>PO Orderer:</strong> Order materials by <strong>{materialOrderDate}</strong> (2 days before start)</li>
                <li><strong>Finance:</strong> Verify 2nd payment for quote <strong>{quote?.quote_number}</strong></li>
              </ul>
              {dateType === 'tentative' && (
                <p className="text-amber-600 italic pt-0.5">Note: date is tentative — notifications will indicate this.</p>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => handleOpenChange(false)}>Cancel</Button>
          <Button size="sm" onClick={handleSave} disabled={saving || !startDate || selectedTrades.length === 0} className="gap-2 bg-teal-600 hover:bg-teal-700 text-white border-0">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarDays className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : selectedTrades.length === 4 ? 'Schedule All Trades' : `Schedule ${selectedTrades.length} Trade${selectedTrades.length !== 1 ? 's' : ''}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}