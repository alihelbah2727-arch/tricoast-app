import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, FileSignature, Copy } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { getSignLink } from '@/lib/signLink';
import { toast } from 'sonner';

/**
 * One row of the Finance Hub contract list. Carries its payment-milestone
 * state and its own quick actions so finance never has to open the quote
 * just to check status or grab the customer's signing link.
 */
export default function ContractRow({ quote, report, archived }) {
  const navigate = useNavigate();
  const signed = !!(quote.customer_signature || quote.signed_contract_url);

  const copySigningLink = async () => {
    // The signing link carries the server-issued token the contract page and the
    // signature both require.
    let url = '';
    try {
      url = await getSignLink(quote.id);
    } catch {
      toast.error('Could not create the signing link', { description: 'Please try again.' });
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Customer signing link copied', { description: url });
    } catch {
      toast.error('Could not copy — link is', { description: url });
    }
  };

  return (
    <div className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-muted/40 transition-colors">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-xs font-medium truncate">{quote.customer_name}</p>
          {quote.parent_quote_id && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold shrink-0">Add-On</span>}
          {archived && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold shrink-0">Archived</span>}
        </div>
        <p className="text-xs text-muted-foreground truncate">
          {quote.quote_number} · {quote.renovation_type}{quote.sales_rep_name ? ` · ${quote.sales_rep_name}` : ''}
        </p>
      </div>

      {/* Payment milestones — visible without opening the quote */}
      <div className="flex gap-1 shrink-0" title="Payment milestones (P1 / P2 / P3)">
        {[report?.payment_1_verified, report?.payment_2_verified, report?.payment_3_verified].map((verified, i) => (
          <span
            key={i}
            title={`P${i + 1} ${verified ? 'verified' : 'pending'}`}
            className={`w-2 h-2 rounded-full ${verified ? 'bg-emerald-500' : 'bg-muted'}`}
          />
        ))}
      </div>

      <span className="text-xs font-semibold text-right w-20 shrink-0">{formatCurrency(quote.total || 0)}</span>
      <span className={`text-xs font-medium shrink-0 w-20 text-right ${signed ? 'text-emerald-600' : 'text-amber-600'}`}>
        {signed ? '✓ Signed' : '○ Unsigned'}
      </span>

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          title="Open the contract view"
          onClick={() => navigate(`/quote-preview/${quote.id}?contract=true`)}
          className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <FileSignature className="w-3.5 h-3.5" />
        </button>
        {!signed && (
          <button
            title="Copy the customer's signing link"
            onClick={copySigningLink}
            className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          title="Open the full quote"
          onClick={() => navigate(`/quote/${quote.id}`)}
          className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}