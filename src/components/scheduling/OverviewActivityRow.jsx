import React from 'react';
import { format, isToday } from 'date-fns';
import { ChevronRight, ChevronDown, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ADD_ON_TYPE_BADGES } from '@/lib/quoteUtils';

export default function OverviewActivityRow({ item, schedulerLabelByQuoteId = {}, chevron = null }) {
  const Icon = item.icon;
  const schedulerLabel = item.quoteId ? schedulerLabelByQuoteId[item.quoteId] : null;
  const badge = item.addOnType ? ADD_ON_TYPE_BADGES[item.addOnType] : null;
  return (
    <div className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors group ${item.pulse ? 'call-pulse' : 'hover:bg-muted/40'}`}>
      {chevron ? (
        <button
          onClick={e => { e.stopPropagation(); chevron.onToggle(); }}
          className="flex items-center gap-0.5 -ml-1 px-1 py-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
          title={chevron.open ? 'Hide add-ons' : `Show ${chevron.count} add-on${chevron.count !== 1 ? 's' : ''}`}
          aria-expanded={chevron.open}
        >
          {chevron.open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          <span className="text-[10px] font-semibold">{chevron.count}</span>
        </button>
      ) : null}
      <div className={`p-1.5 rounded-md ${item.bg} shrink-0`}>
        <Icon className={`w-3.5 h-3.5 ${item.color}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-foreground truncate">{item.label}</p>
        {item.sub && <p className="text-xs text-muted-foreground font-mono">{item.sub}</p>}
      </div>
      {badge && (
        <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-semibold shrink-0 ${badge.cls}`} title={badge.title}>
          {badge.label}
        </span>
      )}
      {schedulerLabel && (
        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 font-semibold shrink-0" title={`Scheduler: ${schedulerLabel} (by district)`}>
          {schedulerLabel}
        </span>
      )}
      {item.ts && (
        <span className="text-xs text-muted-foreground shrink-0 mr-1">
          {isToday(new Date(item.ts)) ? format(new Date(item.ts), 'h:mm a') : format(new Date(item.ts), 'MMM d')}
        </span>
      )}
      {item.actions?.map((action, i) =>
        action.to ? (
          <Link key={i} to={action.to}>
            <button className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${action.className || 'bg-muted hover:bg-muted/80 text-foreground'}`}>
              {action.icon && <action.icon className="w-3 h-3" />}
              {action.label}
            </button>
          </Link>
        ) : (
          <button
            key={i}
            onClick={e => { e.stopPropagation(); action.onClick?.(); }}
            disabled={action.loading}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors disabled:opacity-50 ${action.className || 'bg-muted hover:bg-muted/80 text-foreground'}`}
          >
            {action.loading ? <Loader2 className="w-3 h-3 animate-spin" /> : action.icon && <action.icon className="w-3 h-3" />}
            {action.label}
          </button>
        )
      )}
    </div>
  );
}