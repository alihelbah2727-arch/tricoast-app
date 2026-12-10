import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useTradeInstallerPricing } from '@/lib/useTradeInstallerPricing';
import { normalizeContractorPricingOptions } from '@/lib/installerPricingModes';
import {
  HardHat, ChevronDown, ChevronUp, Save, Loader2, CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import InstallerTradeCard from '@/components/contractors/InstallerTradeCard';
import SendScopeToInstallerDialog from '@/components/contractors/SendScopeToInstallerDialog';
import InstallerScopePreviewDialog from '@/components/contractors/InstallerScopePreviewDialog';

const ALL_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

// Same trade palette the Scheduling Hub's Scope Documents by Trade uses, so a
// trade reads identically on both hubs.
const TRADE_COLORS = {
  Labour:     { bg: 'bg-red-50',     text: 'text-red-700',     border: 'border-red-200' },
  Plumbing:   { bg: 'bg-violet-50',  text: 'text-violet-700',  border: 'border-violet-200' },
  Electrical: { bg: 'bg-orange-50',  text: 'text-orange-700',  border: 'border-orange-200' },
  HVAC:       { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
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

  // A trade whose scope link was already issued keeps that installer selected,
  // so the document it previews and sends prices from that installer's pay
  // instead of the trade's whole payout.
  useEffect(() => {
    if (!links?.length) return;
    setAssignments(prev => {
      const next = { ...prev };
      let changed = false;
      ALL_TRADES.forEach(trade => {
        if (next[trade]) return;
        const link = links.find(l => l.trade === trade && !l.revoked && l.installer_name);
        if (link) { next[trade] = link.installer_name; changed = true; }
      });
      return changed ? next : prev;
    });
  }, [links]);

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
    <div className="border-t px-5 py-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-3 min-w-0">
          <HardHat className="w-5 h-5 text-secondary shrink-0" />
          <h3 className="text-base font-bold text-foreground truncate">Scope Documents by Trade</h3>
          {assignedCount > 0 && (
            <span className="text-xs bg-muted text-muted-foreground border rounded-full px-2 py-0.5 font-semibold shrink-0">
              {assignedCount}/{tradesToShow.length} installers assigned
            </span>
          )}
        </div>
        <button
          type="button"
          className="p-1 rounded-md hover:bg-muted transition-colors shrink-0"
          onClick={() => setOpen(o => !o)}
          title={open ? 'Collapse' : 'Expand'}
        >
          {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </button>
      </div>

      {open && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Each trade shows its scope as it reads on the trade document. Pick the installer, check what the document shows, then email it or share a link they can open without signing in.
          </p>

          <div className="space-y-3">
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