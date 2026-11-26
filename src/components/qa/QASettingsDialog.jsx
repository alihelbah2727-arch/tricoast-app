import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Save } from 'lucide-react';
import { DEFAULT_MODULES, ENVIRONMENTS } from '@/lib/qaConfig';
import { APP_VERSION } from '@/lib/appVersion';
import { useAuth } from '@/lib/AuthContext';

function toList(value) {
  return String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export default function QASettingsDialog({ open, onOpenChange, settings, record, onSaved }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      release: settings.release || APP_VERSION,
      app_version: settings.app_version || APP_VERSION,
      releases: (settings.releases || []).join(', '),
      modules: (settings.modules || []).join(', '),
      default_environment: settings.default_environment || 'Staging',
      staging_url: settings.staging_url || '',
      production_url: settings.production_url || '',
      it_manager_emails: (settings.it_manager_emails || []).join(', '),
      notify_critical: settings.notify_critical !== false,
      notify_retest: settings.notify_retest !== false,
    });
  }, [open, settings]);

  // Shared auth state — saving QA settings costs no extra /me request.
  const { user } = useAuth();

  // The IT Manager addresses carry a field-level read rule: only an admin or
  // the record's creator ever receives them, so nobody else is shown the field.
  const canSeeItManagers = !!user && (
    user.role === 'admin' || (!!record?.created_by_id && record.created_by_id === user.id)
  );

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        release: form.release.trim(),
        app_version: form.app_version.trim(),
        releases: toList(form.releases),
        modules: toList(form.modules).length ? toList(form.modules) : DEFAULT_MODULES,
        default_environment: form.default_environment,
        staging_url: form.staging_url.trim(),
        production_url: form.production_url.trim(),
        notify_critical: !!form.notify_critical,
        notify_retest: !!form.notify_retest,
        updated_by_email: (user?.email || '').toLowerCase(),
        updated_at: new Date().toISOString(),
      };
      // A caller who cannot see the IT Manager list must never blank it, so the
      // field is only part of the save when it was actually shown.
      if (canSeeItManagers) {
        payload.it_manager_emails = toList(form.it_manager_emails).map((email) => email.toLowerCase());
      }
      if (record?.id) await base44.entities.QASettings.update(record.id, payload);
      else await base44.entities.QASettings.create(payload);
      toast.success('QA settings saved.');
      await queryClient.invalidateQueries({ queryKey: ['qa-settings'] });
      onOpenChange?.(false);
      onSaved?.();
    } catch (error) {
      toast.error('Could not save the QA settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>QA settings</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="qa-set-release">Release under test</Label>
              <Input id="qa-set-release" value={form.release || ''} onChange={(e) => set('release', e.target.value)} placeholder="1.0.0" />
            </div>
            <div>
              <Label htmlFor="qa-set-version">App version on reports</Label>
              <Input id="qa-set-version" value={form.app_version || ''} onChange={(e) => set('app_version', e.target.value)} placeholder={APP_VERSION} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="qa-set-default-env">Default environment</Label>
              <Select value={form.default_environment || 'Staging'} onValueChange={(v) => set('default_environment', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{ENVIRONMENTS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="qa-set-releases">Releases (comma separated)</Label>
              <Input id="qa-set-releases" value={form.releases || ''} onChange={(e) => set('releases', e.target.value)} placeholder="1.0.0, 1.1.0" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="qa-set-staging">Staging URL</Label>
              <Input id="qa-set-staging" value={form.staging_url || ''} onChange={(e) => set('staging_url', e.target.value)} placeholder="https://staging.example.com" />
            </div>
            <div>
              <Label htmlFor="qa-set-prod">Production URL</Label>
              <Input id="qa-set-prod" value={form.production_url || ''} onChange={(e) => set('production_url', e.target.value)} placeholder="https://tricoast-os.base44.app" />
            </div>
          </div>

          <div>
            <Label htmlFor="qa-set-modules">Modules (comma separated)</Label>
            <Textarea id="qa-set-modules" rows={3} value={form.modules || ''} onChange={(e) => set('modules', e.target.value)} placeholder={DEFAULT_MODULES.join(', ')} />
          </div>

          {canSeeItManagers && (
            <div>
              <Label htmlFor="qa-set-it">IT Manager emails</Label>
              <Input id="qa-set-it" value={form.it_manager_emails || ''} onChange={(e) => set('it_manager_emails', e.target.value)} placeholder="itmanager@tricoastrenos.com" />
              <p className="mt-1 text-xs text-muted-foreground">
                Critical bugs alert these addresses. Leave empty to alert every admin user instead.
              </p>
            </div>
          )}

          <div className="space-y-3 rounded-lg border border-border p-3">
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm text-foreground">Alert on Critical bugs</span>
              <Switch checked={!!form.notify_critical} onCheckedChange={(v) => set('notify_critical', v)} />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="text-sm text-foreground">Notify when a fix is ready for retest</span>
              <Switch checked={!!form.notify_retest} onCheckedChange={(v) => set('notify_retest', v)} />
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange?.(false)} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            Save settings
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}