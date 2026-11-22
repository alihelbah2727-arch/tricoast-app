import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Save } from 'lucide-react';
import { ENVIRONMENTS } from '@/lib/qaConfig';
import { useQASettings } from '@/lib/useQASettings';
import { errorMessage } from '@/lib/releaseGate';

/** Opens a release for gating, or edits the build details of one already gated. */
export default function QAReleaseDialog({ open, onOpenChange, release, onSaved }) {
  const qa = useQASettings();
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const isEdit = !!release;

  useEffect(() => {
    if (!open) return;
    setForm({
      version: release?.version || qa.release || '',
      build: release?.build || qa.appVersion || '',
      environment: release?.environment || qa.defaultEnvironment || 'Staging',
      repo: release?.repo || 'tritech647/Tricoast-Os',
      branch: release?.branch || 'main',
      notes: release?.notes || '',
    });
  }, [open, release, qa.release, qa.appVersion, qa.defaultEnvironment]);

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    if (!form.version.trim()) {
      toast.error('Give the release a version.');
      return;
    }
    setSaving(true);
    try {
      await base44.functions.invoke(
        'decideRelease',
        Object.assign({ action: 'save_release' }, release?.id ? { release_id: release.id } : {}, form)
      );
      toast.success(isEdit ? 'Release updated.' : 'Release opened for gating.');
      onOpenChange?.(false);
      onSaved?.();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save the release.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Release ' + release.version : 'Open a release for gating'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="qa-rel-version">Version</Label>
              <Input
                id="qa-rel-version"
                list="qa-rel-versions"
                value={form.version || ''}
                onChange={(event) => set('version', event.target.value)}
                disabled={isEdit}
                placeholder="1.0.0"
              />
              <datalist id="qa-rel-versions">
                {qa.releases.map((value) => <option key={value} value={value} />)}
              </datalist>
              <p className="mt-1 text-xs text-muted-foreground">
                {isEdit
                  ? 'The version a release is gated against is fixed — open a new release instead.'
                  : 'Test cases, runs and bugs carrying this release (or none) are evaluated against it.'}
              </p>
            </div>
            <div>
              <Label htmlFor="qa-rel-build">Build</Label>
              <Input id="qa-rel-build" value={form.build || ''} onChange={(event) => set('build', event.target.value)} placeholder="Build 42" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Environment</Label>
              <Select value={form.environment || 'Staging'} onValueChange={(value) => set('environment', value)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{ENVIRONMENTS.map((env) => <SelectItem key={env} value={env}>{env}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="qa-rel-repo">GitHub repo</Label>
              <Input id="qa-rel-repo" value={form.repo || ''} onChange={(event) => set('repo', event.target.value)} placeholder="owner/repo" />
            </div>
            <div>
              <Label htmlFor="qa-rel-branch">Branch</Label>
              <Input id="qa-rel-branch" value={form.branch || ''} onChange={(event) => set('branch', event.target.value)} placeholder="main" />
            </div>
          </div>

          <div>
            <Label htmlFor="qa-rel-notes">Release notes</Label>
            <Textarea id="qa-rel-notes" rows={3} value={form.notes || ''} onChange={(event) => set('notes', event.target.value)} placeholder="What is in this build" />
          </div>

          <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Approving a release records the QA sign-off against the linked commit. It never deploys or publishes the application, and the
            approval is withdrawn automatically if the branch moves afterwards.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange?.(false)} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {isEdit ? 'Save release' : 'Open release'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}