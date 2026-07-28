import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Send, Loader2, ChevronDown, UserCheck, Eye, EyeOff } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import { toast } from 'sonner';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
const KNOWN_TRADES = ['Plumbing', 'Electrical', 'HVAC', 'Labour'];

const SEND_OPTIONS = [
  { label: 'Totals & Mgmt Fee', priceMode: 'full', showTotals: true, hideMgmtFee: false },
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
  const [savingContractor, setSavingContractor] = useState(false);
  const [selectedContractorName, setSelectedContractorName] = useState('');
  const [showLineAmounts, setShowLineAmounts] = useState(false);
  const queryClient = useQueryClient();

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

  const { data: materialLineItems = [] } = useQuery({
    queryKey: ['material-line-items', quote.id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: quote.id }),
    enabled: !!quote.id,
  });

  const mergedIds = quote.merged_from_quote_ids || [];
  const { data: sourceQuotes = [] } = useQuery({
    queryKey: ['source-quotes-gl', quote.id],
    queryFn: async () => {
      if (!mergedIds.length) return [];
      const results = await Promise.all(mergedIds.map(id => base44.entities.Quote.get(id)));
      return results.filter(Boolean);
    },
    staleTime: 60000,
  });

  const tradeItems = getTradeItems(services, scopeLineItems, selectedTrade);

  // Sync selected contractor from items when trade changes
  useEffect(() => {
    const withContractor = tradeItems.find(s => s.assigned_contractor_name);
    setSelectedContractorName(withContractor?.assigned_contractor_name || '');
  }, [selectedTrade, services, scopeLineItems]);

  const tradeContractors = contractors.filter(c => c.trade === selectedTrade || c.trade === 'Multiple');
  const assignedContractor = contractors.find(c => c.name === selectedContractorName) || 
    (selectedContractorName ? { name: selectedContractorName } : null);

  const handleAssignContractor = async (contractorName) => {
    setSelectedContractorName(contractorName);
    setSavingContractor(true);
    try {
      const updates = tradeItems.filter(s => s.id).map(s => {
        if (s._scopeOnly) {
          return base44.entities.ScopeLineItem.update(s.id, { assigned_contractor_name: contractorName || null });
        }
        return base44.entities.ServiceLineItem.update(s.id, {
          assigned_contractor_name: contractorName || null,
          assigned_contractor_trade: contractorName ? selectedTrade : null,
        });
      });
      await Promise.all(updates);
      queryClient.invalidateQueries({ queryKey: ['service-line-items', quote.id] });
      queryClient.invalidateQueries({ queryKey: ['scope-line-items', quote.id] });
      toast.success(contractorName ? `${contractorName} assigned to ${selectedTrade}` : `${selectedTrade} contractor removed`);
    } catch {
      toast.error('Failed to assign contractor');
    } finally {
      setSavingContractor(false);
    }
  };

  const handleSendGeneralLabour = async () => {
    const contractor = contractors.find(c => c.name === selectedContractorName) || null;
    const toEmail = email.trim() || contractor?.email;
    if (!toEmail || !toEmail.includes('@')) {
      toast.error('Enter a valid email address or assign a contractor with an email');
      return;
    }
    const htmlContent = buildGeneralLabourScopeHtml(quote, services, materialLineItems, sourceQuotes);
    setSending(true);
    try {
      const res = await base44.functions.invoke('sendScopePDF', {
        quoteId: quote.id,
        trade: 'Labour',
        toEmail,
        attachQuotePdf: false,
        photoAttachments: [],
        htmlContent,
        subject: `${quote.quote_number} - General Labour Scope`,
      });
      if (res.data?.success) {
        toast.success(`General Labour scope sent to ${toEmail}`);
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

  const handleSend = async (option) => {
    const contractor = contractors.find(c => c.name === selectedContractorName) || null;
    const toEmail = email.trim() || contractor?.email;
    if (!toEmail || !toEmail.includes('@')) {
      toast.error('Enter a valid email address or assign a contractor with an email');
      return;
    }

    const items = getTradeItems(services, scopeLineItems, selectedTrade);
    const htmlContent = buildTradeScopeHtml(quote, items, selectedTrade, {
      showPrices: option.priceMode === 'full',
      showMgmtFeeOnly: option.priceMode === 'mgmt_only',
      showLineAmounts: option.showLineAmounts !== undefined ? option.showLineAmounts : showLineAmounts,
      showTotals: option.showTotals,
      hideMgmtFeeFromItems: option.hideMgmtFee,
      mgmtFeeEnabled: quote.management_fee_enabled,
      contractor,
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

      {/* Contractor assignment */}
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground flex items-center gap-1">
          <UserCheck className="w-3 h-3" /> Contractor
          {savingContractor && <Loader2 className="w-3 h-3 animate-spin ml-1" />}
        </label>
        <select
          className="w-full text-xs border border-input rounded px-2 py-1.5 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
          value={selectedContractorName}
          onChange={e => handleAssignContractor(e.target.value)}
          disabled={savingContractor}
        >
          <option value="">— Select contractor —</option>
          {tradeContractors.map(c => (
            <option key={c.id} value={c.name}>{c.name}{c.email ? ` (${c.email})` : ''}</option>
          ))}
        </select>
      </div>

      {/* Email override */}
      <Input
        type="email"
        placeholder={assignedContractor?.email ? `Default: ${assignedContractor.email}` : 'Recipient email'}
        value={email}
        onChange={e => setEmail(e.target.value)}
        className="h-8 text-xs"
      />

      {/* Line amounts toggle (applies to Totals & Mgmt Fee) */}
      <button
        onClick={() => setShowLineAmounts(v => !v)}
        className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border w-full transition-colors ${
          showLineAmounts
            ? 'bg-blue-50 text-blue-700 border-blue-300'
            : 'bg-muted/30 text-muted-foreground border-border hover:bg-muted/60'
        }`}
      >
        {showLineAmounts ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        Line amounts: {showLineAmounts ? 'Shown' : 'Hidden'}
        <span className="ml-auto text-xs opacity-60">(Totals &amp; Mgmt Fee)</span>
      </button>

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
          <DropdownMenuItem
            onClick={handleSendGeneralLabour}
            className="font-semibold text-orange-700 bg-orange-50 focus:bg-orange-100"
          >
            General Labour (All Scopes)
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}