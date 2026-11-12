import React from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { CheckCircle2, Eye, Send, Link2, Loader2, Copy, ExternalLink } from 'lucide-react';
import {
  CONTRACTOR_PRICING_OPTIONS,
  contractorPricingOptionsLabel,
} from '@/lib/installerPricingModes';
import TradeScopeItems from '@/components/contractors/TradeScopeItems';

/** One trade: who installs it, what the document shows, and how it is handed over. */
export default function InstallerTradeCard({
  trade,
  colors,
  scopeItems,
  installers,
  assignedName,
  onAssign,
  options,
  schedulingOptions,
  onToggleOption,
  onPreview,
  onSend,
  onCreateLink,
  busyLink,
  newLink,
  links,
  onCopy,
}) {
  const chosen = !!assignedName;
  return (
    <div className={`rounded-xl border p-3.5 ${colors.bg} ${colors.border}`}>
      <div className="flex items-center gap-2 mb-3">
        <span className={`w-2 h-2 rounded-full ${colors.dot}`} />
        <span className={`text-xs font-bold uppercase tracking-wide ${colors.text}`}>{trade}</span>
        {chosen && (
          <span className={`ml-auto text-xs px-2 py-0.5 rounded-full border font-medium ${colors.badge}`}>
            <CheckCircle2 className="w-3 h-3 inline mr-1" />
            {assignedName}
          </span>
        )}
      </div>

      <div className={`rounded-lg bg-white border ${colors.border} p-2.5 mb-3`}>
        <div className="text-[11px] font-medium text-muted-foreground mb-1.5">
          Scope of Work{scopeItems?.length ? ` · ${scopeItems.length} item${scopeItems.length !== 1 ? 's' : ''}` : ''}
        </div>
        <TradeScopeItems trade={trade} items={scopeItems} />
      </div>

      <Label className="text-[11px] text-muted-foreground">Installer</Label>
      {installers.length === 0 && (
        <p className="text-xs text-muted-foreground italic mt-1 mb-3">No installers on file for this trade.</p>
      )}
      <select
        value={assignedName || ''}
        style={installers.length === 0 ? { display: 'none' } : undefined}
        onChange={e => onAssign(e.target.value)}
        className="w-full text-sm border border-input rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-1 focus:ring-ring mt-1 mb-3"
      >
        <option value="">— Not assigned —</option>
        {installers.map(i => (
          <option key={i.name} value={i.name}>
            {i.name}{i.phone ? ` · ${i.phone}` : ''}
          </option>
        ))}
      </select>

      <Label className="text-[11px] text-muted-foreground">
        Shows on document
        {schedulingOptions && (
          <span className="ml-1 font-normal text-muted-foreground/80">
            · set by scheduling ({contractorPricingOptionsLabel(schedulingOptions)})
          </span>
        )}
      </Label>
      <div className="grid grid-cols-2 gap-1.5 mt-1 mb-3">
        {CONTRACTOR_PRICING_OPTIONS.map(o => {
          const active = options.includes(o.key);
          return (
            <button
              key={o.key}
              onClick={() => onToggleOption(o.key)}
              className={`flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg border font-medium text-left transition-colors ${
                active
                  ? 'bg-white border-foreground/30 text-foreground shadow-sm'
                  : 'bg-white/50 border-transparent text-muted-foreground hover:bg-white'
              }`}
            >
              <span className={`w-3 h-3 rounded-[3px] border shrink-0 flex items-center justify-center ${
                active ? 'border-primary bg-primary' : 'border-muted-foreground/40'
              }`}>
                {active && <CheckCircle2 className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
              </span>
              {o.label}
            </button>
          );
        })}
      </div>

      <Button
        size="sm"
        variant="outline"
        className={`w-full gap-1.5 text-xs h-7 mb-1.5 bg-white ${colors.border} ${colors.text} hover:opacity-80`}
        onClick={onPreview}
      >
        <Eye className="w-3 h-3" /> Preview
      </Button>

      <div className="flex gap-1.5">
        <Button
          size="sm"
          variant="outline"
          className={`flex-1 gap-1.5 text-xs h-7 bg-white ${colors.border} ${colors.text} hover:opacity-80`}
          onClick={onSend}
          disabled={!chosen}
        >
          <Send className="w-3 h-3" /> Send scope
        </Button>
        <Button
          size="sm"
          variant="outline"
          className={`flex-1 gap-1.5 text-xs h-7 bg-white ${colors.border} ${colors.text} hover:opacity-80`}
          onClick={onCreateLink}
          disabled={!chosen || busyLink || options.length === 0}
        >
          {busyLink ? <Loader2 className="w-3 h-3 animate-spin" /> : <Link2 className="w-3 h-3" />}
          {busyLink ? 'Creating...' : 'Share link'}
        </Button>
      </div>

      {newLink && (
        <div className="mt-2 rounded-lg bg-white border border-border p-2 space-y-1.5">
          <div className="text-[11px] text-muted-foreground">Link ready for {newLink.installer_name}</div>
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" className="flex-1 gap-1 h-7 text-[11px]" onClick={() => onCopy(newLink.path)}>
              <Copy className="w-3 h-3" /> Copy link
            </Button>
            <Button size="sm" variant="outline" className="gap-1 h-7 text-[11px]" asChild>
              <a href={newLink.path} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="w-3 h-3" /> Open
              </a>
            </Button>
          </div>
        </div>
      )}

      {links.length > 0 && (
        <div className="mt-2 space-y-1">
          <div className="text-[11px] font-medium text-muted-foreground">Shared links</div>
          {links.map(l => (
            <div key={l.id} className="flex items-center gap-1.5 text-[11px] text-muted-foreground bg-white/70 rounded-md px-2 py-1">
              <span className="truncate flex-1">
                {l.installer_name} · {contractorPricingOptionsLabel(l.pricing_options || l.pricing_mode)}
              </span>
              <button
                className="text-muted-foreground hover:text-foreground"
                onClick={() => onCopy(`/installer-scope/${l.token}`)}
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
}