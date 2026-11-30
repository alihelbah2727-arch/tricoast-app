import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Plus, X, Save } from 'lucide-react';
import { ENVIRONMENTS, TEST_PRIORITIES, TEST_STATUSES, TEST_TYPES } from '@/lib/qaConfig';
import { useQASettings } from '@/lib/useQASettings';
import { useAllUsers } from '@/lib/useAllUsers';
import { useAuth } from '@/lib/AuthContext';
import { formatPersonName } from '@/lib/displayName';

function blankForm(defaults) {
  return {
    title: '',
    module: 'Other',
    priority: 'Medium',
    test_type: 'Manual',
    status: 'Draft',
    environment: defaults.defaultEnvironment,
    release: defaults.release,
    tester_email: '',
    description: '',
    preconditions: '',
    expected_result: '',
    automation_spec: '',
    tags: '',
    steps: [{ step: '', expected: '' }],
  };
}

export default function QATestCaseDialog({ open, onOpenChange, testCase, onSaved }) {
  const qa = useQASettings();
  const { data: users = [] } = useAllUsers();
  const [form, setForm] = useState(() => blankForm(qa));
  const [saving, setSaving] = useState(false);
  const isEdit = !!testCase;

  useEffect(() => {
    if (!open) return;
    if (testCase) {
      setForm({
        title: testCase.title || '',
        module: testCase.module || 'Other',
        priority: testCase.priority || 'Medium',
        test_type: testCase.test_type || 'Manual',
        status: testCase.status || 'Draft',
        environment: testCase.environment || qa.defaultEnvironment,
        release: testCase.release || qa.release,
        tester_email: testCase.tester_email || '',
        description: testCase.description || '',
        preconditions: testCase.preconditions || '',
        expected_result: testCase.expected_result || '',
        automation_spec: testCase.automation_spec || '',
        tags: (testCase.tags || []).join(', '),
        steps: (testCase.steps || []).length ? testCase.steps : [{ step: '', expected: '' }],
      });
    } else {
      setForm(blankForm(qa));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, testCase]);

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const setStep = (index, key, value) =>
    setForm((prev) => ({ ...prev, steps: prev.steps.map((row, i) => (i === index ? { ...row, [key]: value } : row)) }));
  const addStep = () => setForm((prev) => ({ ...prev, steps: prev.steps.concat([{ step: '', expected: '' }]) }));
  const removeStep = (index) => setForm((prev) => ({ ...prev, steps: prev.steps.filter((_, i) => i !== index) }));

  const staff = Array.isArray(users) ? users : [];

  // Shared auth state — no extra /me request when saving a test case.
  const { user } = useAuth();

  const handleSave = async () => {
    if (!form.title.trim()) {
      toast.error('Give the test case a title.');
      return;
    }
    setSaving(true);
    try {
      const tester = staff.find((u) => u.email === form.tester_email);
      const payload = {
        title: form.title.trim(),
        module: form.module,
        priority: form.priority,
        test_type: form.test_type,
        status: form.status,
        environment: form.environment,
        release: form.release,
        tester_email: form.tester_email,
        tester_name: tester?.full_name || '',
        description: form.description,
        preconditions: form.preconditions,
        expected_result: form.expected_result,
        automation_spec: form.automation_spec,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
        steps: form.steps.filter((row) => row.step.trim() || row.expected.trim()),
      };

      if (isEdit) {
        await base44.entities.QATestCase.update(testCase.id, payload);
        toast.success('Test case updated.');
        // Alert the right person about the edit (tester -> tech admin,
        // admin -> assigned tester). Best-effort: never blocks the save.
        try {
          await base44.functions.invoke('notifyQATestUpdate', { test_case_id: testCase.id });
        } catch (notifyError) {
          // silent — the case is already saved
        }
      } else {
        const total = await base44.entities.QATestCase.count({});
        const created = await base44.entities.QATestCase.create({
          ...payload,
          test_id: 'TC-' + String(total + 1).padStart(4, '0'),
          created_by_email: (user?.email || '').toLowerCase(),
          created_by_name: user?.full_name || '',
        });
        toast.success('Test case created.');
        // Notify the configured QA testers (Tamara Alasi & Jave) that a new
        // case has been assigned. A notification failure never undoes the
        // save above — the case is already persisted, so we only warn.
        try {
          const res = await base44.functions.invoke('notifyQATestAssignment', { test_case_id: created.id });
          if (res?.data?.sent === false) {
            toast.warning('Test case saved, but the assignment email was not sent: ' + (res?.data?.reason || 'unknown reason'));
          }
        } catch (notifyError) {
          toast.warning('Test case saved, but the assignment email could not be sent.');
        }
      }
      onOpenChange?.(false);
      onSaved?.();
    } catch (error) {
      toast.error('Could not save the test case.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit ${testCase?.test_id || 'test case'}` : 'New test case'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label htmlFor="qa-tc-title">Title</Label>
            <Input id="qa-tc-title" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="What does this test verify?" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <Label>Module</Label>
              <Select value={form.module} onValueChange={(v) => set('module', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{qa.modules.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Priority</Label>
              <Select value={form.priority} onValueChange={(v) => set('priority', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{TEST_PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => set('status', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{TEST_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Type</Label>
              <Select value={form.test_type} onValueChange={(v) => set('test_type', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{TEST_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Environment</Label>
              <Select value={form.environment} onValueChange={(v) => set('environment', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{ENVIRONMENTS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="qa-tc-release">Release</Label>
              <Input id="qa-tc-release" value={form.release} onChange={(e) => set('release', e.target.value)} placeholder="1.0.0" />
            </div>
          </div>

          <div>
            <Label>Assigned tester</Label>
            <Input
              list="qa-tc-testers"
              value={form.tester_email}
              onChange={(e) => set('tester_email', e.target.value)}
              placeholder="tester@tricoastrenos.com"
            />
            <datalist id="qa-tc-testers">
              {staff.map((u) => <option key={u.id} value={u.email}>{formatPersonName(u.full_name)}</option>)}
            </datalist>
          </div>

          {form.test_type === 'Automated' && (
            <div>
              <Label htmlFor="qa-tc-spec">Playwright spec file</Label>
              <Input
                id="qa-tc-spec"
                value={form.automation_spec}
                onChange={(e) => set('automation_spec', e.target.value)}
                placeholder="tests/e2e/quote-load.e2e.js"
              />
              <p className="mt-1 text-xs text-muted-foreground">Automated results imported for this spec attach themselves to this case.</p>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="qa-tc-pre">Preconditions</Label>
              <Textarea id="qa-tc-pre" rows={3} value={form.preconditions} onChange={(e) => set('preconditions', e.target.value)} />
            </div>
            <div>
              <Label htmlFor="qa-tc-desc">Description</Label>
              <Textarea id="qa-tc-desc" rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <Label>Steps</Label>
              <Button variant="outline" size="sm" onClick={addStep}>
                <Plus className="w-3.5 h-3.5 mr-1" /> Add step
              </Button>
            </div>
            <div className="mt-2 space-y-2">
              {form.steps.map((row, index) => (
                <div key={index} className="flex items-start gap-2 rounded-md border border-border bg-card p-2">
                  <span className="mt-1.5 shrink-0 text-xs font-medium text-muted-foreground">{index + 1}</span>
                  <div className="grid flex-1 gap-2 sm:grid-cols-2">
                    <Textarea
                      rows={2}
                      value={row.step}
                      onChange={(e) => setStep(index, 'step', e.target.value)}
                      placeholder="Action"
                      className="resize-y min-h-[44px]"
                    />
                    <Textarea
                      rows={2}
                      value={row.expected}
                      onChange={(e) => setStep(index, 'expected', e.target.value)}
                      placeholder="Expected result"
                      className="resize-y min-h-[44px]"
                    />
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => removeStep(index)} aria-label="Remove step" className="shrink-0">
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="qa-tc-expected">Overall expected result</Label>
              <Textarea id="qa-tc-expected" rows={2} value={form.expected_result} onChange={(e) => set('expected_result', e.target.value)} />
            </div>
            <div>
              <Label htmlFor="qa-tc-tags">Tags</Label>
              <Input id="qa-tc-tags" value={form.tags} onChange={(e) => set('tags', e.target.value)} placeholder="regression, smoke" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange?.(false)} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            {isEdit ? 'Save changes' : 'Create test case'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}