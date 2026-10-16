import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function POReviewDialog({ po, onClose }) {
  const navigate = useNavigate();
  if (!po) return null;

  const src = `${window.location.origin}/material-order-edit/${po.id}?embedded=1`;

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
        <iframe
          src={src}
          title={`PO ${po.order_number}`}
          className="flex-1 w-full border-0"
        />
      </DialogContent>
    </Dialog>
  );
}