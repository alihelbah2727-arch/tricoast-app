import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Sparkles, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';

export default function FinanceSmartSummary() {
  const [summary, setSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const autoStartedRef = useRef(false);

  const { data: soldQuotes = [], isSuccess: soldOk } = useQuery({
    queryKey: ['smart-summary-sold'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 500),
  });

  const { data: paidQuotes = [], isSuccess: paidOk } = useQuery({
    queryKey: ['smart-summary-paid'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 200),
  });

  const { data: restrictedInstallers = [], isSuccess: restrictedOk } = useQuery({
    queryKey: ['smart-summary-restricted'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
  });

  const { data: expiredCreds = [], isSuccess: expiredOk } = useQuery({
    queryKey: ['smart-summary-expired-creds'],
    queryFn: () => base44.entities.VendorCredential.filter({ status: 'Expired' }),
  });

  const generateSummary = async () => {
    setLoading(true);
    setSummary('');
    setGenerated(false);
    setCollapsed(false);

    const activeQuotes = soldQuotes.filter(q => q.is_active !== false);
    const unsignedSold = activeQuotes.filter(q => !q.signed_contract_url && !q.customer_signature);
    const overdueQuotes = activeQuotes.filter(q => {
      if (!q.quote_date) return false;
      const daysSince = (Date.now() - new Date(q.quote_date).getTime()) / 86400000;
      return daysSince > 60;
    });
    const totalPipeline = activeQuotes.reduce((sum, q) => sum + (q.subtotal || q.total || 0), 0);
    const totalPaid = paidQuotes.reduce((sum, q) => sum + (q.subtotal || q.total || 0), 0);
    const nonCompliant = restrictedInstallers.length + expiredCreds.length;

    // Build region breakdown
    const byRegion = {};
    activeQuotes.forEach(q => {
      const r = q.region || 'Unknown';
      byRegion[r] = (byRegion[r] || 0) + (q.subtotal || q.total || 0);
    });
    const regionLines = Object.entries(byRegion)
      .sort((a, b) => b[1] - a[1])
      .map(([r, v]) => `${r}: $${v.toLocaleString('en-CA', { maximumFractionDigits: 0 })}`)
      .join(', ');

    const prompt = `You are a finance operations analyst for a home renovation company. Today is ${new Date().toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.

Here is the current financial snapshot:
- Active sold pipeline (unpaid jobs): $${totalPipeline.toLocaleString('en-CA', { maximumFractionDigits: 0 })} across ${activeQuotes.length} quotes
- Paid in full jobs: ${paidQuotes.length} quotes totalling $${totalPaid.toLocaleString('en-CA', { maximumFractionDigits: 0 })}
- Unsigned sold contracts: ${unsignedSold.length} jobs (these are sold but customer has not signed yet)
- Overdue jobs (sold >60 days ago, still unpaid): ${overdueQuotes.length}
- Non-compliant contractors (restricted or expired credentials): ${nonCompliant}
- Pipeline by region: ${regionLines || 'No data'}

Write a concise executive-style financial briefing (3–5 sentences). Highlight the most important risks or priorities for the finance team to act on today. Be direct, specific, and use the actual numbers. Use plain language — no markdown headers, no bullet points. End with one clear recommended priority action.`;

    const result = await base44.integrations.Core.InvokeLLM({ prompt });
    setSummary(result);
    setGenerated(true);
    setLoading(false);
  };

  // Auto-generate the briefing once all underlying data has loaded.
  useEffect(() => {
    if (autoStartedRef.current) return;
    if (soldOk && paidOk && restrictedOk && expiredOk) {
      autoStartedRef.current = true;
      generateSummary();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soldOk, paidOk, restrictedOk, expiredOk]);

  return (
    <Card className="mb-6 overflow-hidden border-primary/20">
      <div className="bg-gradient-to-r from-secondary to-secondary/90 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-white">AI Finance Briefing</span>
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
              <><Sparkles className="w-3 h-3 mr-1" /> Generate Briefing</>
            )}
          </Button>
        </div>
      </div>

      {!collapsed && (
        <div className="px-6 py-4 min-h-[60px] flex items-center">
          {!generated && !loading && (
            <p className="text-sm text-muted-foreground italic">
              Click "Generate Briefing" to generate an AI financial summary.
            </p>
          )}
          {loading && (
            <div className="flex items-center gap-3 w-full">
              <div className="flex gap-1">
                <span className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
              <span className="text-sm text-muted-foreground">Analyzing financial data...</span>
            </div>
          )}
          {generated && !loading && summary && (
            <p className="text-sm text-foreground leading-relaxed">{summary}</p>
          )}
        </div>
      )}
    </Card>
  );
}