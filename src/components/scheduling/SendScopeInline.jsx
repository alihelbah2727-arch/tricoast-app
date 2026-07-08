import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Send, Loader2, ChevronDown } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { toast } from 'sonner';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
const KNOWN_TRADES = ['Plumbing', 'Electrical', 'HVAC', 'Labour'];

const SEND_OPTIONS = [
  { label: 'Totals & Mgmt Fee', priceMode: 'full', showLineAmounts: false, showTotals: true, hideMgmtFee: false },
  { label: 'Totals Only',       priceMode: 'full', showLineAmounts: false, showTotals: true, hideMgmtFee: true },
  { label: 'Mgmt Fee Only',     priceMode: 'mgmt_only', showLineAmounts: false, showTotals: true, hideMgmtFee: false },
];

function getTradeItems(services, scopeLineItems, trade) {
  const fromServices = (services || []).filter(s => {
    if (s.is_optional) return false;
    if (!s.line_item_name?.trim()) return false;
    if (s.assigned_scopes?.length > 0) return s.assigned_scopes.includes(trade);
    if (s.scope_labour_prices?.[trade] > 0) return true;
    const cat = s.service_type || s.category || '';
    if (cat === trade) return true;
    if (trade === 'Labour') {
      const hasAnyPrice = KNOWN_TRADES.some(t => (s.scope_labour_prices?.[t] || 0) > 0);
      const isOtherTrade = ['Plumbing', 'Electrical', 'HVAC'].includes(cat);
      return !hasAnyPrice && !isOtherTrade;
    }
    return false;
  });
  const fromScope = (scopeLineItems || []).filter(s => s.trade === trade).map(s => ({ ...s, _scopeOnly: true }));
  return [...fromServices, ...fromScope];
}

export default function SendScopeInline({ quote }) {
  const [selectedTrade, setSelectedTrade] = useState('Labour');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);

  const { data: services = [] } = useQuery({
    queryKey: ['service-line-items', quote.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote.id,
  });

  const { data: scopeLineItems = [] } = useQuery({
    queryKey: ['scope-line-items', quote.id],
    queryFn: () => base44.entities.ScopeLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote.id,
  });

  const { data: contractors = [] } = useQuery({
    queryKey: ['subcontractors-scope'],
    queryFn: () => base44.entities.Subcontractor.filter({ is_active: true }, null, 200),
    staleTime: 60000,
  });

  // Detect contractor assigned to the selected trade
  const tradeItems = getTradeItems(services, scopeLineItems, selectedTrade);
  const assignedContractor = (() => {
    const withContractor = tradeItems.find(s => s.assigned_contractor_name);
    if (!withContractor) return null;
    return contractors.find(c => c.name === withContractor.assigned_contractor_name) || { name: withContractor.assigned_contractor_name };
  })();

  const handleSend = async (option) => {
    const toEmail = email.trim() || assignedContractor?.email;
    if (!toEmail || !toEmail.includes('@')) {
      toast.error('Enter a valid email address or assign a contractor with an email');
      return;
    }

    const items = getTradeItems(services, scopeLineItems, selectedTrade);
    const htmlContent = buildTradeScopeHtml(quote, items, selectedTrade, {
      showPrices: option.priceMode === 'full',
      showMgmtFeeOnly: option.priceMode === 'mgmt_only',
      showLineAmounts: option.showLineAmounts,
      showTotals: option.showTotals,
      hideMgmtFeeFromItems: option.hideMgmtFee,
      mgmtFeeEnabled: quote.management_fee_enabled,
      contractor: assignedContractor,
      contractorAssignedAt: null,
    });

    setSending(true);
    try {
      const res = await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade: selectedTrade,
        toEmail,
        attachQuotePdf: false,
        photoAttachments: [],
        htmlContent,
        subject: `${quote.quote_number} - ${selectedTrade} Scope (${option.label})`,
      });
      if (res.data?.success) {
        toast.success(`${selectedTrade} scope sent to ${toEmail}`);
        setEmail('');
      } else {
        toast.error(res.data?.error || 'Failed to send scope');
      }
    } catch {
      toast.error('Failed to send scope');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border rounded-lg bg-white p-3 space-y-2.5">
      <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
        <Send className="w-3.5 h-3.5" /> Send Scope
      </p>

      {/* Trade selector */}
      <div className="flex gap-1 flex-wrap">
        {TRADES.map(t => (
          <button
            key={t}
            onClick={() => setSelectedTrade(t)}
            className={`text-xs px-2.5 py-1 rounded-md border font-medium transition-colors ${
              selectedTrade === t
                ? 'bg-secondary text-secondary-foreground border-secondary'
                : 'bg-muted/30 text-muted-foreground border-border hover:bg-muted/60'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Contractor hint */}
      {assignedContractor && (
        <p className="text-xs text-muted-foreground">
          Contractor: <span className="font-medium text-foreground">{assignedContractor.name}</span>
          {assignedContractor.email && <span className="ml-1">({assignedContractor.email})</span>}
        </p>
      )}

      {/* Email override */}
      <Input
        type="email"
        placeholder={assignedContractor?.email ? `Default: ${assignedContractor.email}` : 'Recipient email'}
        value={email}
        onChange={e => setEmail(e.target.value)}
        className="h-8 text-xs"
      />

      {/* Send dropdown */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" className="w-full gap-1.5 h-8 text-xs" disabled={sending}>
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {sending ? 'Sending...' : `Send ${selectedTrade} Scope`}
            {!sending && <ChevronDown className="w-3 h-3 ml-auto" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {SEND_OPTIONS.map(opt => (
            <DropdownMenuItem key={opt.label} onClick={() => handleSend(opt)}>
              {opt.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}