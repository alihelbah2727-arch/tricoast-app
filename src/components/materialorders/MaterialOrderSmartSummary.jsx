import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Sparkles, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';

export default function MaterialOrderSmartSummary({ quotes, materials, materialOrders, groupedMaterials }) {
  const [summary, setSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [collapsed, setCollapsed] = useState(false);


  const generateSummary = async () => {
    setLoading(true);
    setGenerated(false);

    const totalAllowance = quotes.reduce((sum, q) =>
      sum + (groupedMaterials[q.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0), 0
    );

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const overdueOnline = materials.filter(m => {
      if (m.source !== 'Online' || !m.eta) return false;
      const eta = new Date(m.eta);
      return !isNaN(eta) && eta < today;
    });

    const incompletePOs = materialOrders.filter(po => po.status === 'Incomplete');
    const completePOs = materialOrders.filter(po => po.status === 'Complete');

    const storeBreakdown = quotes.reduce((acc, q) => {
      const key = q.store_name || 'Unknown Store';
      if (!acc[key]) acc[key] = { count: 0, total: 0 };
      acc[key].count += 1;
      acc[key].total += (groupedMaterials[q.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0);
      return acc;
    }, {});

    const topStores = Object.entries(storeBreakdown)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 3)
      .map(([store, { count, total }]) => `${store}: ${count} orders ($${total.toFixed(0)})`);

    const prompt = `You are a material procurement assistant. Summarize the following material orders dashboard data in 3-4 concise bullet points for a daily briefing. Be direct and action-oriented.

Data:
- Total active material orders (sold quotes with materials): ${quotes.length}
- Total combined allowance: $${totalAllowance.toFixed(2)}
- Standalone POs: ${materialOrders.length} total (${incompletePOs.length} incomplete, ${completePOs.length} complete)
- Overdue online materials (past ETA, not received): ${overdueOnline.length}
- Top stores by allowance: ${topStores.join('; ')}

Provide:
1. A one-line status overview of material orders
2. Any urgent items (overdue materials, incomplete POs)
3. Notable store or volume highlights
4. One recommended next step

Keep it under 120 words. Use plain language, no markdown headers.`;

    const result = await base44.integrations.Core.InvokeLLM({ prompt });
    setSummary(result);
    setLoading(false);
    setGenerated(true);
  };

  return (
    <Card className="p-5 mb-6 border-primary/20 bg-primary/5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">AI Materials Briefing</span>
        </div>
        <div className="flex items-center gap-1.5">
          {generated && (
            <Button variant="ghost" size="sm" onClick={generateSummary} disabled={loading} className="h-7 text-xs gap-1.5">
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
          )}
          {generated && (
            <Button variant="ghost" size="sm" onClick={() => setCollapsed(c => !c)} className="h-7 text-xs">
              {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </Button>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <div className="w-3.5 h-3.5 border-2 border-muted border-t-primary rounded-full animate-spin" />
          Generating materials briefing...
        </div>
      )}

      {generated && !collapsed && !loading && (
        <p className="text-sm text-foreground leading-relaxed whitespace-pre-line">{summary}</p>
      )}

      {!generated && !loading && (
        <button onClick={generateSummary} className="text-sm text-muted-foreground italic underline hover:text-foreground">Click to generate materials briefing</button>
      )}
    </Card>
  );
}