import React from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowRight, X } from 'lucide-react';

/**
 * The inline detail drawer used by the Reporting overview. It sits directly
 * under the overview card that was clicked and shows that card's own existing
 * report content, so the detail can be inspected without leaving the overview.
 */
export default function ReportDetailsPanel({ title, onClose, onOpenFull, openLabel = 'Open full report', children }) {
  return (
    <Card className="p-5 ring-1 ring-primary/20 bg-muted/20">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="text-sm font-semibold">{title} — details</h3>
        <div className="flex items-center gap-1 shrink-0">
          {onOpenFull && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onOpenFull}
              className="gap-1 px-2 text-primary hover:text-primary"
            >
              {openLabel} <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose} className="gap-1 px-2">
            <X className="w-4 h-4" /> Close
          </Button>
        </div>
      </div>
      <div className="space-y-6">{children}</div>
    </Card>
  );
}