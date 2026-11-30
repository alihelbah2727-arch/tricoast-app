import React, { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Upload, X, Image as ImageIcon } from 'lucide-react';
import { BUG_SEVERITIES, ENVIRONMENTS } from '@/lib/qaConfig';
import { useQASettings } from '@/lib/useQASettings';
import { useAllUsers } from '@/lib/useAllUsers';
import { useAuth } from '@/lib/AuthContext';
import SignedImage from '@/components/qa/SignedImage';
import { formatPersonName } from '@/lib/displayName';

function emptyForm(context, defaults) {
  return {
    title: '',
    description: '',
    severity: 'Medium',
    module: context?.module || 'Other',
    environment: context?.environment || defaults.defaultEnvironment,
    release: context?.release || defaults.release,
    page_path: context?.page_path || '',
    page_label: context?.page_label || '',
    reproduction_steps: '',
    expected_behavior: '',
    actual_behavior: '',
    assigned_developer_email: '',
    assigned_developer_name: '',
    assigned_tester_email: context?.reporter_email || '',
    assigned_tester_name: context?.reporter_name || '',
    screenshots: [],
  };
}

/**
 * Single form used for both the quick "Report Bug" action on any page and the
 * full bug record in the Bug Tracker. In quick-report mode the page, module,
 * user role and app version are already captured in `context`.
 */
