import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Sparkles, CalendarPlus, Video, Phone, MapPin, Users, Clock, ArrowRight, ListChecks, Mic } from 'lucide-react';

const PROVIDER_ICON = {
  in_person: MapPin, phone: Phone, google_meet: Video, zoom: Video, teams: Video, other: Video,
};

function fmtWhen(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function MeetAI() {
  const queryClient = useQueryClient();
  const [nlText, setNlText] = useState('');
  const [scheduling, setScheduling] = useState(false);

  const { data: meetings = [], isLoading } = useQuery({
    queryKey: ['meet-ai-meetings'],
    queryFn: () => base44.entities.Meeting.list('-start_time', 200),
  });

  const upcoming = meetings.filter(m => m.status === 'scheduled' && m.start_time && new Date(m.start_time) >= new Date());
  const past = meetings.filter(m => m.status !== 'scheduled' || (m.start_time && new Date(m.start_time) < new Date()));

  const handleSchedule = async () => {
    if (!nlText.trim()) return;
    setScheduling(true);
    try {
      const res = await base44.functions.invoke('scheduleMeetingFromNL', { text: nlText.trim() });
      const data = res?.data || res;
      if (data?.error) throw new Error(data.error);
      queryClient.invalidateQueries({ queryKey: ['meet-ai-meetings'] });
      if (data?.conflicts?.length) {
        toast.warning(`Scheduled — but ${data.conflicts.length} conflict(s) with existing meetings`);
      } else {
        toast.success('Meeting scheduled');
      }
      setNlText('');
    } catch (e) {
      toast.error('Could not schedule: ' + (e?.message || 'Unknown error'));
    } finally {
      setScheduling(false);
    }
  };

  return (
    <div className="p-4 md:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
          <Sparkles className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Meet AI</h1>
          <p className="text-sm text-muted-foreground">Schedule, transcribe, and recall meetings — a native OS capability.</p>
        </div>
      </div>

      {/* Natural-language scheduling */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <CalendarPlus className="w-4 h-4 text-primary" /> Schedule with natural language
        </div>
        <Textarea
          value={nlText}
          onChange={(e) => setNlText(e.target.value)}
          placeholder="e.g. Book 30 minutes with Sarah tomorrow at 2pm to review the bathroom quote"
          rows={2}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSchedule(); }}
        />
        <div className="flex justify-end">
          <Button onClick={handleSchedule} disabled={scheduling || !nlText.trim()}>
            {scheduling ? <><Clock className="w-4 h-4 animate-spin" /> Scheduling…</> : <><Sparkles className="w-4 h-4" /> Schedule</>}
          </Button>
        </div>
      </Card>

      {/* Upcoming */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Upcoming</h2>
        {isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : upcoming.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">No upcoming meetings. Schedule one above.</Card>
        ) : (
          <div className="grid gap-3">
            {upcoming.map(m => <MeetingRow key={m.id} m={m} />)}
          </div>
        )}
      </section>

      {/* Past / processed */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Meeting Memory</h2>
        {past.length === 0 ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">No past meetings yet. Processed meetings become searchable memory here.</Card>
        ) : (
          <div className="grid gap-3">
            {past.slice(0, 20).map(m => <MeetingRow key={m.id} m={m} past />)}
          </div>
        )}
      </section>
    </div>
  );
}

function MeetingRow({ m, past }) {
  const Icon = PROVIDER_ICON[m.provider] || Video;
  return (
    <Link to={`/meet/${m.id}`}>
      <Card className="p-4 flex items-start gap-3 hover:shadow-md transition-shadow cursor-pointer">
        <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4 text-muted-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium truncate">{m.title}</span>
            {m.notetaker_enabled && <Badge variant="secondary" className="gap-1"><Mic className="w-3 h-3" /> Notetaker</Badge>}
            {past && m.ai_processed && <Badge className="gap-1"><Sparkles className="w-3 h-3" /> AI Summary</Badge>}
          </div>
          <div className="text-xs text-muted-foreground flex items-center gap-3 mt-1 flex-wrap">
            <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {fmtWhen(m.start_time)}</span>
            {m.duration_minutes ? <span>{m.duration_minutes} min</span> : null}
            {m.participants?.length ? <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {m.participants.join(', ')}</span> : null}
          </div>
          {m.summary && <p className="text-sm text-muted-foreground mt-2 line-clamp-2">{m.summary}</p>}
        </div>
        <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
      </Card>
    </Link>
  );
}