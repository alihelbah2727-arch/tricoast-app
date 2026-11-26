import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Sparkles, RefreshCw, Loader2, AlertTriangle, ListChecks } from 'lucide-react';
import { getJobStartDate } from '@/lib/schedulingCascade';

const jobLine = (q) => {
  const start = getJobStartDate(q);
  const who = q.customer_name || 'Unknown customer';
  const num = q.quote_number || 'no quote #';
  const type = q.renovation_type || '—';
  return `${num} · ${who} · ${type}${start ? ` · starts ${start}` : ' · no start date'}`;
};

const SECTIONS = [
  ['Needs Action', 'needsAction'],
  ['Ready to Schedule', 'readyToSchedule'],
  ['Starting within 6 weeks', 'startingNext6Weeks'],
  ['Overdue start', 'overdueStart'],
  ['Scheduling conflicts', 'conflicts'],
  ['Unassigned trades', 'unassignedTrades'],
];

const SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string', description: 'One short sentence capturing the state of scheduling today' },
    summary: { type: 'string', description: 'Two to three sentences of plain-language overview for the scheduling coordinator' },
    priorities: {
      type: 'array',
      description: 'Three to five concrete actions, most urgent first, each naming the job it refers to',
      items: { type: 'string' },
    },
    risk: { type: 'string', description: 'The single biggest risk to starts this week, or an empty string if none' },
  },
  required: ['headline', 'summary', 'priorities'],
};

export default function AiBriefingSummary({ stats, itemLists }) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const generate = async () => {
    setLoading(true);
    setError('');
    try {
      const jobDetail = SECTIONS.map(([label, key]) => {
        const list = itemLists[key] || [];
        const lines = list.slice(0, 6).map((q) => `  - ${jobLine(q)}`).join('\n');
        return `${label} (${list.length}):\n${lines || '  - none'}`;
      }).join('\n');

      const prompt = `You are the operations assistant inside the Scheduling Hub of Tri Coast Renovations, a home renovation contractor. A scheduling coordinator is looking at today's Daily Operations Briefing.

Today is ${new Date().toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.

Current scheduling pipeline numbers:
- Total sold jobs in the active pipeline: ${stats.totalSold}
- Needs action (sold but not yet ready to schedule): ${stats.needsAction}
- Ready to schedule: ${stats.readyToSchedule}
- Starting within the next 6 weeks: ${stats.startingNext6Weeks}
- Overdue start (start date already passed): ${stats.overdueStart}
- Scheduling conflicts: ${stats.conflicts}
- Unassigned trades: ${stats.unassignedTrades}
- Jobs with a scope change after sold: ${stats.scopeChanges}

Jobs behind those numbers (up to six per category):
${jobDetail}

Write a briefing for the coordinator. Be specific and reference real quote numbers or customers from the job list above where it helps. Do not invent jobs or numbers that are not listed. Keep the tone direct and practical, in the voice of an experienced scheduling lead. If a category is empty, do not comment on it.`;

      const res = await base44.integrations.Core.InvokeLLM({ prompt, response_json_schema: SCHEMA });
      setResult(res && typeof res === 'object' ? res : null);
    } catch (e) {
      setError('Could not generate the AI summary. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Generate once when the hub opens — the briefing is waiting, not blank.
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current) return;
    autoRan.current = true;
    generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="rounded-lg border border-primary/25 bg-white/70 px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-primary" />
          <span className="text-xs font-semibold text-foreground">AI Briefing Summary</span>
        </div>
        <button
          onClick={generate}
          disabled={loading}
          className="flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md border border-primary/30 bg-primary/5 text-primary hover:bg-primary/10 disabled:opacity-60 transition-colors"
        >
          {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : result ? <RefreshCw className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
          {loading ? 'Reading the pipeline…' : result ? 'Regenerate' : 'Generate summary'}
        </button>
      </div>

      {!result && !loading && !error && (
        <p className="text-[11px] text-muted-foreground mt-1">
          Turns the numbers above into a short priority list for today.
        </p>
      )}

      {loading && !result && (
        <p className="text-[11px] text-muted-foreground mt-1">Reading today's jobs and priorities…</p>
      )}

      {error && <p className="text-[11px] text-red-600 mt-1">{error}</p>}

      {result && (
        <div className="mt-1.5 space-y-1.5">
          {result.headline && (
            <p className="text-sm font-semibold text-foreground leading-snug">{result.headline}</p>
          )}
          {result.summary && (
            <p className="text-[12px] text-muted-foreground leading-relaxed">{result.summary}</p>
          )}
          {Array.isArray(result.priorities) && result.priorities.length > 0 && (
            <div>
              <div className="flex items-center gap-1 mb-0.5">
                <ListChecks className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Today's priorities</span>
              </div>
              <ol className="space-y-0.5">
                {result.priorities.map((p, i) => (
                  <li key={i} className="text-[12px] text-foreground leading-relaxed flex gap-1.5">
                    <span className="text-primary font-semibold shrink-0">{i + 1}.</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {result.risk && (
            <div className="flex items-start gap-1.5 rounded-md bg-amber-50 border border-amber-200 px-2 py-1">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-800 leading-relaxed">{result.risk}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}