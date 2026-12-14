import React, { useEffect, useState, useRef } from 'react';
import { Sparkles, RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

// Renders the LLM briefing safely: escape HTML entities, then re-apply **bold**
// and line breaks so we never inject raw HTML from the model output.
const ENT_MAP = { '&': '\u0026amp;', '<': '\u0026lt;', '>': '\u0026gt;' };
function BriefingText({ text }) {
  const safe = text
    .replace(/[&<>]/g, (c) => ENT_MAP[c])
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br/>');
  return (
    <div
      className="text-sm text-foreground leading-relaxed [&_strong]:font-semibold [&_strong]:text-foreground prose-p:my-1"
      style={{ whiteSpace: 'pre-wrap' }}
      dangerouslySetInnerHTML={{ __html: safe }}
    />
  );
}

export default function DashboardAIBriefing({ role, contextString }) {
  const [briefing, setBriefing] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const lastContextRef = useRef('');
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!contextString || contextString === lastContextRef.current) return;
    // Debounce: rapidly changing filters (a manager clicking through rep/region/
    // date one after another) produce ONE briefing request, not one per click.
    const timer = setTimeout(() => {
      lastContextRef.current = contextString;
      generate();
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextString]);

  async function generate() {
    if (!contextString) return;
    // Sequence guard: a slow earlier response must never overwrite a newer one.
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(false);
    try {
      const prompt = `You are an executive assistant for Tri Coast Renovations, a Canadian home renovation sales CRM. Generate a concise, actionable daily briefing for a ${role || 'team member'} based on the live dashboard data below.

Write in a warm, direct tone. Structure as 3 short parts:
1. **Today's Focus** — the single most important priority right now (1 sentence).
2. **By the Numbers** — 2-3 key figures from the data, each with a quick takeaway (2-3 short lines).
3. **Recommended Next Action** — one concrete next step tied to the data (1 sentence).

Keep it under 90 words total. Use plain text with **bold** headers. Do not invent numbers — only use what's provided.

Dashboard data:
${contextString}`;

      const res = await base44.integrations.Core.InvokeLLM({
        prompt,
        response_json_schema: {
          type: 'object',
          properties: {
            briefing: { type: 'string' },
          },
        },
      });
      if (requestId !== requestIdRef.current) return;
      setBriefing(res.briefing || '');
    } catch (e) {
      if (requestId !== requestIdRef.current) return;
      setError(true);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }

  if (!contextString) return null;

  return (
    <Card className="rounded-md border-[#e7dfd1] bg-[#fbf9f4] text-[#17243a] shadow-none dark:border-border dark:bg-card dark:text-foreground">
      <div className="flex items-center justify-between border-b border-[#e7dfd1] dark:border-border px-4 py-1.5">
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-[#d95c2b]">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="flex items-baseline gap-2">
            <h3 className="text-[13px] font-bold uppercase tracking-wide text-[#17243a] dark:text-foreground">AI Briefing</h3>
            <p className="hidden text-[12px] text-[#5b6577] dark:text-muted-foreground sm:block">Your dashboard, summarized</p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={generate} disabled={loading} className="h-8 px-2">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span className="text-xs ml-1 hidden sm:inline">{loading ? 'Summarizing…' : 'Refresh'}</span>
        </Button>
      </div>
      <div className="px-4 py-3">
        {loading && !briefing && (
          <div className="space-y-2">
            <div className="h-3 rounded bg-muted animate-pulse w-3/4" />
            <div className="h-3 rounded bg-muted animate-pulse w-1/2" />
            <div className="h-3 rounded bg-muted animate-pulse w-2/3" />
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 text-sm text-amber-700">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Couldn't generate briefing right now. Click refresh to try again.
          </div>
        )}
        {briefing && (
          <BriefingText text={briefing} />
        )}
        {!loading && !error && !briefing && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="w-4 h-4" />
            Nothing to brief yet — add data to the dashboard to get a summary.
          </div>
        )}
      </div>
    </Card>
  );
}