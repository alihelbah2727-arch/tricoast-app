import React from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { ExternalLink, MapPin, User, Wrench, Calendar, Phone, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';

export default function GanttJobPopover({ quote, trade, tradeStart, tradeEnd, barStyle, barClass, extraBarClass = '', canEdit = false, taskName, taskEntityId, templateId, onDeleteTask, onDeleteTemplate, onPointerDown, children }) {
  const navigate = useNavigate();

  const tradeDates = quote.trade_start_dates || {};
  const allTrades = Object.entries(tradeDates).filter(([, v]) => v);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <div
          className={`absolute top-0 h-full rounded flex items-center px-1.5 text-white text-[10px] font-semibold whitespace-nowrap shadow-sm cursor-pointer hover:brightness-110 transition-all ${barClass} ${extraBarClass}`}
          style={{ ...barStyle, minWidth: 'max-content' }}
          title={`${quote.customer_name} · ${trade}`}
          onPointerDown={onPointerDown}
        >
          {children}
        </div>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0 z-50" side="top" align="start">
        <div className="p-3 border-b bg-muted/40">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">{quote.customer_name}</p>
              {quote.quote_number && (
                <p className="text-xs text-muted-foreground font-mono">#{quote.quote_number}</p>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1 shrink-0"
              onClick={() => navigate(`/quote/${quote.id}`)}
            >
              <ExternalLink className="w-3 h-3" /> Open
            </Button>
          </div>
        </div>

        <div className="p-3 space-y-2 text-xs">
          {quote.renovation_type && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span>{quote.renovation_type}</span>
            </div>
          )}
          {quote.customer_address && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{quote.customer_address}</span>
            </div>
          )}
          {quote.sales_rep_name && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <User className="w-3.5 h-3.5 shrink-0" />
              <span>{quote.sales_rep_name}</span>
            </div>
          )}
          {quote.customer_phone && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>{quote.customer_phone}</span>
            </div>
          )}

          {allTrades.length > 0 && (
            <div className="pt-1 border-t">
              <p className="font-semibold text-foreground mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" /> Trade Schedule
              </p>
              <div className="space-y-1">
                {allTrades.map(([t, val]) => {
                  const dateStr = typeof val === 'object' ? (val.date || val.confirmed) : val;
                  if (!dateStr) return null;
                  try {
                    const d = new Date(dateStr.slice(0, 10));
                    return (
                      <div key={t} className={`flex items-center justify-between ${t === trade ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                        <span>{t}</span>
                        <span>{format(d, 'MMM d, yyyy')}</span>
                      </div>
                    );
                  } catch { return null; }
                })}
              </div>
            </div>
          )}

          {quote.notes && (
            <div className="pt-1 border-t">
              <p className="text-muted-foreground italic line-clamp-2">{quote.notes}</p>
            </div>
          )}

          {canEdit && taskEntityId && (
            <div className="p-3 pt-2 border-t space-y-2">
              <Button
                size="sm"
                variant="outline"
                className="w-full h-8 text-xs gap-1.5 border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => onDeleteTask?.(taskEntityId)}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Task{taskName ? `: ${taskName}` : ''}
              </Button>
              {templateId && (
                <Button
                  size="sm"
                  variant="destructive"
                  className="w-full h-8 text-xs gap-1.5"
                  onClick={() => onDeleteTemplate?.(quote.id, templateId)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Entire Schedule (Template)
                </Button>
              )}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}