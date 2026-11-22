import React from 'react';
import { Button } from '@/components/ui/button';
import { AlertTriangle, X } from 'lucide-react';

/**
 * Shown above the quote's service lines when lines on the quote belong to a
 * different renovation type than the quote itself. The user either removes them
 * or keeps them deliberately; until then the save is held.
 */
export default function RenovationMismatchBanner({ lines = [], groups, renovationType, acknowledged, onRemove, onAcknowledge }) {
  if (lines.length === 0 || acknowledged) return null;
  const namesOf = (list) => {
    const names = (list || []).map((line) => line.line_item_name).filter(Boolean);
    return names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3} more` : '');
  };
  // One block per renovation type, since each section is checked against its own.
  const blocks = groups?.length ? groups : [{ renovationType, lines }];

  return (
    <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <div className="min-w-0 flex-1">
          {blocks.map((block) => (
            <div key={block.renovationType || 'unknown'} className="mb-1 last:mb-0">
              <p className="font-semibold">
                {block.lines.length} line{block.lines.length === 1 ? '' : 's'} no longer match {block.renovationType || 'this renovation type'}
              </p>
              <p className="mt-0.5 break-words text-amber-800">{namesOf(block.lines)}</p>
            </div>
          ))}
          <p className="mt-1 text-amber-700">Remove them, or keep them if the scope really is part of this job.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={onRemove}>
              <X className="mr-1 h-3 w-3" /> Remove these lines
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={onAcknowledge}>
              Keep them
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}