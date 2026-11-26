import React, { Suspense } from 'react';
import { lazyRetry as lazy } from '@/lib/lazyRetry';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ExternalLink, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

// The PO editor is rendered inline rather than in an iframe: the app serves
// X-Frame-Options: DENY, so an embedded app page is refused by the browser.
const MaterialOrderEdit = lazy(() => import('@/pages/MaterialOrderEdit'));

export default function POReviewDialog({ po, onClose }) {
  const navigate = useNavigate();
  if (!po) return null;

  return (
    <Dialog open={!!po} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl w-full h-[85vh] p-0 flex flex-col gap-0 overflow-hidden">
        <DialogHeader className="px-5 py-3 border-b flex-row items-center justify-between space-y-0">
          <DialogTitle className="text-sm font-semibold">
            PO Review — {po.order_number}
          </DialogTitle>
          <Button
            size="sm"
            variant="ghost"
            className="gap-1.5 text-xs"
            onClick={() => {
              onClose();
              navigate(`/material-order-edit/${po.id}`);
            }}
          >
            <ExternalLink className="w-3.5 h-3.5" /> Open full page
          </Button>
        </DialogHeader>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          <Suspense
            fallback={(
              <div className="flex items-center justify-center py-24">
                <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
              </div>
            )}
          >
            <MaterialOrderEdit id={po.id} onExit={onClose} />
          </Suspense>
        </div>
      </DialogContent>
    </Dialog>
  );
}