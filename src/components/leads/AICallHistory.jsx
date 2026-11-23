import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { PhoneCall, Loader2, Lock } from 'lucide-react';
import AICallCard from '@/components/leads/AICallCard';

/**
 * AI Calls tab — the full AI qualification call record for a lead (and its
 * child leads): outcome, score, answers, summary, recording and transcript.
 * Loaded through the getAICallDetails function so the consultant who owns the
 * lead gets the complete detail while access stays limited to that lead's team.
 */
export default function AICallHistory({ lead, allLeads = [], open }) {
  const childIds = (allLeads || [])
    .filter((l) => l.parent_lead_id === lead?.id)
    .map((l) => l.id);

  const { data, isLoading } = useQuery({
    queryKey: ['leadAICallDetails', lead?.id, childIds.join(',')],
    queryFn: async () => {
      const res = await base44.functions.invoke('getAICallDetails', {
        lead_id: lead.id,
        child_lead_ids: childIds,
      });
      return res?.data || res;
    },
    enabled: !!lead?.id && open,
  });

  const { data: questions = [] } = useQuery({
    queryKey: ['aiQualificationQuestions'],
    queryFn: () => base44.entities.AIQualificationQuestion.list('sort_order', 500),
    enabled: !!lead?.id && open,
  });

  const questionLabels = (questions || []).reduce((acc, q) => {
    if (q?.question_key) acc[q.question_key] = q.question_text || q.question_key;
    return acc;
  }, {});

  if (isLoading) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (data?.error) {
    return (
      <div className="py-10 text-center text-muted-foreground">
        <Lock className="mx-auto mb-2 h-8 w-8 opacity-30" />
        <p className="text-sm">AI call details are only available to this lead’s assigned consultant.</p>
      </div>
    );
  }

  const calls = data?.logs || [];

  if (!calls.length) {
    return (
      <div className="py-10 text-center text-muted-foreground">
        <PhoneCall className="mx-auto mb-2 h-8 w-8 opacity-30" />
        <p className="text-sm">No AI call attempts for this lead yet.</p>
        <p className="mt-1 text-xs">Calls made by the AI assistant will be logged here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {calls.length} AI call attempt{calls.length === 1 ? '' : 's'}
        {data?.lead?.ai_do_not_call ? ' · customer opted out of AI calls' : ''}
      </p>
      {calls.map((c) => (
        <AICallCard key={c.id} call={c} questionLabels={questionLabels} />
      ))}
    </div>
  );
}