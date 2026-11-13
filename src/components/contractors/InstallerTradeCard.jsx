import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  CheckCircle2, Eye, Send, Link2, Loader2, Copy, ExternalLink,
  ChevronDown, ChevronRight, UserCheck,
} from 'lucide-react';
import { getScopeDesc } from '@/lib/getScopeDesc';
import {
  CONTRACTOR_PRICING_OPTIONS,
  contractorPricingOptionsLabel,
} from '@/lib/installerPricingModes';

/**
 * One trade, presented the way the Scheduling Hub's Scope Documents by Trade
 * panel presents it: a full-width card with the trade pill, its item count and
 * a preview of the scope, expanding to the full scope list plus the installer
 * and hand-over controls.
 */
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
  const [expanded, setExpanded] = useState(false);
  const chosen = !!assignedName;
  const items = scopeItems || [];
  const descriptions = items.map((item, i) => ({
    key: item.id || i,
    text: getScopeDesc(item, trade) || item.line_item_name || 'Scope item',
    qty: item.quantity || 1,
    notes: item.contractor_notes,
  }));

  return (
    <div className={`border rounded-xl bg-white shadow-sm overflow-hidden transition-all duration-200 ${expanded ? 'shadow-md' : ''}`}>
      {/* Trade header — same shape as the Scheduling Hub's trade card */}
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between p-4 hover:bg-muted/20 transition-colors min-w-0 gap-2 text-left"
      >
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
          <span className={`px-2.5 py-1 rounded-md text-xs font-bold shrink-0 border ${colors.bg} ${colors.text} ${colors.border}`}>
            {trade}
          </span>
          <span className="text-xs text-muted-foreground shrink-0">
            {items.length} item{items.length !== 1 ? 's' : ''}
          </span>
          {chosen && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
              <UserCheck className="w-3 h-3" /> {assignedName}
            </span>
          )}
        </div>
        {expanded
          ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 ml-1" />
          : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 ml-1" />}
      </button>

      {/* Collapsed preview — the trade's scope at a glance */}
      {!expanded && descriptions.length > 0 && (
        <div className="px-4 pb-3 border-t">
          <ul className="mt-2 space-y-1">
            {descriptions.slice(0, 3).map(d => (
              <li key={d.key} className="flex justify-between gap-2 text-xs min-w-0 overflow-hidden">
                <span className="text-muted-foreground truncate min-w-0">• {d.text}</span>
                {d.qty > 1 && <span className="shrink-0 text-muted-foreground">×{d.qty}</span>}
              </li>
            ))}
            {descriptions.length > 3 && (
              <li className="text-xs text-muted-foreground/60">+{descriptions.length - 3} more — click to expand</li>
            )}
          </ul>
        </div>
      )}

      {expanded && (
        <div className="border-t bg-muted/10 p-4 space-y-4">
          {/* Scope of work — read-only, exactly as it reads on the trade document */}
          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-1 text-xs font-semibold text-muted-foreground px-1">
              <div className="col-span-11">Scope of Work</div>
              <div className="col-span-1 text-center">Qty</div>
            </div>
            {descriptions.length === 0 && (
              <p className="text-xs text-muted-foreground italic px-1">No scope items for this trade.</p>
            )}
            {descriptions.map(d => (
              <div key={d.key} className="rounded-lg p-2 border bg-white border-border/50">
                <div className="grid grid-cols-12 gap-1 items-start">
                  <p className="col-span-11 text-xs text-foreground leading-relaxed whitespace-pre-wrap break-words">
                    {d.text}
                  </p>
                  <span className="col-span-1 text-center text-xs text-muted-foreground">{d.qty}</span>
                </div>
                {d.notes && (
                  <div className="mt-1.5 px-2 py-1 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800">
                    <span className="font-semibold">Notes: </span>{d.notes}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Who installs it */}
          <div className="border-t pt-3">
            <Label className="text-xs font-semibold flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5" /> Installer
            </Label>
            {installers.length === 0 ? (
              <p className="text-xs text-muted-foreground italic mt-1">No installers on file for this trade.</p>
            ) : (
              <select
                value={assignedName || ''}
                onChange={e => onAssign(e.target.value)}
                className="w-full text-sm border border-input rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-1 focus:ring-ring mt-1"
              >
                <option value="">— Not assigned —</option>
                {installers.map(i => (
                  <option key={i.name} value={i.name}>
                    {i.name}{i.phone ? ` · ${i.phone}` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* What the document shows */}
          <div>
            <Label className="text-xs text-muted-foreground">
              Shows on document
              {schedulingOptions && (
                <span className="ml-1 font-normal text-muted-foreground/80">
                  · set by scheduling ({contractorPricingOptionsLabel(schedulingOptions)})
                </span>
              )}
            </Label>
            <div className="grid grid-cols-2 gap-1.5 mt-1">
              {CONTRACTOR_PRICING_OPTIONS.map(o => {
                const active = options.includes(o.key);
                return (
                  <button
                    key={o.key}
                    type="button"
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
          </div>

          {/* Hand-over actions */}
          <div className="border-t pt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={onPreview}>
              <Eye className="w-3.5 h-3.5" /> Preview
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={onSend} disabled={!chosen}>
              <Send className="w-3.5 h-3.5" /> Send scope
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs h-8"
              onClick={onCreateLink}
              disabled={!chosen || busyLink || options.length === 0}
            >
              {busyLink ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
              {busyLink ? 'Creating...' : 'Share link'}
            </Button>
          </div>

          {newLink && (
            <div className="rounded-lg bg-white border border-border p-2 space-y-1.5">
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
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-muted-foreground">Shared links</div>
              {links.map(l => (
                <div key={l.id} className="flex items-center gap-1.5 text-[11px] text-muted-foreground bg-white rounded-md border px-2 py-1">
                  <span className="truncate flex-1">
                    {l.installer_name} · {contractorPricingOptionsLabel(l.pricing_options || l.pricing_mode)}
                  </span>
                  <button
                    type="button"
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
      )}
    </div>
  );
}