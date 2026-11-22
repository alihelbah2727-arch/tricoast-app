import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { CreditCard, ShieldCheck, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';

const BRAND_COLORS = {
  visa: 'bg-blue-50 text-blue-700 border-blue-200',
  mastercard: 'bg-red-50 text-red-700 border-red-200',
  amex: 'bg-green-50 text-green-700 border-green-200',
  discover: 'bg-orange-50 text-orange-700 border-orange-200',
};

export default function CardVaultViewer() {
  const [search, setSearch] = useState('');

  const { data: vaults = [], isLoading } = useQuery({
    queryKey: ['card-vault'],
    queryFn: () => base44.entities.CustomerCardVault.list('-submitted_at', 500),
  });

  const filtered = vaults.filter(v => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      v.customer_name?.toLowerCase().includes(s) ||
      v.quote_number?.toLowerCase().includes(s) ||
      v.card_last4?.includes(s) ||
      v.cardholder_name?.toLowerCase().includes(s)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <ShieldCheck className="w-5 h-5 text-blue-600" />
        <div>
          <h3 className="font-semibold text-sm">Saved Card References</h3>
          <p className="text-xs text-muted-foreground">Tokenized via Stripe — no raw card data is stored. Visible to Finance &amp; Admin only.</p>
        </div>
      </div>

      <div className="relative max-w-xs">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input placeholder="Search by customer, quote, last 4..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center">
          <CreditCard className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">{vaults.length === 0 ? 'No cards saved yet.' : 'No results match your search.'}</p>
        </Card>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Cardholder</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Card</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Expiry</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Saved</th>
                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Token Ref</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(v => {
                const brandColor = BRAND_COLORS[v.card_brand?.toLowerCase()] || 'bg-slate-50 text-slate-700 border-slate-200';
                return (
                  <tr key={v.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium">{v.customer_name || '—'}</td>
                    <td className="px-4 py-3 font-mono text-primary">{v.quote_number || '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{v.cardholder_name || '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold border ${brandColor}`}>
                        <CreditCard className="w-3 h-3" />
                        {v.card_brand ? v.card_brand.charAt(0).toUpperCase() + v.card_brand.slice(1) : '—'} •••• {v.card_last4}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {v.card_exp_month && v.card_exp_year ? `${String(v.card_exp_month).padStart(2, '0')}/${v.card_exp_year}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">
                      {v.submitted_at ? new Date(v.submitted_at).toLocaleDateString('en-CA') : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <code className="text-xs bg-muted px-1.5 py-0.5 rounded text-muted-foreground">{v.stripe_payment_method_id}</code>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}