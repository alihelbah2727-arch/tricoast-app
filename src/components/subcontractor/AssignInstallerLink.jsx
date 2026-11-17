import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { UserCheck, Copy, Mail, Loader2 } from 'lucide-react';

/**
 * Assign one of the subcontractor's own installers to a trade on this job and
 * hand them the secure scope link — copy it, or email it straight to them.
 *
 * The link is the same no-sign-in link scheduling's scope panel issues: it is
 * tied to this job, this trade and this installer, and carries the pricing
 * options scheduling chose for the trade.
 */
export default function AssignInstallerLink({ quote, trade, installers = [], pricingOptions, links = [], onCreated }) {
  const { user } = useAuth();
  const [installerName, setInstallerName] = useState(() => links[0]?.installer_name || '');
  const [busy, setBusy] = useState(null); // 'link' | 'email'

  const chosen = installers.find(i => i.name === installerName);
  const existing = links.find(l => (l.installer_name || '') === installerName);

  // Reuse the link already issued to this installer for this trade; only issue
  // a new one when there isn't one yet.
  const ensureLink = async () => {
    if (existing) return existing;
    const res = await base44.functions.invoke('createInstallerScopeLink', {
      quoteId: quote.id,
      trade,
      installerName,
      pricingOptions,
    });
    const data = res?.data;
    if (!data?.success) throw new Error(data?.error || 'Could not create the link');
    onCreated?.();
    return { token: data.token, path: data.path };
  };

  const linkUrl = (link) => `${window.location.origin}${link.path || `/installer-scope/${link.token}`}`;

  const handleCopy = async () => {
    setBusy('link');
    try {
      const link = await ensureLink();
      const url = linkUrl(link);
      try {
        await navigator.clipboard.writeText(url);
        toast.success(`Scope link for ${installerName} copied`);
      } catch {
        window.prompt('Copy this link', url);
      }
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Could not create the link');
    } finally {
      setBusy(null);
    }
  };

  const handleEmail = async () => {
    setBusy('email');
    try {
      const link = await ensureLink();
      const body = [
        `Hi ${installerName},`,
        '',
        `You have been assigned the ${trade} scope of work for ${quote.customer_name || 'this job'}${quote.quote_number ? ` (${quote.quote_number})` : ''}.`,
        '',
        `Open your scope here: ${linkUrl(link)}`,
        '',
        'The link opens without signing in.',
        '',
        user?.full_name || '',
      ].join('\n');

      const res = await base44.functions.invoke('sendEmail', {
        to: chosen.email,
        subject: `${trade} scope of work — ${quote.customer_name || quote.quote_number || 'Job'}`,
        body,
        sent_by_email: user?.email || '',
        from_name: user?.full_name || 'Tri Coast OS',
      });
      if (res?.data?.success === false || res?.data?.error) {
        throw new Error(res.data.error || 'Could not send the email');
      }
      toast.success(`Scope link emailed to ${chosen.email}`);
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Could not send the link');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="border-t bg-muted/10 px-4 py-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <UserCheck className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        {installers.length === 0 ? (
          <p className="text-xs text-muted-foreground italic">No installers on your roster yet.</p>
        ) : (
          <>
            <select
              value={installerName}
              onChange={e => setInstallerName(e.target.value)}
              className="flex-1 min-w-[150px] text-xs border border-input rounded-md px-2 py-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">— Assign an installer —</option>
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
              disabled={!chosen || busy}
              onClick={handleCopy}
            >
              {busy === 'link' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Copy className="w-3 h-3" />}
              {existing ? 'Copy link' : 'Create link'}
            </Button>

            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 text-[11px]"
              disabled={!chosen || busy || !chosen.email}
              onClick={handleEmail}
              title={chosen && !chosen.email ? 'No email on file for this installer' : 'Email the link'}
            >
              {busy === 'email' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Mail className="w-3 h-3" />}
              Email link
            </Button>
          </>
        )}
      </div>

      {chosen && !chosen.email && (
        <p className="text-[11px] text-amber-700">No email on file for {chosen.name} — copy the link instead.</p>
      )}

      {links.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {links.map(l => (
            <span
              key={l.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800"
            >
              <UserCheck className="w-3 h-3" />
              {l.installer_name}
              {l.view_count > 0 ? ` · viewed ${l.view_count}×` : ' · link shared'}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}