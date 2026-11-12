import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { INSTALLER_PRICING_MODES, DEFAULT_INSTALLER_PRICING_MODE } from '@/lib/installerPricingModes';

/**
 * Asks scheduling how the trade scope should be priced for the subcontractor
 * they just assigned — the same options used on the scope preview.
 */
export default function InstallerPricingPrompt({
  open,
  trade,
  contractorName,
  value,
  saving = false,
  onCancel,
  onConfirm,
}) {
  const [mode, setMode] = useState(value || DEFAULT_INSTALLER_PRICING_MODE);

  useEffect(() => {
    if (open) setMode(value || DEFAULT_INSTALLER_PRICING_MODE);
  }, [open, value, trade]);

  return (
    <Dialog open={open} onOpenChange={v => !v && onCancel?.()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm">
            Installer pricing for {trade}
          </DialogTitle>
        </DialogHeader>

        <p className="text-xs text-muted-foreground -mt-1">
          {contractorName ? `${contractorName} is now assigned to ${trade}. ` : ''}
          Choose how this trade's scope is priced when they hand it to their installers.
        </p>

        <div className="space-y-1.5">
          {INSTALLER_PRICING_MODES.map(m => {
            const active = mode === m.key;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setMode(m.key)}
                className={`w-full text-left rounded-lg border px-3 py-2 transition-colors ${
                  active
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className={`w-3 h-3 rounded-full border ${active ? 'border-primary bg-primary' : 'border-muted-foreground/40'}`} />
                  <span className="text-sm font-medium text-foreground">{m.label}</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5 ml-5">{m.hint}</p>
              </button>
            );
          })}
        </div>

        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
            Not now
          </Button>
          <Button size="sm" onClick={() => onConfirm?.(mode)} disabled={saving} className="gap-1.5">
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save pricing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}