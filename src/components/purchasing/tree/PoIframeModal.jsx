import React from 'react';
import { X, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function PoIframeModal({ url, title, onClose }) {
  if (!url) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-background rounded-lg shadow-xl w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b bg-card">
          <span className="text-sm font-semibold truncate">{title || 'Purchase Order'}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5" asChild>
              <a href={url} target="_blank" rel="noreferrer"><ExternalLink className="w-3.5 h-3.5" /> Pop out</a>
            </Button>
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onClose}><X className="w-4 h-4" /></Button>
          </div>
        </div>
        <iframe src={url} title="Purchase Order" className="flex-1 w-full border-0" />
      </div>
    </div>
  );
}