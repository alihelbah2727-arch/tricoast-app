import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from '@/components/ui/select';
import {
  ArrowLeft, Sparkles, Mic, Users, Clock, MapPin, Video, Phone, ListChecks,
  CheckCircle2, Circle, FileText, Upload, Loader2, Calendar, Link2, AlertTriangle,
} from 'lucide-react';

const PROVIDERS = [
  { value: 'in_person', label: 'In person', icon: MapPin },
  { value: 'phone', label: 'Phone', icon: Phone },
  { value: 'google_meet', label: 'Google Meet', icon: Video },
  { value: 'zoom', label: 'Zoom', icon: Video },
  { value: 'teams', label: 'Microsoft Teams', icon: Video },
  { value: 'other', label: 'Other', icon: Video },
];

function fmtWhen(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export default function MeetAIDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [meeting, setMeeting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [processing, setProcessing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingField, setSavingField] = useState(null);
  const [convertingIdx, setConvertingIdx] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const m = await base44.entities.Meeting.get(id);
      setMeeting(m);
      if (m?.transcript && !transcript) setTranscript(m.transcript);
    } catch (e) {
      toast.error('Meeting not found');
      navigate('/meet');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [id]);

  if (loading) return <div className="p-8 text-center text-sm text-muted-foreground">Loading meeting…</div>;
  if (!meeting) return null;

  const patch = async (updates, field) => {
    setSavingField(field);
    try {
      const updated = await base44.entities.Meeting.update(meeting.id, updates);
      setMeeting(updated);
    } catch (e) {
      toast.error('Failed to save');
    } finally {
      setSavingField(null);
    }
  };

  const handleProcess = async () => {
    if (!transcript.trim()) { toast.error('Add a transcript first'); return; }
    setProcessing(true);
    try {
      const res = await base44.functions.invoke('processMeetingTranscript', {
        meeting_id: meeting.id,
        transcript: transcript.trim(),
      });
      const data = res?.data || res;
      if (data?.error) throw new Error(data.error);
      setMeeting(data.meeting || { ...meeting, ...data });
      toast.success('AI summary generated');
    } catch (e) {
      toast.error('AI processing failed: ' + (e?.message || 'Unknown error'));
    } finally {
      setProcessing(false);
    }
  };

  const handleAudioUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const up = await base44.integrations.Core.UploadFile({ file });
      const url = up?.data?.file_url || up?.file_url;
      const tr = await base44.integrations.Core.TranscribeAudio({ audio_url: url });
      const text = tr?.data || tr;
      setTranscript(typeof text === 'string' ? text : JSON.stringify(text));
      toast.success('Audio transcribed');
    } catch (e) {
      toast.error('Transcription failed: ' + (e?.message || 'Unknown error'));
    } finally {
      setUploading(false);
    }
  };

  const convertActionToTask = async (idx) => {
    const item = meeting.action_items[idx];
    if (!item || item.converted_task_id) return;
    setConvertingIdx(idx);
    try {
      const task = await base44.entities.Task.create({
        title: item.text,
        description: `From meeting: ${meeting.title}`,
        due_date: item.due_date || null,
        status: 'pending',
        priority: 'medium',
        assignee_name: item.assignee || '',
        source: 'meeting_ai',
        meeting_id: meeting.id,
        meeting_title: meeting.title,
      });
      const newItems = meeting.action_items.map((a, i) => i === idx ? { ...a, converted_task_id: task.id } : a);
      const updated = await base44.entities.Meeting.update(meeting.id, { action_items: newItems });
      setMeeting(updated);
      toast.success('Action item converted to Task');
    } catch (e) {
      toast.error('Failed to convert: ' + (e?.message || 'Unknown error'));
    } finally {
      setConvertingIdx(null);
    }
  };

  const toggleActionDone = async (idx) => {
    const newItems = meeting.action_items.map((a, i) => i === idx ? { ...a, completed: !a.completed } : a);
    const updated = await base44.entities.Meeting.update(meeting.id, { action_items: newItems });
    setMeeting(updated);
  };

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto space-y-6">
      <Link to="/meet" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" /> Meet AI
      </Link>

      {/* Header */}
      <Card className="p-5 space-y-4">
        <input
          className="text-xl font-bold w-full bg-transparent outline-none focus:border-b focus:border-primary pb-1"
          defaultValue={meeting.title}
          onBlur={(e) => { if (e.target.value !== meeting.title) patch({ title: e.target.value }, 'title'); }}
        />
        <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5"><Clock className="w-4 h-4" /> {fmtWhen(meeting.start_time)}</span>
          {meeting.duration_minutes ? <span>{meeting.duration_minutes} min</span> : null}
          {meeting.participants?.length ? (
            <span className="flex items-center gap-1.5"><Users className="w-4 h-4" /> {meeting.participants.join(', ')}</span>
          ) : null}
        </div>

        <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t">
          <div className="space-y-1.5">
            <Label className="text-xs">Provider</Label>
            <Select value={meeting.provider} onValueChange={(v) => patch({ provider: v }, 'provider')}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {PROVIDERS.map(p => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Meeting link / location</Label>
            <Input
              defaultValue={meeting.meeting_link || meeting.location || ''}
              placeholder="Add link or address"
              onBlur={(e) => {
                const v = e.target.value;
                if (meeting.provider === 'in_person' || meeting.provider === 'phone') {
                  if (v !== (meeting.location || '')) patch({ location: v }, 'location');
                } else if (v !== (meeting.meeting_link || '')) patch({ meeting_link: v }, 'link');
              }}
            />
          </div>
        </div>

        {/* AI Notetaker */}
        <div className="flex items-center justify-between rounded-lg bg-muted/50 p-3">
          <div className="flex items-center gap-2">
            <Mic className="w-4 h-4 text-primary" />
            <div>
              <div className="text-sm font-medium">AI Notetaker</div>
              <div className="text-xs text-muted-foreground">
                {meeting.notetaker_enabled
                  ? 'Meet AI will join, identify itself, and ask for consent before recording.'
                  : 'Off — no recording or transcription.'}
              </div>
            </div>
          </div>
          <Switch
            checked={!!meeting.notetaker_enabled}
            onCheckedChange={(v) => patch({ notetaker_enabled: v, notetaker_consent: v ? 'pending' : 'pending' }, 'notetaker')}
          />
        </div>
        {meeting.notetaker_enabled && (
          <div className="flex items-center gap-2 text-xs text-amber-600 bg-amber-50 dark:bg-amber-500/10 p-2 rounded-md">
            <AlertTriangle className="w-3.5 h-3.5" />
            Meet AI identifies itself at the start and records only after participants consent.
          </div>
        )}
      </Card>

      {/* Transcript */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold"><FileText className="w-4 h-4 text-primary" /> Transcript</div>
          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer hover:text-foreground">
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            {uploading ? 'Transcribing…' : 'Upload audio'}
            <input
              type="file"
              accept="audio/*,ogg,oga,mp3,wav,webm,m4a,mp4,mpeg,mpga,flac"
              className="hidden"
              onChange={(e) => handleAudioUpload(e.target.files?.[0])}
              disabled={uploading}
            />
          </label>
        </div>
        <Textarea
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Paste a transcript here, or upload an audio file to transcribe automatically."
          rows={6}
        />
        <div className="flex justify-end">
          <Button onClick={handleProcess} disabled={processing || !transcript.trim()}>
            {processing ? <><Loader2 className="w-4 h-4 animate-spin" /> Generating summary…</> : <><Sparkles className="w-4 h-4" /> Generate AI Summary</>}
          </Button>
        </div>
      </Card>

      {/* AI Output */}
      {meeting.ai_processed && (
        <div className="space-y-4">
          {meeting.summary && (
            <Card className="p-5">
              <div className="flex items-center gap-2 text-sm font-semibold mb-2"><Sparkles className="w-4 h-4 text-primary" /> Summary</div>
              <p className="text-sm whitespace-pre-wrap">{meeting.summary}</p>
            </Card>
          )}

          {meeting.key_points?.length > 0 && (
            <Card className="p-5">
              <div className="text-sm font-semibold mb-2">Key Discussion Points</div>
              <ul className="space-y-1.5 text-sm">
                {meeting.key_points.map((p, i) => <li key={i} className="flex gap-2"><span className="text-primary">•</span>{p}</li>)}
              </ul>
            </Card>
          )}

          {meeting.decisions?.length > 0 && (
            <Card className="p-5">
              <div className="text-sm font-semibold mb-2">Decisions</div>
              <ul className="space-y-1.5 text-sm">
                {meeting.decisions.map((d, i) => <li key={i} className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />{d}</li>)}
              </ul>
            </Card>
          )}

          {meeting.action_items?.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center gap-2 text-sm font-semibold mb-3"><ListChecks className="w-4 h-4 text-primary" /> Action Items → Tasks</div>
              <div className="space-y-2">
                {meeting.action_items.map((a, i) => (
                  <div key={i} className="flex items-start gap-2 rounded-lg border p-3">
                    <button onClick={() => toggleActionDone(i)} className="mt-0.5">
                      {a.completed ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Circle className="w-4 h-4 text-muted-foreground" />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className={`text-sm ${a.completed ? 'line-through text-muted-foreground' : ''}`}>{a.text}</div>
                      <div className="text-xs text-muted-foreground flex gap-3 mt-0.5 flex-wrap">
                        {a.assignee && <span>{a.assignee}</span>}
                        {a.due_date && <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {a.due_date}</span>}
                        {a.converted_task_id && <Badge variant="secondary" className="gap-1"><Link2 className="w-3 h-3" /> Task</Badge>}
                      </div>
                    </div>
                    {!a.converted_task_id && (
                      <Button size="sm" variant="outline" onClick={() => convertActionToTask(i)} disabled={convertingIdx === i}>
                        {convertingIdx === i ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'To Task'}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {meeting.follow_ups?.length > 0 && (
            <Card className="p-5">
              <div className="text-sm font-semibold mb-2">Follow-ups</div>
              <ul className="space-y-1.5 text-sm">
                {meeting.follow_ups.map((f, i) => <li key={i} className="flex gap-2"><Clock className="w-4 h-4 text-amber-500 shrink-0" />{f}</li>)}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}