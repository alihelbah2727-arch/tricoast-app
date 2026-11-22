import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PhoneCall, Save, Plus, Trash2, Loader2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import StoreSelector from '@/components/ai-calling/StoreSelector';

const DAYS = [
  { v: 'mon', l: 'Mon' }, { v: 'tue', l: 'Tue' }, { v: 'wed', l: 'Wed' },
  { v: 'thu', l: 'Thu' }, { v: 'fri', l: 'Fri' }, { v: 'sat', l: 'Sat' }, { v: 'sun', l: 'Sun' },
];

const LEAD_TYPES = [
  'All', '3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build',
  'Full Kitchen Renovation', 'Home Renos', 'Tub to Shower Conversion', 'Tile Install',
];

const DEFAULT_QUESTIONS = [
  'What type of project are you considering?',
  'Which rooms or areas are involved?',
  'What is the property address or postal code?',
  'Do you own the property or have authority to approve the work?',
  'Is the property a house, condo, rental, or commercial space?',
  'For condos, has the customer reviewed strata or condominium requirements?',
  'What is the customer’s preferred project timeline?',
  'Does the customer have an approximate budget range?',
  'Has the customer received other estimates?',
  'Are drawings, permits, engineering, or design services expected?',
  'What days and times work best for a consultation or site visit?',
  'Is there anything important the consultant should know before contacting them?',
];

const emptySettings = {
  automatic_calling_enabled: false,
  calling_days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  calling_hours_start: '09:00',
  calling_hours_end: '20:00',
  default_timezone: 'America/Toronto',
  max_attempts: 3,
  retry_interval_hours: 24,
  voicemail_on_attempts: [2],
  live_transfer_enabled: false,
  live_transfer_hours_start: '09:00',
  live_transfer_hours_end: '17:00',
  recording_enabled: true,
  auto_book_appointments: false,
  escalation_contact_emails: [],
  vapi_assistant_id: '',
  vapi_phone_number_id: '',
};

