import React, { Suspense } from 'react';
import { lazyRetry as lazy } from '@/lib/lazyRetry';
import { X, ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';

// The PO editor is rendered inline rather than in an iframe: the app serves
// X-Frame-Options: DENY, so an embedded app page is refused by the browser.
const MaterialOrderEdit = lazy(() => import('@/pages/MaterialOrderEdit'));

export default function PoIframeModal({ orderId, title, onClose }) {
  const navigate = useNavigate();
  if (!orderId) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-background rounded-lg shadow-xl w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b bg-card">
          <span className="text-sm font-semibold truncate">{title || 'Purchase Order'}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1.5"
              onClick={() => {
                onClose();
                navigate(`/material-order-edit/${orderId}`);
              }}
            >
              <ExternalLink className="w-3.5 h-3.5" /> Pop out
            </Button>
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={onClose}><X className="w-4 h-4" /></Button>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          <Suspense
            fallback={(
              <div className="flex items-center justify-center py-24">
                <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
              </div>
            )}
          >
            <MaterialOrderEdit id={orderId} onExit={onClose} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}