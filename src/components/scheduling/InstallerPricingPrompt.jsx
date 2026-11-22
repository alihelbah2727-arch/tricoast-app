import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Check, Loader2 } from 'lucide-react';
import { INSTALLER_PRICING_OPTIONS, normalizePricingOptions } from '@/lib/installerPricingModes';

/**
 * Asks scheduling what the trade scope should show for the subcontractor they
 * just assigned. Any combination can be selected; line item total amounts start
 * selected.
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
  const [selected, setSelected] = useState(() => normalizePricingOptions(value));

  useEffect(() => {
    if (open) setSelected(normalizePricingOptions(value));
  }, [open, value, trade]);

  const toggle = (key) => {
    setSelected(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]));
  };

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
          Choose what this trade's scope shows when they hand it to their installers. Select as many as apply.
        </p>

        <div className="space-y-1.5">
          {INSTALLER_PRICING_OPTIONS.map(m => {
            const active = selected.includes(m.key);
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => toggle(m.key)}
                className={`w-full text-left rounded-lg border px-3 py-2 transition-colors ${
                  active
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center shrink-0 ${
                      active ? 'border-primary bg-primary' : 'border-muted-foreground/40'
                    }`}
                  >
                    {active && <Check className="w-2.5 h-2.5 text-primary-foreground" strokeWidth={3.5} />}
                  </span>
                  <span className="text-sm font-medium text-foreground">{m.label}</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5 ml-[22px]">{m.hint}</p>
              </button>
            );
          })}
        </div>

        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
            Not now
          </Button>
          <Button
            size="sm"
            onClick={() => onConfirm?.(selected)}
            disabled={saving || selected.length === 0}
            className="gap-1.5"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save pricing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}