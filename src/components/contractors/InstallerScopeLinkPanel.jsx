import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { useTradeInstallerPricing } from '@/lib/useTradeInstallerPricing';
import {
  INSTALLER_PRICING_OPTIONS,
  normalizePricingOptions,
  pricingOptionsLabel,
} from '@/lib/installerPricingModes';
import {
  Link2, ChevronDown, ChevronUp, Loader2, Copy, ExternalLink, Send, Users, Check, Eye,
} from 'lucide-react';
import InstallerScopePreviewDialog from '@/components/contractors/InstallerScopePreviewDialog';

const TRADE_COLORS = {
  Labour:     { bg: 'bg-slate-50', border: 'border-slate-200', text: 'text-slate-700', dot: 'bg-slate-500' },
  Plumbing:   { bg: 'bg-blue-50',  border: 'border-blue-200',  text: 'text-blue-700',  dot: 'bg-blue-500' },
  Electrical: { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', dot: 'bg-amber-500' },
  HVAC:       { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500' },
};

export default function InstallerScopeLinkPanel({ quote, assignedTrades, resolvedSubcontractor }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [installerByTrade, setInstallerByTrade] = useState({});
  const [optionsByTrade, setOptionsByTrade] = useState({});
  const [busyTrade, setBusyTrade] = useState(null);
  const [newLink, setNewLink] = useState({}); // trade -> { path, installer_name }
  const [preview, setPreview] = useState(null); // { trade, options, installer }

  const installers = useMemo(() => {
    const list = [];
    if (resolvedSubcontractor?.installer_name) {
      list.push({ name: resolvedSubcontractor.installer_name, email: resolvedSubcontractor.installer_email || '' });
    }
    (resolvedSubcontractor?.installers || []).forEach(i => {
      if (i.name && !list.find(x => x.name === i.name)) list.push({ name: i.name, email: i.email || '' });
    });
    return list;
  }, [resolvedSubcontractor]);

  const { data: links = [], refetch } = useQuery({
    queryKey: ['installer-scope-links', quote.id],
    queryFn: () => base44.entities.InstallerScopeLink.filter({ quote_id: quote.id }, '-created_date', 100),
    enabled: open && !!quote.id,
    staleTime: 15000,
  });

  // What scheduling chose for each trade when they assigned this subcontractor.
  const { byTrade: savedPricing } = useTradeInstallerPricing(quote?.id, { enabled: open });

  const savedOptions = (trade) => {
    const record = savedPricing[trade];
    if (!record) return null;
    return normalizePricingOptions(record.pricing_options || record.pricing_mode);
  };

  const effectiveOptions = (trade) => optionsByTrade[trade] ?? savedOptions(trade) ?? normalizePricingOptions();

  const toggleOption = (trade, key) => {
    const current = effectiveOptions(trade);
    const next = current.includes(key) ? current.filter(k => k !== key) : [...current, key];
    setOptionsByTrade(prev => ({ ...prev, [trade]: next }));
  };

  const handleCreate = async (trade) => {
    const installerName = installerByTrade[trade] || quote.job_installers?.[trade] || '';
    if (!installerName) {
      toast({ title: 'Select an installer first', variant: 'destructive' });
      return;
    }
    // An explicit choice on this panel wins; otherwise apply what scheduling
    // saved when the subcontractor was assigned.
    const pricingOptions = effectiveOptions(trade);
    if (pricingOptions.length === 0) {
      toast({ title: 'Choose at least one pricing option', variant: 'destructive' });
      return;
    }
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
        refetch();
        toast({ title: `${trade} scope link ready`, description: `Copy it and send it to ${installerName}.` });
      } else {
        toast({ title: res.data?.error || 'Could not create the link', variant: 'destructive' });
      }
    } catch (e) {
      toast({
        title: e?.response?.data?.error || 'Could not create the link',
        variant: 'destructive',
      });
    } finally {
      setBusyTrade(null);
    }
  };

  const copyLink = async (path) => {
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: 'Link copied' });
    } catch {
      window.prompt('Copy this link', url);
    }
  };

  if (installers.length === 0) return null;
  const tradesToShow = assignedTrades.filter(t => ['Labour', 'Plumbing', 'Electrical', 'HVAC'].includes(t));
  if (tradesToShow.length === 0) return null;

  return (
    <div className="border-t">
      <button
        className="w-full px-5 py-3 flex items-center justify-between hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">Share Scope with Installers</span>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-5 space-y-3">
          <p className="text-xs text-muted-foreground">
            Create a link per trade. Installers open it without signing in, and can view and download the scope.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {tradesToShow.map(trade => {
              const colors = TRADE_COLORS[trade] || TRADE_COLORS.Labour;
              const tradeLinks = (links || []).filter(l => l.trade === trade && !l.revoked);
              const link = newLink[trade];
              const chosenInstaller = installerByTrade[trade] ?? (quote.job_installers?.[trade] || '');
              const saved = savedOptions(trade);
              const selected = effectiveOptions(trade);

              return (
                <div key={trade} className={`rounded-xl border p-3.5 ${colors.bg} ${colors.border}`}>
                  <div className="flex items-center gap-2 mb-3">
                    <span className={`w-2 h-2 rounded-full ${colors.dot}`} />
                    <span className={`text-xs font-bold uppercase tracking-wide ${colors.text}`}>{trade}</span>
                  </div>

                  <Label className="text-[11px] text-muted-foreground">Installer</Label>
                  <select
                    value={chosenInstaller}
                    onChange={e => setInstallerByTrade(prev => ({ ...prev, [trade]: e.target.value }))}
                    className="w-full text-sm border border-input rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-1 focus:ring-ring mt-1 mb-3"
                  >
                    <option value="">— Select installer —</option>
                    {installers.map(i => (
                      <option key={i.name} value={i.name}>{i.name}</option>
                    ))}
                  </select>

                  <Label className="text-[11px] text-muted-foreground">
                    Shows on document
                    {saved && !optionsByTrade[trade] && (
                      <span className="ml-1 font-normal text-muted-foreground/80">
                        · set by scheduling ({pricingOptionsLabel(saved)})
                      </span>
                    )}
                  </Label>
                  <div className="grid grid-cols-2 gap-1.5 mt-1 mb-3">
                    {INSTALLER_PRICING_OPTIONS.map(o => {
                      const active = selected.includes(o.key);
                      return (
                        <button
                          key={o.key}
                          onClick={() => toggleOption(trade, o.key)}
                          className={`flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg border font-medium text-left transition-colors ${
                            active
                              ? 'bg-white border-foreground/30 text-foreground shadow-sm'
                              : 'bg-white/50 border-transparent text-muted-foreground hover:bg-white'
                          }`}
                        >
                          <span className={`w-3 h-3 rounded-[3px] border shrink-0 flex items-center justify-center ${
                            active ? 'border-primary bg-primary' : 'border-muted-foreground/40'
                          }`}>
                            {active && <Check className="w-2 h-2 text-white" strokeWidth={4} />}
                          </span>
                          {o.label}
                        </button>
                      );
                    })}
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full gap-1.5 text-xs h-8 mb-1.5 bg-white"
                    onClick={() => setPreview({ trade, options: selected, installer: chosenInstaller })}
                  >
                    <Eye className="w-3 h-3" /> Preview document
                  </Button>

                  <Button
                    size="sm"
                    className="w-full gap-1.5 text-xs h-8"
                    onClick={() => handleCreate(trade)}
                    disabled={busyTrade === trade || !chosenInstaller || selected.length === 0}
                  >
                    {busyTrade === trade ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                    {busyTrade === trade ? 'Creating...' : 'Create Scope Link'}
                  </Button>

                  {link && (
                    <div className="mt-2 rounded-lg bg-white border border-border p-2 space-y-1.5">
                      <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Users className="w-3 h-3" /> {link.installer_name}
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="outline" className="flex-1 gap-1 h-7 text-[11px]" onClick={() => copyLink(link.path)}>
                          <Copy className="w-3 h-3" /> Copy link
                        </Button>
                        <Button size="sm" variant="outline" className="gap-1 h-7 text-[11px]" asChild>
                          <a href={link.path} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="w-3 h-3" /> Open
                          </a>
                        </Button>
                      </div>
                    </div>
                  )}

                  {tradeLinks.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="text-[11px] font-medium text-muted-foreground">Sent links</div>
                      {tradeLinks.map(l => (
                        <div key={l.id} className="flex items-center gap-1.5 text-[11px] text-muted-foreground bg-white/70 rounded-md px-2 py-1">
                          <span className="truncate flex-1">
                            {l.installer_name} · {pricingOptionsLabel(l.pricing_options || l.pricing_mode)}
                          </span>
                          <button
                            className="text-muted-foreground hover:text-foreground"
                            onClick={() => copyLink(`/installer-scope/${l.token}`)}
                            title="Copy link"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <a
                            href={`/installer-scope/${l.token}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-muted-foreground hover:text-foreground"
                            title="Open link"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {preview && (
        <InstallerScopePreviewDialog
          open
          onClose={() => setPreview(null)}
          quote={quote}
          trade={preview.trade}
          options={preview.options}
          installerName={preview.installer}
        />
      )}
    </div>
  );
}