export default function AICallingSettings() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptySettings);
  const [questions, setQuestions] = useState([]);
  const [newEmail, setNewEmail] = useState('');

  const { data: settingsRow = [] } = useQuery({
    queryKey: ['aiCallingSettings'],
    queryFn: () => base44.entities.AICallingSettings.list('-updated_date', 1),
  });
  const { data: questionRows = [] } = useQuery({
    queryKey: ['aiQuestions'],
    queryFn: () => base44.entities.AIQualificationQuestion.list('sort_order', 500),
  });

  useEffect(() => {
    if (settingsRow[0]) setForm({ ...emptySettings, ...settingsRow[0] });
  }, [settingsRow]);

  useEffect(() => {
    if (questionRows.length) {
      setQuestions(questionRows.map((q) => ({
        id: q.id, lead_type: q.lead_type, question_text: q.question_text,
        question_key: q.question_key, required: q.required, sort_order: q.sort_order, is_active: q.is_active,
      })));
    }
  }, [questionRows]);

  const save = useMutation({
    mutationFn: async () => {
      // Store selection is managed on the AI Calling page — never overwrite it from here.
      const { store_filter_enabled, allowed_store_numbers, ...rest } = form;
      return base44.functions.invoke('saveAICallingSettings', { settings: rest, questions });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['aiCallingSettings'] });
      queryClient.invalidateQueries({ queryKey: ['aiQuestions'] });
      toast.success('AI Calling settings saved');
    },
    onError: (e) => toast.error('Save failed: ' + (e.message || 'error')),
  });

  const upd = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const toggleDay = (d) => {
    const cur = new Set(form.calling_days);
    cur.has(d) ? cur.delete(d) : cur.add(d);
    upd('calling_days', Array.from(cur));
  };

  const addQuestion = () => setQuestions((p) => [...p, {
    lead_type: 'All', question_text: '', question_key: `q${p.length}`, required: 'required', is_active: true,
  }]);
  const removeQuestion = (i) => setQuestions((p) => p.filter((_, idx) => idx !== i));
  const updQ = (i, k, v) => setQuestions((p) => p.map((q, idx) => idx === i ? { ...q, [k]: v } : q));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10"><PhoneCall className="w-5 h-5 text-primary" /></div>
          <div>
            <h2 className="text-lg font-semibold">AI Lead Calling</h2>
            <p className="text-sm text-muted-foreground">Vapi-powered lead qualification calls</p>
          </div>
        </div>
        <Button onClick={() => save.mutate()} disabled={save.isPending} className="gap-2">
          {save.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save
        </Button>
      </div>

      <Card className="p-5 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold">Automatic Calling</p>
            <p className="text-xs text-muted-foreground">Enqueue new eligible leads automatically</p>
          </div>
          <Switch checked={form.automatic_calling_enabled} onCheckedChange={(v) => upd('automatic_calling_enabled', v)} />
        </div>

        {/* Saves on its own (separate Save button) — choose which stores' leads get automatic calls. */}
        <StoreSelector defaultOpen className="" />

        <div>
          <Label className="text-xs">Allowed calling days</Label>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {DAYS.map((d) => (
              <button key={d.v} onClick={() => toggleDay(d.v)}
                className={`px-2.5 py-1 rounded-md text-xs border ${form.calling_days.includes(d.v) ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border'}`}>
                {d.l}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <Label className="text-xs">Call window start</Label>
            <Input value={form.calling_hours_start} onChange={(e) => upd('calling_hours_start', e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Call window end</Label>
            <Input value={form.calling_hours_end} onChange={(e) => upd('calling_hours_end', e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Default timezone</Label>
            <Input value={form.default_timezone} onChange={(e) => upd('default_timezone', e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Max attempts</Label>
            <Input type="number" value={form.max_attempts} onChange={(e) => upd('max_attempts', Number(e.target.value))} />
          </div>
          <div>
            <Label className="text-xs">Retry interval (hrs)</Label>
            <Input type="number" value={form.retry_interval_hours} onChange={(e) => upd('retry_interval_hours', Number(e.target.value))} />
          </div>
          <div>
            <Label className="text-xs">Voicemail on attempts</Label>
            <Input value={(form.voicemail_on_attempts || []).join(',')} onChange={(e) => upd('voicemail_on_attempts', e.target.value.split(',').map((x) => Number(x.trim())).filter(Boolean))} />
          </div>
          <div>
            <Label className="text-xs">Transfer hours start</Label>
            <Input value={form.live_transfer_hours_start} onChange={(e) => upd('live_transfer_hours_start', e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Transfer hours end</Label>
            <Input value={form.live_transfer_hours_end} onChange={(e) => upd('live_transfer_hours_end', e.target.value)} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2">
            <Switch checked={form.live_transfer_enabled} onCheckedChange={(v) => upd('live_transfer_enabled', v)} />
            <Label className="text-xs">Live transfer enabled</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={form.recording_enabled} onCheckedChange={(v) => upd('recording_enabled', v)} />
            <Label className="text-xs">Call recording</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={form.auto_book_appointments} onCheckedChange={(v) => upd('auto_book_appointments', v)} />
            <Label className="text-xs">Auto-book appointments</Label>
          </div>
        </div>
      </Card>

      <Card className="p-5 space-y-3">
        <p className="text-sm font-semibold">Vapi configuration</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Assistant ID (override)</Label>
            <Input value={form.vapi_assistant_id} onChange={(e) => upd('vapi_assistant_id', e.target.value)} placeholder="uses secret if blank" />
          </div>
          <div>
            <Label className="text-xs">Phone Number ID (override)</Label>
            <Input value={form.vapi_phone_number_id} onChange={(e) => upd('vapi_phone_number_id', e.target.value)} placeholder="uses secret if blank" />
          </div>
        </div>
        <div className="rounded-md bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <div>
            Webhook URL: <code className="font-mono">https://tricoast-os.base44.app/functions/receiveVapiCallWebhook</code>.
            Set VAPI_API_KEY, VAPI_ASSISTANT_ID, VAPI_PHONE_NUMBER_ID, VAPI_WEBHOOK_SECRET, APP_BASE_URL in the Secrets dashboard.
          </div>
        </div>
      </Card>

      <Card className="p-5 space-y-3">
        <p className="text-sm font-semibold">Escalation contacts</p>
        <div className="flex gap-2">
          <Input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="admin@email.com" />
          <Button variant="outline" size="sm" onClick={() => { if (newEmail.trim()) { upd('escalation_contact_emails', [...(form.escalation_contact_emails || []), newEmail.trim()]); setNewEmail(''); } }}>Add</Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(form.escalation_contact_emails || []).map((e, i) => (
            <span key={i} className="inline-flex items-center gap-1 bg-muted px-2 py-1 rounded-md text-xs">
              {e}
              <button onClick={() => upd('escalation_contact_emails', form.escalation_contact_emails.filter((_, idx) => idx !== i))}>
                <Trash2 className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      </Card>

      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">Qualification questions</p>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={addQuestion}><Plus className="w-3.5 h-3.5" /> Add</Button>
        </div>
        <div className="space-y-2">
          {questions.map((q, i) => (
            <div key={i} className="flex flex-col gap-2 p-3 rounded-md border">
              <div className="flex gap-2">
                <Select value={q.lead_type} onValueChange={(v) => updQ(i, 'lead_type', v)}>
                  <SelectTrigger className="w-40 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>{LEAD_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
                <Input value={q.question_text} onChange={(e) => updQ(i, 'question_text', e.target.value)} placeholder="Question text" className="flex-1 text-sm" />
                <Select value={q.required} onValueChange={(v) => updQ(i, 'required', v)}>
                  <SelectTrigger className="w-28 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="required">Required</SelectItem>
                    <SelectItem value="optional">Optional</SelectItem>
                    <SelectItem value="conditional">Conditional</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => removeQuestion(i)}><Trash2 className="w-3.5 h-3.5 text-destructive" /></Button>
              </div>
            </div>
          ))}
          {questions.length === 0 && (
            <Button variant="outline" size="sm" className="gap-1.5 w-full" onClick={() => setQuestions(DEFAULT_QUESTIONS.map((t, i) => ({ lead_type: 'All', question_text: t, question_key: `q${i}`, required: 'required', is_active: true })))}>
              <Plus className="w-3.5 h-3.5" /> Load default questions
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}