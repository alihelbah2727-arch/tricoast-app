import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { UserCheck, Copy, Mail, Loader2, X } from 'lucide-react';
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
}) {
  const { user } = useAuth();
  const [busy, setBusy] = useState('');
  const [wholeInstaller, setWholeInstaller] = useState('');
  const [assignTarget, setAssignTarget] = useState('');
  // What the installer's link shows: totals only, or no pricing at all.
  const [pricingChoice, setPricingChoice] = useState(() => sharePricingChoice(pricingOptions));
  const linkPricing = withSharePricingChoice(pricingOptions, pricingChoice);

  const unassignedIds = lineIds.filter(id => !assignments[id]);
  const groups = installers
    .map(i => ({ ...i, ids: lineIds.filter(id => assignments[id] === i.name) }))
    .filter(g => g.ids.length > 0);

  const wholeTrade = (ids) => sameSet(ids, lineIds);

  // Reuse the link already issued to this installer for these lines instead of
  // reissuing one every time it is copied or emailed.
  const findLink = (installerName, ids) =>
    links.find(l => {
      if ((l.installer_name || '') !== installerName) return false;
      // A link only carries the pricing it was issued with, so a different
      // choice issues a new link instead of silently reusing the old one.
      if (!sameSet(normalizePricingOptions(l.pricing_options || l.pricing_mode), linkPricing)) return false;
      const stored = l.line_item_ids || [];
      if (sameSet(stored, ids)) return true;
      return wholeTrade(ids) && stored.length === 0;
    });

  const ensureLink = async (installerName, ids) => {
    const existing = findLink(installerName, ids);
    if (existing) return existing;
    const res = await base44.functions.invoke('createInstallerScopeLink', {
      quoteId: quote.id,
      trade,
      installerName,
      lineItemIds: ids,
      pricingOptions: linkPricing,
    });
    const data = res?.data;
    if (!data?.success) throw new Error(data?.error || 'Could not create the link');
    onCreated?.();
    return { token: data.token, path: data.path };
  };

  const linkUrl = (link) => `${window.location.origin}${link.path || `/installer-scope/${link.token}`}`;

  const share = async (installerName, ids, mode) => {
    if (!installerName) return toast.error('Pick an installer first');
    const installer = installers.find(i => i.name === installerName);
    setBusy(`${installerName}:${mode}`);
    try {
      const link = await ensureLink(installerName, ids);
      if (mode === 'copy') {
        const url = linkUrl(link);
        try {
          await navigator.clipboard.writeText(url);
          toast.success(`Scope link for ${installerName} copied`);
        } catch {
          window.prompt('Copy this link', url);
        }
      } else {
        const body = [
          `Hi ${installerName},`,
          '',
          `You have been assigned the ${trade} scope of work for ${quote.customer_name || 'this job'}${quote.quote_number ? ` (${quote.quote_number})` : ''}${ids.length && !wholeTrade(ids) ? ` — ${ids.length} line item${ids.length !== 1 ? 's' : ''}` : ''}.`,
          '',
          `Open your scope here: ${linkUrl(link)}`,
          '',
          'The link opens without signing in.',
          '',
          user?.full_name || '',
        ].join('\n');

        const res = await base44.functions.invoke('sendEmail', {
          to: installer.email,
          subject: `${trade} scope of work — ${quote.customer_name || quote.quote_number || 'Job'}`,
          body,
          sent_by_email: user?.email || '',
          from_name: user?.full_name || 'Tri Coast OS',
        });
        if (res?.data?.success === false || res?.data?.error) {
          throw new Error(res.data.error || 'Could not send the email');
        }
        toast.success(`Scope link emailed to ${installer.email}`);
      }
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Could not share the scope');
    } finally {
      setBusy('');
    }
  };

  const ShareButtons = ({ installerName, ids, email }) => (
    <div className="ml-auto flex items-center gap-1.5 shrink-0">
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[11px]"
        disabled={!!busy}
        onClick={() => share(installerName, ids, 'copy')}
      >
        {busy === `${installerName}:copy` ? <Loader2 className="w-3 h-3 animate-spin" /> : <Copy className="w-3 h-3" />}
        Copy link
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[11px]"
        disabled={!!busy || !email}
        onClick={() => share(installerName, ids, 'email')}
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
            onClick={() => {
              onAssignLines?.(g.ids, '');
              toast.success(`${g.name} unassigned from ${g.ids.length} line${g.ids.length !== 1 ? 's' : ''}`);
            }}
          >
            <X className="w-3 h-3" />
            Unassign
          </Button>
        </div>
      ))}

      {groups.length > 1 && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={!!busy}
            onClick={() => {
              onAssignLines?.(lineIds, '');
              toast.success('All installers unassigned from this trade');
            }}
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
            onClick={() => {
              onAssignLines?.(lineIds, wholeInstaller);
              share(wholeInstaller, lineIds, 'copy');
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
              share(wholeInstaller, lineIds, 'email');
            }}
          >
            <Mail className="w-3 h-3" />
            Assign & email
          </Button>
        </div>
      )}
    </div>
  );
}