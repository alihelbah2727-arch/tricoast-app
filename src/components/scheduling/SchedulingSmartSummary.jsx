import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Sparkles, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';

export default function SchedulingSmartSummary({ quotes, servicesByQuote }) {
  const [summary, setSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [collapsed, setCollapsed] = useState(false);


  const generateSummary = async () => {
    setLoading(true);
    setGenerated(false);

    const soldQuotes = quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    const needsAction = soldQuotes.filter(q => !q.scheduling_notified);
    const actioned = soldQuotes.filter(q => q.scheduling_notified);

    const regionBreakdown = soldQuotes.reduce((acc, q) => {
      const r = q.region || 'Unknown';
      acc[r] = (acc[r] || 0) + 1;
      return acc;
    }, {});

    const renoBreakdown = soldQuotes.reduce((acc, q) => {
      const r = q.renovation_type || 'Unknown';
      acc[r] = (acc[r] || 0) + 1;
      return acc;
    }, {});

    const prompt = `You are a scheduling coordinator assistant. Summarize the following scheduling dashboard data in 3-4 concise bullet points for a daily briefing. Be direct and action-oriented.

Data:
- Total sold jobs requiring scheduling: ${soldQuotes.length}
- Jobs needing action (not yet actioned): ${needsAction.length}
- Jobs already actioned: ${actioned.length}
- Region breakdown: ${JSON.stringify(regionBreakdown)}
- Renovation type breakdown: ${JSON.stringify(renoBreakdown)}

Provide:
1. A one-line status overview
2. Priority focus (what needs attention most)
3. Regional or reno-type highlights if notable
4. One recommended next step

Keep it under 120 words. Use plain language, no markdown headers.`;

    const result = await base44.integrations.Core.InvokeLLM({ prompt });
    setSummary(result);
    setLoading(false);
    setGenerated(true);
  };

  return (
    <Card className="p-5 mb-6 border-teal-200 bg-teal-50/30">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-teal-600" />
          <span className="text-sm font-semibold text-teal-800">AI Scheduling Briefing</span>
        </div>
        <div className="flex items-center gap-1.5">
          {generated && (
            <Button variant="ghost" size="sm" onClick={generateSummary} disabled={loading} className="h-7 text-xs gap-1.5 text-teal-700 hover:text-teal-800">
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
          )}
          {generated && (
            <Button variant="ghost" size="sm" onClick={() => setCollapsed(c => !c)} className="h-7 text-xs text-teal-700">
              {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </Button>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-teal-700">
          <div className="w-3.5 h-3.5 border-2 border-teal-400 border-t-teal-700 rounded-full animate-spin" />
          Generating scheduling briefing...
        </div>
      )}

      {generated && !collapsed && !loading && (
        <p className="text-sm text-teal-900 leading-relaxed whitespace-pre-line">{summary}</p>
      )}

      {!generated && !loading && (
        <button onClick={generateSummary} className="text-sm text-teal-700 italic underline hover:text-teal-900">Click to generate scheduling briefing</button>
      )}
    </Card>
  );
}