import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { AlertTriangle, ExternalLink, FileWarning } from 'lucide-react';
import { Card } from '@/components/ui/card';

export default function DocumentationFlaggedSection() {
  const navigate = useNavigate();

  const { data: flaggedQuotes = [], isLoading } = useQuery({
    queryKey: ['dashboard-documentation-flagged'],
    queryFn: async () => {
      const all = await base44.entities.Quote.filter({ documentation_status: 'flagged', is_active: true }, '-updated_date', 200);
      // Exclude material/product cost alerts — those belong in the Material Flags tab, not Doc Flags.
      return all.filter(q => !(q.documentation_notes || '').startsWith('Auto-flagged: Material/product cost'));
    },
    staleTime: 120000,
  });

  if (isLoading) {
    return (
      <section>
        <div className="flex items-center gap-2 mb-4">
          <span className="h-4 w-1 rounded-full bg-gradient-to-b from-rose-400 to-amber-400" />
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Documentation Flagged</h2>
        </div>
        <Card className="p-6 animate-pulse">
          <div className="h-16 bg-muted/40 rounded-lg" />
        </Card>
      </section>
    );
  }

  if (flaggedQuotes.length === 0) return null;

  return (
    <section>
      <div className="flex items-center gap-2 mb-4">
        <span className="h-4 w-1 rounded-full bg-gradient-to-b from-rose-400 to-amber-400" />
        <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Documentation Flagged</h2>
        <span className="ml-1 inline-flex items-center justify-center min-w-[20px] h-5 px-2 rounded-full bg-rose-100 text-rose-700 text-xs font-bold">
          {flaggedQuotes.length}
        </span>
      </div>

      <Card className="border-rose-200 bg-rose-50/40">
        <div className="px-4 py-3 border-b border-rose-100 flex items-center gap-2">
          <FileWarning className="w-4 h-4 text-rose-600" />
          <p className="text-sm font-semibold text-rose-900">
            {flaggedQuotes.length} {flaggedQuotes.length === 1 ? 'quote needs' : 'quotes need'} documentation review
          </p>
        </div>
        <div className="divide-y divide-rose-100 max-h-80 overflow-y-auto">
          {flaggedQuotes.map((q) => (
            <div
              key={q.id}
              className="flex items-start gap-3 px-4 py-3 hover:bg-white/60 cursor-pointer transition-colors"
              onClick={() => navigate(`/quote/${q.id}`)}
            >
              <div className="p-2 rounded-lg bg-rose-100 shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-semibold text-slate-800 truncate">{q.customer_name}</p>
                  <span className="text-xs text-slate-500 font-mono">{q.quote_number}</span>
                  {q.renovation_type && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium shrink-0">
                      {q.renovation_type}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex items-start gap-1.5">
                  <span className="text-[11px] font-semibold text-rose-700 uppercase tracking-wide shrink-0 mt-0.5">
                    Reason:
                  </span>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {q.documentation_notes?.trim() || 'Missing a drawing or photo attachment. Commission will not be paid until resolved.'}
                  </p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-300 shrink-0 mt-1" />
            </div>
          ))}
        </div>
      </Card>
    </section>
  );
}