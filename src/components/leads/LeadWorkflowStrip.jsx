// Combined workflow strip for the lead header: the sales milestones on the left and
// the next useful action on the right, so a rep always knows where the lead stands
// and what to do next without scrolling through the dialog.
import React from 'react';
import { Check, Zap, ArrowRight } from 'lucide-react';

// New UI: the steps that have a date (first call, site visit) are buttons; clicking one opens the dates.
const DATED = new Set(['contacted', 'qualified', 'site_visit']);

export default function LeadWorkflowStrip({ workflow, onAction, onStep, stepsOpen = false }) {
  if (!workflow) return null;
  const { milestones = [], next } = workflow;

  return (
    <div className="border-t px-3 py-3 sm:px-6">
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:gap-4">
        {/* Scrolls inside its own container so the milestone row never widens the dialog */}
        <ol className="flex w-full min-w-0 max-w-full items-center gap-1 overflow-x-auto py-0.5">
          {milestones.map((m, i) => (
            <li key={m.key} className="flex shrink-0 items-center gap-1">
              <div
                role={onStep && DATED.has(m.key) ? 'button' : undefined}
                tabIndex={onStep && DATED.has(m.key) ? 0 : undefined}
                title={onStep && DATED.has(m.key) ? 'Set or change the first-call and site-visit dates' : undefined}
                onClick={onStep && DATED.has(m.key) ? () => onStep(m.key) : undefined}
                onKeyDown={onStep && DATED.has(m.key) ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onStep(m.key); } } : undefined}
                data-step={m.key}
                className={`flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 ${m.current ? 'bg-primary/10' : ''} ${onStep && DATED.has(m.key) ? `cursor-pointer hover:bg-muted ${stepsOpen ? 'ring-1 ring-primary/60' : ''}` : ''}`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                    m.done
                      ? 'bg-emerald-500 text-white'
                      : m.current
                        ? 'bg-primary text-primary-foreground'
                        : 'border border-border bg-card text-muted-foreground'
                  }`}
                >
                  {m.done ? <Check className="w-3 h-3" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className={`block whitespace-nowrap text-[11px] font-semibold leading-tight ${m.done || m.current ? 'text-foreground' : 'text-muted-foreground'}`}>
                    {m.label}
                  </span>
                  {m.dateLabel && <span className="block whitespace-nowrap text-[10px] leading-tight text-muted-foreground">{m.dateLabel}</span>}
                </span>
              </div>
              {i < milestones.length - 1 && (
                <span className={`h-px w-4 shrink-0 ${m.done ? 'bg-emerald-400' : 'bg-border'}`} />
              )}
            </li>
          ))}
        </ol>

        {next && (
          <div className="flex w-full items-center gap-2 xl:ml-auto xl:w-auto xl:shrink-0" title={next.hint || undefined} data-testid="lead-next-step">
            <Zap className="w-3.5 h-3.5 shrink-0 text-primary" />
            <p className="min-w-0 flex-1 truncate text-xs text-foreground"><span className="text-muted-foreground">Next:</span> <span className="font-semibold">{next.label}</span></p>
            {next.cta && (
              <button
                type="button"
                onClick={() => onAction?.(next.cta.kind)}
                className="ml-1 inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-md border border-primary/50 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 sm:min-h-0"
              >
                {next.cta.label} <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}