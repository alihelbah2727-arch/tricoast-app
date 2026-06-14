import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Sparkles, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';

export default function AdminSmartSummary({ quotes = [] }) {
  const [summary, setSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [generated, setGenerated] = useState(false);

  const { data: escalations = [] } = useQuery({
    queryKey: ['escalations-admin-summary'],
    queryFn: () => base44.entities.Escalation.filter({ status: 'Open' }, '-created_date', 50),
  });

  const { data: pendingLines = [] } = useQuery({
    queryKey: ['pendingCustomLines-admin-summary'],
    queryFn: () => base44.entities.ServiceLineItem.filter({ is_custom: true, approval_status: 'Pending' }, '-created_date', 50),
  });

  const { data: restrictedInstallers = [] } = useQuery({
    queryKey: ['restrictedInstallers-admin-summary'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
  });

  const { data: credentials = [] } = useQuery({
    queryKey: ['expiredCredentials-admin-summary'],
    queryFn: () => base44.entities.VendorCredential.list('-created_date', 100),
  });

  const dataReady = quotes.length > 0;

  useEffect(() => {
    if (dataReady && !generated) {
      generateSummary();
      setGenerated(true);
    }
  }, [dataReady]);

  const generateSummary = async () => {
    setLoading(true);
    const activeQuotes = quotes.filter(q => q.is_active !== false);
    const soldQuotes = activeQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    const pendingQuotes = activeQuotes.filter(q => q.status === 'Pending' || q.status === 'Sent');
    const newQuotes = activeQuotes.filter(q => q.status === 'New');
    const pipelineTotal = activeQuotes.reduce((s, q) => s + (q.total || 0), 0);
    const criticalEscalations = escalations.filter(e => e.priority === 'Critical' || e.priority === 'High');
    const today = new Date();
    const expiredCreds = credentials.filter(c => c.expiry_date && new Date(c.expiry_date) < today);

    const prompt = `You are a concise operations assistant for a renovation company. Generate a brief, executive-style smart summary (3-5 sentences max) for the admin dashboard. Be direct, prioritize urgent items, and use plain language. No bullet points — write in flowing sentences.

Current data snapshot:
- Total active quotes: ${activeQuotes.length} (pipeline value: $${pipelineTotal.toLocaleString()})
- New quotes: ${newQuotes.length}, Pending/Sent: ${pendingQuotes.length}, Sold: ${soldQuotes.length}
- Open escalations: ${escalations.length} (${criticalEscalations.length} high/critical priority)
- Pending custom line item approvals: ${pendingLines.length}
- Restricted installers: ${restrictedInstallers.length}
- Expired vendor credentials: ${expiredCreds.length}

Today's date: ${today.toDateString()}

Write the briefing now:`;

    const result = await base44.integrations.Core.InvokeLLM({ prompt });
    setSummary(result);
    setLoading(false);
  };

  return (
    <Card className="p-4 mb-6 border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50">
      <div className="flex items-start gap-3">
        <Sparkles className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <button
            className="flex items-center gap-2 w-full text-left mb-2"
            onClick={() => setCollapsed(c => !c)}
          >
            <h3 className="font-semibold text-blue-900">Admin Smart Summary</h3>
            <div className="ml-auto flex items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="h-6 w-6 p-0 text-blue-600 hover:text-blue-800 hover:bg-blue-100"
                onClick={e => { e.stopPropagation(); generateSummary(); }}
                disabled={loading}
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              </Button>
              {collapsed
                ? <ChevronDown className="w-4 h-4 text-blue-600" />
                : <ChevronUp className="w-4 h-4 text-blue-600" />
              }
            </div>
          </button>

          {!collapsed && (
            <div className="text-sm text-blue-900 leading-relaxed">
              {loading ? (
                <div className="flex items-center gap-2 text-blue-600">
                  <div className="w-4 h-4 border-2 border-blue-300 border-t-blue-600 rounded-full animate-spin" />
                  Generating summary...
                </div>
              ) : summary ? (
                <p>{summary}</p>
              ) : (
                <p className="text-blue-600 italic">Loading data...</p>
              )}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}