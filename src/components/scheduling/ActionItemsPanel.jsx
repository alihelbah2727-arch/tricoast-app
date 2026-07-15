import React from 'react';
import { CheckCircle2, Circle, ExternalLink, AlertTriangle, CalendarClock, Package, FileText, DollarSign, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

/**
 * Derives a list of contextual action items for a quote in the scheduling grid.
 * Each item: { id, icon, label, done, critical, action? }
 */
function getActionItems({ quote, p1Verified, matEta, materialLineItems }) {
  const items = [];

  // 1. P1 verified?
  items.push({
    id: 'p1',
    icon: DollarSign,
    label: 'Payment 1 verified',
    done: !!p1Verified,
    critical: !p1Verified,
  });

  // 2. Contract signed?
  items.push({
    id: 'contract',
    icon: FileText,
    label: 'Contract signed',
    done: !!quote.customer_signature_date,
    critical: !quote.customer_signature_date,
  });

  // 3. Online materials have ETAs?
  const hasOnline = matEta && matEta.total > 0;
  if (hasOnline) {
    const allEta = matEta.withEta === matEta.total;
    items.push({
      id: 'eta',
      icon: Package,
      label: allEta
        ? `Material ETAs confirmed (${matEta.total})`
        : `Enter material ETAs (${matEta.withEta}/${matEta.total} done)`,
      done: allEta,
      critical: !allEta,
      linkTo: `/quote/${quote.id}`,
    });
  }

  // 4. Call customer for tentative start date (once P1 is verified)
  if (p1Verified) {
    items.push({
      id: 'tentative_call',
      icon: Phone,
      label: quote.called_tentative_start ? 'Called customer — tentative start date' : 'Call customer for tentative start date',
      done: !!quote.called_tentative_start,
      critical: !quote.called_tentative_start,
    });
  }

  // 5. Trade start dates scheduled?
  const hasStart = quote.trade_start_dates && Object.values(quote.trade_start_dates).some(v => v);
  items.push({
    id: 'schedule',
    icon: CalendarClock,
    label: hasStart ? 'Trade dates scheduled' : 'Schedule trade start dates',
    done: !!hasStart,
    critical: !hasStart && !!p1Verified,
    linkTo: !hasStart ? `/quote/${quote.id}` : undefined,
  });

  // 5. Scheduling notified / actioned?
  items.push({
    id: 'notified',
    icon: CheckCircle2,
    label: quote.scheduling_notified ? 'Marked as actioned' : 'Mark as actioned',
    done: !!quote.scheduling_notified,
    critical: false,
  });

  return items;
}

export default function ActionItemsPanel({ quote, p1Verified, matEta, materialLineItems, onToggleActioned, toggling }) {
  const items = getActionItems({ quote, p1Verified, matEta, materialLineItems });
  const doneCount = items.filter(i => i.done).length;
  const total = items.length;
  const pct = Math.round((doneCount / total) * 100);

  return (
    <div className="border rounded-xl bg-card p-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">Action Items</h4>
        <div className="flex items-center gap-2">
          <div className="w-24 h-1.5 bg-muted rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${pct === 100 ? 'bg-emerald-500' : 'bg-primary'}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="text-xs font-medium text-muted-foreground">{doneCount}/{total}</span>
        </div>
      </div>

      {/* Items */}
      <ul className="space-y-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          const content = (
            <li
              key={item.id}
              className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors
                ${item.done
                  ? 'text-muted-foreground'
                  : item.critical
                    ? 'bg-red-50 text-red-700'
                    : 'bg-muted/50 text-foreground'}
                ${item.id === 'notified' ? 'cursor-pointer hover:bg-amber-50 hover:text-amber-800' : ''}
                ${item.linkTo && !item.done ? 'cursor-pointer hover:bg-blue-50 hover:text-blue-800' : ''}
              `}
              onClick={item.id === 'notified' ? onToggleActioned : undefined}
            >
              {item.done
                ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                : item.critical
                  ? <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  : <Circle className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              }
              <span className={`flex-1 ${item.done ? 'line-through opacity-60' : 'font-medium'}`}>{item.label}</span>
              {item.linkTo && !item.done && (
                <ExternalLink className="w-3 h-3 shrink-0 opacity-50" />
              )}
              {item.id === 'notified' && toggling && (
                <span className="text-xs opacity-50">Saving…</span>
              )}
            </li>
          );

          if (item.linkTo && !item.done) {
            return (
              <Link key={item.id} to={item.linkTo} onClick={e => e.stopPropagation()}>
                {content}
              </Link>
            );
          }
          return <React.Fragment key={item.id}>{content}</React.Fragment>;
        })}
      </ul>
    </div>
  );
}