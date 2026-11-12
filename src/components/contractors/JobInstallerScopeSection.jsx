import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useTradeInstallerPricing } from '@/lib/useTradeInstallerPricing';
import { normalizeContractorPricingOptions } from '@/lib/installerPricingModes';
import {
  ClipboardList, ChevronDown, ChevronUp, Save, Loader2, CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import InstallerTradeCard from '@/components/contractors/InstallerTradeCard';
import SendScopeToInstallerDialog from '@/components/contractors/SendScopeToInstallerDialog';
import InstallerScopePreviewDialog from '@/components/contractors/InstallerScopePreviewDialog';

const ALL_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_COLORS = {
  Labour:     { bg: 'bg-slate-50', border: 'border-slate-200', text: 'text-slate-700', dot: 'bg-slate-500', badge: 'bg-slate-100 text-slate-700 border-slate-300' },
  Plumbing:   { bg: 'bg-blue-50',  border: 'border-blue-200',  text: 'text-blue-700',  dot: 'bg-blue-500',  badge: 'bg-blue-100 text-blue-700 border-blue-300' },
  Electrical: { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-700 border-amber-300' },
  HVAC:       { bg: 'bg-emerald-50',border: 'border-emerald-200',text: 'text-emerald-700',dot: 'bg-emerald-500',badge: 'bg-emerald-100 text-emerald-700 border-emerald-300' },
};

/**
 * One section for everything installer-related on a trade: assignment, the
 * pricing options the document shows, previewing, sending by email, and a
 * no-sign-in share link.
 */
export default function JobInstallerScopeSection({ quote, assignedTrades, resolvedSubcontractor, items }) {
  const { toast: uiToast } = useToast();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [assignments, setAssignments] = useState(() => quote.job_installers || {});
  const [optionsByTrade, setOptionsByTrade] = useState({});
  const [busyTrade, setBusyTrade] = useState(null);
  const [newLink, setNewLink] = useState({}); // trade -> { path, installer_name }
  const [sendTrade, setSendTrade] = useState(null);
  const [previewTrade, setPreviewTrade] = useState(null);

  // Pricing options scheduling saved for each trade on this job.
  const { byTrade: savedPricing } = useTradeInstallerPricing(quote?.id, { enabled: open });

  const installers = useMemo(() => {
    const list = [];
    if (resolvedSubcontractor?.installer_name) {
      list.push({ name: resolvedSubcontractor.installer_name, phone: resolvedSubcontractor.installer_phone || '', email: resolvedSubcontractor.installer_email || '' });
    }
    (resolvedSubcontractor?.installers || []).forEach(i => {
      if (i.name && !list.find(x => x.name === i.name)) {
        list.push({ name: i.name, trade: i.trade, phone: i.phone || '', email: i.email || '' });
      }
    });
    return list;
  }, [resolvedSubcontractor]);

  // The job's line items, already loaded by the job detail screen.
  const serviceLines = useMemo(() => items || [], [items]);

  // What this trade works on, filtered the same way the scope list always has.
  const scopeItemsFor = (trade) => serviceLines.filter(s => {
    const cat = s.service_type || s.category || '';
    if (trade === 'Labour') return !['Plumbing', 'Electrical', 'HVAC'].includes(cat);
    return cat === trade;
  });

  const { data: links = [], refetch: refetchLinks } = useQuery({
    queryKey: ['installer-scope-links', quote?.id],
    queryFn: () => base44.entities.InstallerScopeLink.filter({ quote_id: quote.id }, '-created_date', 100),
    enabled: open && !!quote?.id,
    staleTime: 15000,
  });

  const savedOptions = (trade) => {
    const record = savedPricing[trade];
    return record ? normalizeContractorPricingOptions(record.pricing_options || record.pricing_mode) : null;
  };
  const effectiveOptions = (trade) => optionsByTrade[trade] ?? savedOptions(trade) ?? normalizeContractorPricingOptions();

  const toggleOption = (trade, key) => {
    const current = effectiveOptions(trade);
    const next = current.includes(key) ? current.filter(k => k !== key) : [...current, key];
    setOptionsByTrade(prev => ({ ...prev, [trade]: next }));
  };

  const handleSave = async () => {
    setSaving(true);
    await base44.entities.Quote.update(quote.id, { job_installers: assignments });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
    toast.success('Installer assignments saved');
  };

  const createLink = async (trade) => {
    const installerName = assignments[trade];
    const pricingOptions = effectiveOptions(trade);
    setBusyTrade(trade);
    try {
      const res = await base44.functions.invoke('createInstallerScopeLink', {
        quoteId: quote.id,
        trade,
        installerName,
        pricingOptions,
      });
      if (res.data?.success) {
        setNewLink(prev => ({ ...prev, [trade]: { path: res.data.path, installer_name: installerName } }));
        refetchLinks();
        toast.success(`${trade} scope link ready`);
      } else {
        uiToast({ title: res.data?.error || 'Could not create the link', variant: 'destructive' });
      }
    } catch (e) {
      uiToast({ title: e?.response?.data?.error || 'Could not create the link', variant: 'destructive' });
    } finally {
      setBusyTrade(null);
    }
  };

  const copyLink = async (path) => {
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      window.prompt('Copy this link', url);
    }
  };

  const tradesToShow = ALL_TRADES.filter(t => (assignedTrades || []).includes(t));
  if (tradesToShow.length === 0) return null;

  const assignedCount = tradesToShow.filter(t => assignments[t]).length;
  const hasChanges = JSON.stringify(assignments) !== JSON.stringify(quote.job_installers || {});

  return (
    <div className="border-t">
      <button
        className="w-full px-5 py-3 flex items-center justify-between hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-orange-500" />
          <span className="text-sm font-semibold text-orange-800">Scope of Work &amp; Installers</span>
          {assignedCount > 0 && (
            <span className="text-xs bg-orange-100 text-orange-700 border border-orange-200 rounded-full px-2 py-0.5 font-semibold">
              {assignedCount}/{tradesToShow.length} assigned
            </span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-5 space-y-3">
          <p className="text-xs text-muted-foreground">
            Each trade shows its scope items. Pick the installer, check what the document shows, then email it or share a link they can open without signing in.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {tradesToShow.map(trade => (
              <InstallerTradeCard
                key={trade}
                trade={trade}
                colors={TRADE_COLORS[trade] || TRADE_COLORS.Labour}
                scopeItems={scopeItemsFor(trade)}
                installers={installers.filter(i => !i.trade || i.trade === trade || trade === 'Labour')}
                assignedName={assignments[trade] || ''}
                onAssign={name => setAssignments(prev => ({ ...prev, [trade]: name }))}
                options={effectiveOptions(trade)}
                schedulingOptions={savedOptions(trade)}
                onToggleOption={key => toggleOption(trade, key)}
                onPreview={() => setPreviewTrade(trade)}
                onSend={() => setSendTrade(trade)}
                onCreateLink={() => createLink(trade)}
                busyLink={busyTrade === trade}
                newLink={newLink[trade]}
                links={(links || []).filter(l => l.trade === trade && !l.revoked)}
                onCopy={copyLink}
              />
            ))}
          </div>

          {hasChanges && (
            <Button size="sm" onClick={handleSave} disabled={saving} className="gap-1.5">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : saved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : saved ? 'Saved!' : 'Save Assignments'}
            </Button>
          )}

          {!hasChanges && assignedCount > 0 && (
            <p className="text-xs text-muted-foreground">Assignments saved ✓</p>
          )}
        </div>
      )}

      {previewTrade && (
        <InstallerScopePreviewDialog
          open
          onClose={() => setPreviewTrade(null)}
          quote={quote}
          trade={previewTrade}
          options={effectiveOptions(previewTrade)}
          installerName={assignments[previewTrade] || ''}
        />
      )}

      {sendTrade && (
        <SendScopeToInstallerDialog
          open
          onClose={() => setSendTrade(null)}
          trade={sendTrade}
          quote={quote}
          serviceLines={serviceLines}
          installerName={assignments[sendTrade] || ''}
          installerOptions={installers}
          options={effectiveOptions(sendTrade)}
        />
      )}
    </div>
  );
}