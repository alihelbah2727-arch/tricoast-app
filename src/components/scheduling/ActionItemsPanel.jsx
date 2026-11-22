import React from 'react';
import { CheckCircle2, Circle, ExternalLink, AlertTriangle, CalendarClock, Package, FileText, DollarSign, ShieldCheck, Loader2, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getCriticalGates } from '@/lib/schedulingGates';

/**
 * Returns true if the job start date is within 14 days from now (or in the past).
 */
function isWithin2Weeks(quote) {
  // Check both job_start_date and any trade_start_dates
  const dates = [];
  if (quote.job_start_date) dates.push(quote.job_start_date);
  const tradeDates = Object.values(quote.trade_start_dates || {}).map(v => typeof v === 'object' ? v?.date : v).filter(Boolean);
  dates.push(...tradeDates);
  if (dates.length === 0) return false;
  const earliest = dates.sort()[0];
  const diffMs = new Date(earliest + 'T00:00:00') - new Date();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  return diffDays <= 14;
}

/**
 * Derives a list of contextual action items for a quote in the scheduling grid.
 */
function getActionItems({ quote, p1Verified, matEta, materialLineItems, onScheduleOpen, onScopeOpen }) {
  const items = [];
  const within2Weeks = isWithin2Weeks(quote);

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
      action: 'scope',
      linkTo: `/quote/${quote.id}`,
    });
  }

  // 4. Trade start dates scheduled?
  const hasStart = quote.trade_start_dates && Object.values(quote.trade_start_dates).some(v => v);
  items.push({
    id: 'schedule',
    icon: CalendarClock,
    label: hasStart ? 'Trade dates scheduled' : 'Schedule trade start dates',
    done: !!hasStart,
    critical: !hasStart && !!p1Verified,
    action: hasStart ? undefined : 'schedule',
    linkTo: !hasStart && !onScheduleOpen ? `/quote/${quote.id}` : undefined,
  });

  // 5. Contractor acceptance verified — ONLY required within 2 weeks of start
  if (within2Weeks) {
    const hasContractors = Object.values(quote.trade_contractors || {}).some(n => n && n.trim());
    if (hasContractors) {
      items.push({
        id: 'contractor_acceptance',
        icon: ShieldCheck,
        label: quote.contractor_acceptance_verified
          ? 'Contractor acceptance verified ✓'
          : '⚠️ Verify contractor has accepted this job',
        done: !!quote.contractor_acceptance_verified,
        critical: !quote.contractor_acceptance_verified,
        isCheckbox: true,
      });
    }
  }

  // 6. Scheduling notified / actioned?
  items.push({
    id: 'notified',
    icon: CheckCircle2,
    label: quote.scheduling_notified ? 'Marked as actioned' : 'Mark as actioned',
    done: !!quote.scheduling_notified,
    critical: false,
  });

  return items;
}

export default function ActionItemsPanel({ quote, p1Verified, matEta, materialLineItems, onToggleActioned, toggling, onScheduleOpen, onScopeOpen, onQuoteUpdated }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [verifying, setVerifying] = React.useState(false);

  const items = getActionItems({ quote, p1Verified, matEta, materialLineItems, onScheduleOpen, onScopeOpen });
  const gate = getCriticalGates({ quote, p1Verified });
  const doneCount = items.filter(i => i.done).length;
  const total = items.length;
  const pct = Math.round((doneCount / total) * 100);

  const handleVerifyAcceptance = async (e) => {
    e.stopPropagation();
    setVerifying(true);
    try {
      await base44.functions.invoke('updateSchedulingStep', {
        quote_id: quote.id,
        fields: {
          contractor_acceptance_verified: true,
          contractor_acceptance_verified_at: new Date().toISOString(),
          contractor_acceptance_verified_by: user?.email,
        },
      });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      onQuoteUpdated?.();
      toast.success('Contractor acceptance verified');
    } catch {
      toast.error('Failed to save');
    }
    setVerifying(false);
  };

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

          const handleClick = (e) => {
            if (item.id === 'notified') { onToggleActioned?.(); return; }
            if (item.id === 'contractor_acceptance' && !item.done) { handleVerifyAcceptance(e); return; }
            if (!item.done) {
              if (item.action === 'schedule' && onScheduleOpen) { e.stopPropagation(); onScheduleOpen(); return; }
              if (item.action === 'scope' && onScopeOpen) { e.stopPropagation(); onScopeOpen(); return; }
            }
          };

          const gateLocked = !item.done && !gate.gatesMet && item.id !== 'p1' && item.id !== 'contract';
          const isClickable = !gateLocked && (item.id === 'notified' ||
            (item.id === 'contractor_acceptance' && !item.done) ||
            (!item.done && item.action === 'schedule' && onScheduleOpen) ||
            (!item.done && item.action === 'scope' && onScopeOpen) ||
            (!item.done && item.linkTo));

          const showExternalLink = !item.done && item.linkTo && !(item.action === 'schedule' && onScheduleOpen) && !(item.action === 'scope' && onScopeOpen);
          const showInlineAction = !item.done && (
            (item.action === 'schedule' && onScheduleOpen) ||
            (item.action === 'scope' && onScopeOpen)
          );

          const content = (
            <li
              key={item.id}
              title={gateLocked ? gate.reason : undefined}
              className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors
                ${gateLocked ? 'bg-amber-50 text-amber-700' : item.done ? 'text-muted-foreground' : item.critical ? 'bg-red-50 text-red-700' : 'bg-muted/50 text-foreground'}
                ${isClickable ? 'cursor-pointer hover:bg-blue-50 hover:text-blue-800' : ''}
                ${item.id === 'notified' ? 'hover:bg-amber-50 hover:text-amber-800' : ''}
                ${item.id === 'contractor_acceptance' && !item.done ? 'hover:bg-orange-50 hover:text-orange-800 border border-orange-200' : ''}
              `}
              onClick={handleClick}
            >
              {gateLocked
                ? <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                : item.done
                  ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  : item.critical
                    ? <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                    : <Circle className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              }
              <span className={`flex-1 ${item.done ? 'line-through opacity-60' : 'font-medium'}`}>{item.label}</span>
              {item.id === 'contractor_acceptance' && !item.done && (
                verifying
                  ? <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                  : <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 shrink-0">Check ✓</span>
              )}
              {showInlineAction && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 shrink-0">Open →</span>
              )}
              {showExternalLink && (
                <ExternalLink className="w-3 h-3 shrink-0 opacity-50" />
              )}
              {item.id === 'notified' && toggling && (
                <span className="text-xs opacity-50">Saving…</span>
              )}
            </li>
          );

          if (showExternalLink) {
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