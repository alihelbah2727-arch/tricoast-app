import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { Sparkles, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';

export default function LeadsSummaryCard({ actionItems, leads, role, currentUserEmail }) {
  const [summary, setSummary]   = useState('');
  const [loading, setLoading]   = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [lastGenerated, setLastGenerated] = useState(null);
  
  // Filter data for sales reps (role='user') - show only their assigned leads
  const filteredActionItems = role === 'user' && currentUserEmail
    ? actionItems.filter(item => item.lead?.assigned_to_email === currentUserEmail)
    : actionItems;
  
  const filteredLeads = role === 'user' && currentUserEmail
    ? leads.filter(lead => lead.assigned_to_email === currentUserEmail)
    : leads;
  
  const cacheKey = `leads_summary_${role}_${currentUserEmail || 'all'}`;

  const generate = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const isSalesRep = role === 'user';
      const topActions = filteredActionItems.slice(0, 12).map(i => ({
        customer: i.customer,
        title: i.title,
        detail: i.detail,
        urgency: i.urgency,
      }));
      const recentLeads = filteredLeads.slice(0, 15).map(l => ({
        name: l.customer_name,
        status: l.status,
        type: l.renovation_type,
        assigned: l.assigned_to_name,
      }));

      const prompt = `You are a sales operations assistant for a renovation company. 
Summarize the current leads pipeline activity in 2-3 concise sentences for a ${isSalesRep ? 'sales representative' : role} user.
${isSalesRep ? 'Focus on the rep\'s assigned leads and their action items. ' : ''}Focus on: urgent follow-ups, lead status patterns, and what needs immediate attention.
Be direct and helpful. No bullet points, just prose.

Action items (${topActions.length}):
${topActions.map(i => `- ${i.customer}: ${i.title} (${i.urgency}) - ${i.detail}`).join('\n')}

Recent leads (${recentLeads.length}):
${recentLeads.map(l => `- ${l.name}: ${l.status} (${l.renovation_type}) - ${l.assigned || 'Unassigned'}`).join('\n')}`;

      const result = await base44.integrations.Core.InvokeLLM({ prompt });
      setSummary(result);
      const ts = Date.now();
      setLastGenerated(new Date(ts));
      // cache removed — manual generation only
    } catch {
      setSummary('Unable to generate summary. Please try again.');
    }
    setLoading(false);
  };

  if (filteredActionItems.length === 0 && filteredLeads.length === 0) return null;

  return (
    <Card className="overflow-hidden border-l-4 border-l-primary/60 bg-gradient-to-r from-primary/5 to-transparent">
      <div className="px-5 py-3 flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-primary shrink-0" />
        <h3 className="text-sm font-semibold text-primary flex-1">Leads Summary</h3>
        {lastGenerated && (
          <span className="text-xs text-muted-foreground hidden sm:block">
            {lastGenerated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        )}
        <Button
          size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-primary"
          onClick={generate} disabled={loading} title="Refresh summary"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </Button>
        <Button
          size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground"
          onClick={() => setExpanded(e => !e)}
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </Button>
      </div>
      {expanded && (
        <div className="px-5 pb-4">
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              Analyzing leads...
            </div>
          ) : summary ? (
            <p className="text-sm leading-relaxed text-foreground/80">{summary}</p>
          ) : (
            <button onClick={generate} className="text-sm text-primary/70 italic underline hover:text-primary">Click to generate leads summary</button>
          )}
        </div>
      )}
    </Card>
  );
}