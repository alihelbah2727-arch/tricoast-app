import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Sparkles, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';
import { parseISO, formatDistanceToNow } from 'date-fns';

const FIELD_LABELS = {
  material: 'Material',
  sku: 'SKU',
  store: 'Store',
  source: 'Source',
  eta: 'ETA',
  quantity: 'Quantity',
  qty_unit: 'Qty Unit',
  unit_price: 'Unit Price',
  material_allowance: 'Material Allowance',
  retail: 'Retail',
  price_per_unit_sold: 'Price Per Unit Sold',
  total_allowance: 'Total Allowance',
  description: 'Description',
  vendor_name: 'Vendor',
  reason: 'Reason',
};

function parseChanges(log) {
  if (!log.changes) return [];
  try {
    return Object.entries(JSON.parse(log.changes)).map(([field, val]) => ({
      field,
      old: val?.old,
      new: val?.new,
    }));
  } catch {
    return [];
  }
}

function buildDigest(jobGroups) {
  // Top 8 jobs by latest edit, summarized for the LLM.
  const top = jobGroups.slice(0, 8);
  const lines = top.map(g => {
    const counts = { created: 0, updated: 0, deleted: 0 };
    const fieldHits = {};
    g.edits.forEach(e => {
      counts[e.log.action] = (counts[e.log.action] || 0) + 1;
      if (e.log.action === 'updated') {
        parseChanges(e.log).forEach(c => {
          fieldHits[c.field] = (fieldHits[c.field] || 0) + 1;
        });
      }
    });
    const parts = [];
    if (counts.created) parts.push(`${counts.created} added`);
    if (counts.updated) parts.push(`${counts.updated} edited`);
    if (counts.deleted) parts.push(`${counts.deleted} removed`);
    const fields = Object.keys(fieldHits)
      .sort((a, b) => fieldHits[b] - fieldHits[a])
      .slice(0, 4)
      .map(f => FIELD_LABELS[f] || f);
    return `- ${g.quote.quote_number} (${g.quote.customer_name}, ${g.quote.status || 'Sold'}): ${parts.join(', ') || 'no changes'}${fields.length ? ` — fields: ${fields.join(', ')}` : ''} — last ${formatDistanceToNow(parseISO(g.latest))}`;
  });
  return lines.join('\n');
}

export default function MaterialEditsBriefing({ jobGroups, totals }) {
  const [summary, setSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const autoStartedRef = useRef(false);

  const hasData = jobGroups && jobGroups.length > 0;

  const generateSummary = async () => {
    setLoading(true);
    setSummary('');
    setGenerated(false);
    setCollapsed(false);

    const digest = buildDigest(jobGroups);
    const prompt = `You are a purchasing operations analyst for a home renovation company. Today is ${new Date().toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.

Here is the recent material edit activity on sold jobs:
- Jobs with post-sale material edits: ${totals?.jobs ?? 0}
- Total edits: ${totals?.edits ?? 0}
- Added: ${totals?.byAction?.created ?? 0}, Edited: ${totals?.byAction?.updated ?? 0}, Removed: ${totals?.byAction?.deleted ?? 0}

Most active jobs (newest first):
${digest || 'No edits recorded.'}

Write a concise purchasing briefing (3–5 sentences) summarizing what has changed on sold jobs' materials and what purchasing should prioritize. Call out jobs with the most churn, repeated edits to the same field, or edits to pricing/SKU that may need a PO refresh. Be direct, specific, and use the actual job numbers and customer names. Use plain language — no markdown headers, no bullet points. End with one clear recommended priority action.`;

    try {
      const result = await base44.integrations.Core.InvokeLLM({ prompt });
      setSummary(result);
      setGenerated(true);
    } catch (e) {
      setSummary('');
    } finally {
      setLoading(false);
    }
  };

  // Auto-generate once data is available.
  useEffect(() => {
    if (autoStartedRef.current) return;
    if (hasData) {
      autoStartedRef.current = true;
      generateSummary();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasData]);

  if (!hasData) return null;

  return (
    <Card className="overflow-hidden border-primary/20">
      <div className="bg-gradient-to-r from-secondary to-secondary/90 px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-white">Material Edits Briefing</span>
          {generated && (
            <span className="text-xs text-white/50 ml-2">
              Generated {new Date().toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {generated && !loading && (
            <button
              onClick={() => setCollapsed(c => !c)}
              className="text-white/60 hover:text-white transition-colors"
            >
              {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          <Button
            size="sm"
            onClick={generateSummary}
            disabled={loading}
            className="bg-primary hover:bg-primary/90 text-white text-xs h-7 px-3"
          >
            {loading ? (
              <><RefreshCw className="w-3 h-3 animate-spin mr-1" /> Generating...</>
            ) : generated ? (
              <><RefreshCw className="w-3 h-3 mr-1" /> Refresh</>
            ) : (
              <><Sparkles className="w-3 h-3 mr-1" /> Generate</>
            )}
          </Button>
        </div>
      </div>

      {!collapsed && (
        <div className="px-5 py-4 min-h-[56px] flex items-center">
          {loading && (
            <div className="flex items-center gap-3 w-full">
              <div className="flex gap-1">
                <span className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
              <span className="text-sm text-muted-foreground">Analyzing material edits...</span>
            </div>
          )}
          {generated && !loading && summary && (
            <p className="text-sm text-foreground leading-relaxed">{summary}</p>
          )}
          {!generated && !loading && (
            <p className="text-sm text-muted-foreground italic">Click "Generate" for an AI summary of recent material edits.</p>
          )}
        </div>
      )}
    </Card>
  );
}