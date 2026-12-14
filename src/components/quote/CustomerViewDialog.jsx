import React, { Suspense, lazy } from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

// The same sheet the Preview screen shows. Loaded only when the pop-up is opened.
const QuotePreview = lazy(() => import('@/pages/QuotePreview'));

/**
 * New UI: "Customer view" on the quote editor.
 *
 * Shows the quotation sheet exactly as the Preview screen draws it (logos, customer and
 * consultant, scope of work, material allowances, totals), without the Preview screen's
 * row of buttons, so it can be shown to a customer. It is the saved quote: the editor
 * saves any changes before opening it.
 */
export default function CustomerViewDialog({ open, onClose, quoteId }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        className="max-h-[94vh] w-[96vw] max-w-5xl overflow-y-auto border-0 bg-transparent p-0 shadow-none [&>button]:right-6 [&>button]:top-4 [&>button]:z-10 [&>button]:rounded-full [&>button]:bg-slate-100 [&>button]:p-1.5 [&>button]:text-slate-700 [&>button]:opacity-100"
        data-testid="customer-view"
      >
        <DialogTitle className="sr-only">Quote as the customer sees it</DialogTitle>
        <DialogDescription className="sr-only">The quotation sheet from the Preview screen, without its buttons.</DialogDescription>
        {quoteId ? (
          <Suspense fallback={<div className="flex justify-center rounded-xl bg-white py-24"><Loader2 className="h-7 w-7 animate-spin text-slate-400" /></div>}>
            <QuotePreview id={quoteId} embedded customerView onExit={() => {}} />
          </Suspense>
        ) : (
          <div className="rounded-xl bg-white p-10 text-center text-slate-700">
            <p className="text-base font-semibold">Save the quote first</p>
            <p className="mt-1 text-sm text-slate-500">The customer's view is drawn from the saved quote. Fill in what is needed and press Save Quote.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
