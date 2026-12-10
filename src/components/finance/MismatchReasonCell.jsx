import React from 'react';
import { Sparkles, AlertCircle } from 'lucide-react';

/**
 * One mismatch's AI-written reason. A reason that the analysis could not
 * ground in the records is shown as a plain note rather than dressed up as
 * an explanation.
 */
export default function MismatchReasonCell({ reason, grounded = true, detail }) {
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        {grounded ? (
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        ) : (
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
        )}
        <p className="text-sm leading-relaxed text-foreground">{reason}</p>
      </div>
      {detail ? (
        <p className="pl-5 text-xs leading-relaxed text-muted-foreground">{detail}</p>
      ) : null}
    </div>
  );
}