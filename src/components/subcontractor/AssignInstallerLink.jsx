import React, { useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { UserCheck, Copy, Mail, Loader2, X, Eye, EyeOff, Plus } from 'lucide-react';
import SendInstallerScopeDialog from '@/components/subcontractor/SendInstallerScopeDialog';
import InstallerScopePreviewDialog from '@/components/contractors/InstallerScopePreviewDialog';
import {
  INSTALLER_SHARE_PRICING_CHOICES,
  sharePricingChoice,
  withSharePricingChoice,
  normalizePricingOptions,
} from '@/lib/installerPricingModes';

const sameSet = (a = [], b = []) =>
  a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

/**
 * Trade footer of the Scopes drawer: shares the scope with the installers this
 * trade's lines are assigned to. Assigning lines to different installers issues
 * one link per installer, each showing only that installer's lines.
 */
export default function AssignInstallerLink({
  quote,
  trade,
  installers = [],
  pricingOptions,
  links = [],
  onCreated,
  lineIds = [],
  assignments = {},
  onAssignLines,
  onUnassign,
  priceOverrides = [],
  generalLabourLineIds = [],
}) {
  const [busy, setBusy] = useState('');
  const [wholeInstaller, setWholeInstaller] = useState('');
  const [assignTarget, setAssignTarget] = useState('');
  const [emailTarget, setEmailTarget] = useState(null);
  // The document this installer will actually receive, shown before it is sent.
  const [previewTarget, setPreviewTarget] = useState(null);
  // What the installer's link shows: totals only, or no pricing at all.
  const [pricingChoice, setPricingChoice] = useState(() => sharePricingChoice(pricingOptions));
  // Per-line amounts stay hidden unless the subcontractor chooses to show them,
  // and the General Labour scope is added only when they ask for it.
  const [hideLinePricing, setHideLinePricing] = useState(true);
  const [addGeneralLabour, setAddGeneralLabour] = useState(
    () => normalizePricingOptions(pricingOptions).includes('general_labour'),
  );
  const noPricing = pricingChoice === 'no_pricing';

  const linkPricing = useMemo(() => {
    // The share choice sets the totals treatment; the two toggles decide whether
    // per-line amounts and the General Labour scope travel with it.
    const base = normalizePricingOptions(withSharePricingChoice(pricingOptions, pricingChoice))
      .filter(k => k !== 'general_labour' && k !== 'line_amounts');
    if (!hideLinePricing && !noPricing) base.push('line_amounts');
    if (addGeneralLabour && !noPricing) base.push('general_labour');
    return base;
  }, [pricingOptions, pricingChoice, hideLinePricing, addGeneralLabour, noPricing]);

  // General Labour rides on the same link, so its lines travel with the trade's.
  const linkLineIds = (ids) => (
    addGeneralLabour && !noPricing && generalLabourLineIds.length
      ? [...new Set([...ids, ...generalLabourLineIds])]
      : ids
  );

  const unassignedIds = lineIds.filter(id => !assignments[id]);
  const groups = installers
    .map(i => ({ ...i, ids: lineIds.filter(id => assignments[id] === i.name) }))
    .filter(g => g.ids.length > 0);

  const wholeTrade = (ids) => sameSet(ids, lineIds);

  // Unassigning takes the installer's pay for those lines with it, so the
  // removal happens on the server before the row disappears.
  const unassign = async (ids, installerName) => {
    setBusy(`${installerName || 'all'}:unassign`);
    try {
      if (onUnassign) await onUnassign(ids, installerName);
      else onAssignLines?.(ids, installerName);
      toast.success(installerName
        ? `${installerName} unassigned from ${ids.length} line${ids.length !== 1 ? 's' : ''}`
        : 'All installers unassigned from this trade');
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Could not unassign the installer');
    } finally {
      setBusy('');
    }
  };

  // Reuse the link already issued to this installer for these lines instead of
  // reissuing one every time it is copied or emailed.
  const findLink = (installerName, ids) =>
    links.find(l => {
      if ((l.installer_name || '') !== installerName) return false;
      // A link only carries the pricing it was issued with, so a different
      // choice issues a new link instead of silently reusing the old one.
      if (!sameSet(normalizePricingOptions(l.pricing_options || l.pricing_mode), linkPricing)) return false;
      const stored = l.line_item_ids || [];
      const target = linkLineIds(ids);
      if (sameSet(stored, target)) return true;
      // A link issued for the whole trade stores no line ids at all — only when
      // no General Labour scope is riding along with it.
      return !addGeneralLabour && sameSet(target, ids) && wholeTrade(ids) && stored.length === 0;
    });

  const ensureLink = async (installerName, ids) => {
    const existing = findLink(installerName, ids);
    if (existing) return existing;
    const res = await base44.functions.invoke('createInstallerScopeLink', {
      quoteId: quote.id,
      trade,
      installerName,
      lineItemIds: linkLineIds(ids),
      pricingOptions: linkPricing,
    });
    const data = res?.data;
    if (!data?.success) throw new Error(data?.error || 'Could not create the link');
    onCreated?.();
    return { token: data.token, path: data.path };
  };

  const linkUrl = (link) => `${window.location.origin}${link.path || `/installer-scope/${link.token}`}`;

  const copyLink = async (installerName, ids) => {
    if (!installerName) return toast.error('Pick an installer first');
    setBusy(`${installerName}:copy`);
    try {
      const link = await ensureLink(installerName, ids);
      const url = linkUrl(link);
      try {
        await navigator.clipboard.writeText(url);
        toast.success(`Scope link for ${installerName} copied`);
      } catch {
        window.prompt('Copy this link', url);
      }
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Could not share the scope');
    } finally {
      setBusy('');
    }
  };

  // Email opens a composer so a message can be sent along with the scope link.
  const openEmail = (installerName, ids) => {
    const installer = installers.find(i => i.name === installerName);
    if (!installer?.email) return toast.error('No email on file for this installer');
    setEmailTarget({ name: installerName, ids, email: installer.email });
  };

  const ShareButtons = ({ installerName, ids, email }) => (
    <div className="ml-auto flex items-center gap-1.5 shrink-0">
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[11px]"
        disabled={!!busy}
        title="Preview the scope document this installer will receive"
        onClick={() => setPreviewTarget({ name: installerName, ids, email })}
      >
        <Eye className="w-3 h-3" /> Preview
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[11px]"
        disabled={!!busy}
        onClick={() => copyLink(installerName, ids)}
      >
        {busy === `${installerName}:copy` ? <Loader2 className="w-3 h-3 animate-spin" /> : <Copy className="w-3 h-3" />}
        Copy link
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[11px]"
        disabled={!!busy || !email}
        onClick={() => openEmail(installerName, ids)}
        title={!email ? 'No email on file for this installer' : 'Email the link'}
      >
        {busy === `${installerName}:email` ? <Loader2 className="w-3 h-3 animate-spin" /> : <Mail className="w-3 h-3" />}
        Email
      </Button>
    </div>
  );

  if (installers.length === 0) {
    return (
      <div className="border-t bg-muted/10 px-4 py-3">
        <p className="text-xs text-muted-foreground italic">No installers on your roster yet.</p>
      </div>
    );
  }

  const linkStatus = (installerName, ids) => {
    const link = findLink(installerName, ids);
    if (!link) return 'not shared yet';
    return link.view_count > 0 ? `viewed ${link.view_count}×` : 'link shared';
  };

  return (
    <div className="border-t bg-muted/10 px-4 py-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-muted-foreground">Pricing in the installer's link</span>
        <div className="inline-flex rounded-md border border-input overflow-hidden">
          {INSTALLER_SHARE_PRICING_CHOICES.map(c => (
            <button
              key={c.key}
              type="button"
              title={c.hint}
              onClick={() => setPricingChoice(c.key)}
              className={`px-2 py-1 text-[11px] font-medium transition-colors ${pricingChoice === c.key ? 'bg-primary text-primary-foreground' : 'bg-white text-muted-foreground hover:bg-muted/40'}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          title={noPricing
            ? 'Every dollar figure is already hidden by No pricing'
            : hideLinePricing
              ? 'Per-line amounts are hidden. Click to show them on the installer document.'
              : 'Per-line amounts are shown. Click to hide them on the installer document.'}
          disabled={noPricing}
          onClick={() => setHideLinePricing(v => !v)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors ${noPricing
            ? 'border-input bg-muted/30 text-muted-foreground/50 cursor-not-allowed'
            : hideLinePricing
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input bg-white text-muted-foreground hover:bg-muted/40'}`}
        >
          {hideLinePricing ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
          Hide line item pricing
        </button>
        <button
          type="button"
          title={trade === 'Labour'
            ? 'This is the Labour scope already'
            : noPricing
              ? 'Pricing must be shown to include the General Labour scope'
              : 'Adds the General Labour scope to the installer document'}
          disabled={noPricing || trade === 'Labour'}
          onClick={() => setAddGeneralLabour(v => !v)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors ${noPricing || trade === 'Labour'
            ? 'border-input bg-muted/30 text-muted-foreground/50 cursor-not-allowed'
            : addGeneralLabour
              ? 'border-teal-600 bg-teal-600 text-white'
              : 'border-input bg-white text-muted-foreground hover:bg-muted/40'}`}
        >
          <Plus className="w-3 h-3" />
          Add General Labour
        </button>
      </div>
      {groups.map(g => (
        <div key={g.name} className="flex flex-wrap items-center gap-2">
          <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="text-xs font-semibold text-foreground">{g.name}</span>
          <span className="text-[11px] text-muted-foreground">
            {g.ids.length} line{g.ids.length !== 1 ? 's' : ''} · {linkStatus(g.name, g.ids)}
          </span>
          <ShareButtons installerName={g.name} ids={g.ids} email={g.email} />
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 text-[11px] text-muted-foreground hover:text-destructive"
            disabled={!!busy}
            title={`Unassign ${g.name} from all ${g.ids.length} line${g.ids.length !== 1 ? 's' : ''} of this trade`}
            onClick={() => unassign(g.ids, g.name)}
          >
            {busy === `${g.name}:unassign` ? <Loader2 className="w-3 h-3 animate-spin" /> : <X className="w-3 h-3" />}
            Unassign
          </Button>
        </div>
      ))}

      {groups.length > 1 && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={!!busy}
            onClick={() => unassign(lineIds, '')}
            className="text-[11px] font-medium text-muted-foreground hover:text-destructive underline"
          >
            Unassign all installers from this trade
          </button>
        </div>
      )}

      {groups.length > 0 && unassignedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={assignTarget}
            onChange={e => {
              setAssignTarget(e.target.value);
              if (e.target.value) onAssignLines?.(unassignedIds, e.target.value);
            }}
            className="flex-1 min-w-[150px] text-xs border border-input rounded-md px-2 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">— Assign the remaining {unassignedIds.length} line{unassignedIds.length !== 1 ? 's' : ''} to —</option>
            {installers.map(i => (
              <option key={i.name} value={i.name}>{i.name}</option>
            ))}
          </select>
        </div>
      )}

      {groups.length === 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <UserCheck className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <select
            value={wholeInstaller}
            onChange={e => setWholeInstaller(e.target.value)}
            className="flex-1 min-w-[150px] text-xs border border-input rounded-md px-2 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">— Assign an installer to this trade —</option>
            {installers.map(i => (
              <option key={i.name} value={i.name}>
                {i.name}{i.phone ? ` · ${i.phone}` : ''}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-[11px]"
            disabled={!wholeInstaller || !!busy}
            title="Preview the scope document this installer will receive"
            onClick={() => setPreviewTarget({
              name: wholeInstaller,
              ids: lineIds,
              email: installers.find(i => i.name === wholeInstaller)?.email || '',
            })}
          >
            <Eye className="w-3 h-3" /> Preview
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-[11px]"
            disabled={!wholeInstaller || !!busy}
            onClick={() => {
              onAssignLines?.(lineIds, wholeInstaller);
              copyLink(wholeInstaller, lineIds);
            }}
          >
            {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Copy className="w-3 h-3" />}
            Assign & copy link
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-[11px]"
            disabled={!wholeInstaller || !!busy || !installers.find(i => i.name === wholeInstaller)?.email}
            onClick={() => {
              onAssignLines?.(lineIds, wholeInstaller);
              openEmail(wholeInstaller, lineIds);
            }}
          >
            <Mail className="w-3 h-3" />
            Assign & email
          </Button>
        </div>
      )}

      {emailTarget && (
        <SendInstallerScopeDialog
          open={!!emailTarget}
          onOpenChange={(o) => { if (!o) setEmailTarget(null); }}
          quote={quote}
          trade={trade}
          installerName={emailTarget.name}
          installerEmail={emailTarget.email}
          scopeSummary={emailTarget.ids.length && !wholeTrade(emailTarget.ids) ? ` — ${emailTarget.ids.length} line item${emailTarget.ids.length !== 1 ? 's' : ''}` : ''}
          getLink={() => ensureLink(emailTarget.name, emailTarget.ids)}
        />
      )}

      {previewTarget && (
        <InstallerScopePreviewDialog
          open={!!previewTarget}
          onClose={() => setPreviewTarget(null)}
          quote={quote}
          trade={trade}
          options={linkPricing}
          installerName={previewTarget.name}
          lineItemIds={linkLineIds(previewTarget.ids)}
          priceOverrides={priceOverrides}
          onEmail={previewTarget.email ? () => {
            const { name, ids } = previewTarget;
            setPreviewTarget(null);
            openEmail(name, ids);
          } : null}
        />
      )}
    </div>
  );
}