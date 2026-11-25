import React from 'react';
import { Button } from '@/components/ui/button';
import { Sparkles, AlertTriangle, Loader2 } from 'lucide-react';

/**
 * A standing instruction the RM Agent drafted from the chat, shown with the
 * existing rules it conflicts with and the choices for resolving it.
 */
export default function InstructionProposalCard({ proposal, busy, onResolve }) {
  const conflicts = Array.isArray(proposal.conflicts) ? proposal.conflicts : [];

  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-3 text-xs space-y-2">
      <div className="flex items-center gap-1.5 font-semibold text-amber-900">
        <Sparkles className="w-3.5 h-3.5" /> Proposed instruction
        {proposal.topic && (
          <span className="rounded-full bg-amber-200 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">{proposal.topic}</span>
        )}
      </div>

      <p className="text-foreground leading-relaxed">{proposal.instruction}</p>

      {conflicts.length > 0 ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-2 space-y-1">
          <p className="font-semibold text-red-800 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            Conflicts with {conflicts.length} active rule{conflicts.length === 1 ? '' : 's'}
          </p>
          {conflicts.map(c => (
            <p key={c.instruction_id} className="text-red-900/90 leading-relaxed">
              <span className="font-medium">{c.instruction}</span>
              {c.reason ? `: ${c.reason}` : ''}
            </p>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-emerald-700">No conflicting rules found.</p>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {conflicts.length > 0 && (
          <Button size="sm" className="h-7 text-[11px]" onClick={() => onResolve('replace')} disabled={busy}>
            {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : null} Replace the conflicting rule
          </Button>
        )}
        <Button
          size="sm"
          variant={conflicts.length > 0 ? 'outline' : 'default'}
          className="h-7 text-[11px]"
          onClick={() => onResolve('keep_both')}
          disabled={busy}
        >
          {conflicts.length > 0 ? 'Keep both' : 'Add instruction'}
        </Button>
        <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => onResolve('discard')} disabled={busy}>
          Discard
        </Button>
      </div>
    </div>
  );
}