export default function QABugFormDialog({ open, onOpenChange, bug, context, onSaved }) {
  const qa = useQASettings();
  const { data: users = [] } = useAllUsers();
  const [form, setForm] = useState(() => emptyForm(context, qa));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const isEdit = !!bug;

  useEffect(() => {
    if (!open) return;
    if (bug) {
      setForm({
        title: bug.title || '',
        description: bug.description || '',
        severity: bug.severity || 'Medium',
        module: bug.module || 'Other',
        environment: bug.environment || qa.defaultEnvironment,
        release: bug.release || qa.release,
        page_path: bug.page_path || '',
        page_label: bug.page_label || '',
        reproduction_steps: bug.reproduction_steps || '',
        expected_behavior: bug.expected_behavior || '',
        actual_behavior: bug.actual_behavior || '',
        assigned_developer_email: bug.assigned_developer_email || '',
        assigned_developer_name: bug.assigned_developer_name || '',
        assigned_tester_email: bug.assigned_tester_email || '',
        assigned_tester_name: bug.assigned_tester_name || '',
        screenshots: bug.screenshots || [],
      });
    } else {
      setForm(emptyForm(context, qa));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bug]);

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const staffOptions = useMemo(
    () => (Array.isArray(users) ? users.filter((u) => u?.email).slice(0, 300) : []),
    [users]
  );

  const handleFiles = async (files) => {
    const list = Array.from(files || []).slice(0, 5);
    if (!list.length) return;
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of list) {
        const res = await base44.integrations.Core.UploadPrivateFile({ file });
        const uri = res?.file_uri || res?.data?.file_uri;
        if (uri) uploaded.push({ name: file.name, file_uri: uri, uploaded_at: new Date().toISOString() });
      }
      if (uploaded.length) setForm((prev) => ({ ...prev, screenshots: [...prev.screenshots, ...uploaded] }));
      else toast.error('Those files could not be stored.');
    } catch (error) {
      toast.error('Could not upload that screenshot.');
    } finally {
      setUploading(false);
    }
  };

  const removeScreenshot = (fileUri) => {
    setForm((prev) => ({ ...prev, screenshots: prev.screenshots.filter((shot) => shot.file_uri !== fileUri) }));
  };

  // Shared auth state — reporting a bug no longer costs its own /me request.
  const { user } = useAuth();

  const handleSubmit = async () => {
    if (!form.title.trim()) {
      toast.error('Give the bug a short title.');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const actorEmail = (user?.email || '').toLowerCase();
      const actorName = user?.full_name || user?.email || '';
      const devMatch = staffOptions.find((u) => u.email === form.assigned_developer_email);

      const payload = {
        ...form,
        title: form.title.trim(),
        assigned_developer_name: devMatch?.full_name || form.assigned_developer_email || '',
      };

      if (isEdit) {
        const activity = (bug.activity || []).concat([
          { at: now, by: actorEmail, by_name: actorName, action: 'Bug details updated' },
        ]);
        await base44.entities.QABug.update(bug.id, { ...payload, activity });
        toast.success('Bug updated.');
      } else {
        const total = await base44.entities.QABug.count({});
        const bugId = 'BUG-' + String(total + 1).padStart(4, '0');
        const activity = [
          { at: now, by: actorEmail, by_name: actorName, action: 'Bug reported', detail: form.page_path || '' },
        ];
        const created = await base44.entities.QABug.create({
          ...payload,
          bug_id: bugId,
          status: 'Open',
          reported_by_email: actorEmail,
          reported_by_name: actorName,
          user_role: context?.user_role || user?.role || '',
          app_version: context?.app_version || qa.appVersion,
          browser_info: context?.browser_info || (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
          viewport: context?.viewport || (typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : ''),
          assigned_tester_email: form.assigned_tester_email || actorEmail,
          assigned_tester_name: form.assigned_tester_name || actorName,
          activity,
        });
        toast.success(`${bugId} logged.`);
        if (form.severity === 'Critical') {
          try {
            const res = await base44.functions.invoke('notifyQABug', { bug_id: created.id, kind: 'critical' });
            const payloadRes = res?.data || {};
            if (payloadRes.sent) toast.info('IT Manager alerted about this critical bug.');
            else if (payloadRes.reason) toast.info('Alert not sent: ' + payloadRes.reason);
          } catch (error) {
            toast.error('The bug was saved but the IT Manager alert could not be sent.');
          }
        }
      }

      onOpenChange?.(false);
      onSaved?.();
    } catch (error) {
      toast.error('Could not save the bug. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit ${bug?.bug_id || 'bug'}` : 'Report a bug'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label htmlFor="qa-bug-title">Title</Label>
            <Input
              id="qa-bug-title"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
              placeholder="Short summary of what goes wrong"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Severity</Label>
              <Select value={form.severity} onValueChange={(v) => set('severity', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BUG_SEVERITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Module</Label>
              <Select value={form.module} onValueChange={(v) => set('module', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {qa.modules.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Environment</Label>
              <Select value={form.environment} onValueChange={(v) => set('environment', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ENVIRONMENTS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="qa-bug-release">Release</Label>
              <Input id="qa-bug-release" value={form.release} onChange={(e) => set('release', e.target.value)} placeholder="1.0.0" />
            </div>
          </div>

          <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Captured automatically:</span>{' '}
            {form.page_label || 'Page'} ({form.page_path || '/'}) · role {(context?.user_role || 'unknown')} · v
            {(context?.app_version || qa.appVersion)}
          </div>

          <div>
            <Label htmlFor="qa-bug-description">What happens</Label>
            <Textarea
              id="qa-bug-description"
              rows={3}
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              placeholder="Describe the problem in your own words"
            />
          </div>

          <div>
            <Label htmlFor="qa-bug-steps">Steps to reproduce</Label>
            <Textarea
              id="qa-bug-steps"
              rows={4}
              value={form.reproduction_steps}
              onChange={(e) => set('reproduction_steps', e.target.value)}
              placeholder={'1. Open…\n2. Click…\n3. See…'}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="qa-bug-expected">Expected</Label>
              <Textarea id="qa-bug-expected" rows={2} value={form.expected_behavior} onChange={(e) => set('expected_behavior', e.target.value)} />
            </div>
            <div>
              <Label htmlFor="qa-bug-actual">Actual</Label>
              <Textarea id="qa-bug-actual" rows={2} value={form.actual_behavior} onChange={(e) => set('actual_behavior', e.target.value)} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Assign to developer</Label>
              <Input
                list="qa-staff-emails"
                value={form.assigned_developer_email}
                onChange={(e) => set('assigned_developer_email', e.target.value)}
                placeholder="developer@tricoastrenos.com"
              />
            </div>
            <div>
              <Label>Assign tester for retest</Label>
              <Input
                list="qa-staff-emails"
                value={form.assigned_tester_email}
                onChange={(e) => set('assigned_tester_email', e.target.value)}
                placeholder="tester@tricoastrenos.com"
              />
            </div>
            <datalist id="qa-staff-emails">
              {staffOptions.map((u) => <option key={u.id} value={u.email}>{formatPersonName(u.full_name)}</option>)}
            </datalist>
          </div>

          <div>
            <Label>Screenshots</Label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {form.screenshots.map((shot) => (
                <div key={shot.file_uri} className="relative">
                  <SignedImage fileUri={shot.file_uri} className="h-20 w-20 rounded-lg border border-border" />
                  <button
                    type="button"
                    onClick={() => removeScreenshot(shot.file_uri)}
                    className="absolute -top-1.5 -right-1.5 rounded-full bg-foreground text-background p-0.5"
                    aria-label="Remove screenshot"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-muted-foreground hover:bg-muted/40">
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span className="text-[10px]">{uploading ? 'Uploading' : 'Add'}</span>
                <input type="file" accept="image/*" multiple className="hidden" disabled={uploading} onChange={(e) => handleFiles(e.target.files)} />
              </label>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Screenshots upload to private storage (stored privately) and open through a secure link.</p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange?.(false)} disabled={saving}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving || uploading}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ImageIcon className="w-4 h-4 mr-2" />}
            {isEdit ? 'Save changes' : 'Submit bug'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}