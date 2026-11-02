import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { GitBranch, Loader2 } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

export default function SaveVersionDialog({ open, onOpenChange, label, onLabelChange, onSave, saving }) {
  const { t } = useLanguage();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('builder.dlg.saveVersionTitle')}</DialogTitle>
          <DialogDescription>{t('builder.dlg.saveVersionDesc')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">{t('builder.dlg.versionLabel')}</Label>
          <Input
            placeholder={t('builder.dlg.versionPlaceholder')}
            value={label}
            onChange={e => onLabelChange(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !saving && onSave()}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button onClick={onSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitBranch className="w-4 h-4" />}
            {t('builder.dlg.saveVersionTitle')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}