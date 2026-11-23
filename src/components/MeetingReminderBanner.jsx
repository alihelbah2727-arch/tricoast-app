import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { CalendarClock, Video, X } from 'lucide-react';
import {
  activeStage,
  dismissReminder,
  isInvitee,
  reminderCopy,
  reminderDateRange,
} from '@/lib/meetingReminders';

const meetingSortKey = (meeting) => `${meeting.meeting_date || ''} ${meeting.start_time || '00:00'}`;

/**
 * App-wide reminder for a virtual meeting the signed-in user is invited to.
 * Appears 15 minutes before the meeting starts and stays available from the
 * start until the meeting ends. Each stage is dismissed separately and only for
 * this user, so a dismissal here never hides the reminder from anyone else and
 * never suppresses the next stage.
 */
export default function MeetingReminderBanner({ offsetTop = 64 }) {
  const { user } = useAuth();
  const email = user?.email || '';
  const [now, setNow] = useState(() => new Date());
  const [hidden, setHidden] = useState({});

  // Re-evaluate every 30s so a reminder appears/thins out without a reload.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const { data: meetings = [] } = useQuery({
    queryKey: ['meeting-reminders', email],
    queryFn: async () => {
      const { from, to } = reminderDateRange();
      const page = await base44.entities.CalendarMeeting.filter(
        { meeting_date: { $gte: from, $lte: to } },
        { limit: 100 },
      );
      return Array.isArray(page) ? page : page?.items || [];
    },
    enabled: !!email,
    staleTime: 30000,
    refetchInterval: 60000,
  });

  const due = useMemo(() => {
    if (!email) return [];
    return meetings
      .filter(m => isInvitee(m, email))
      .map(meeting => ({ meeting, stage: activeStage(meeting, now) }))
      .filter(({ meeting, stage }) => stage && !hidden[`${meeting.id}:${stage}`])
      .sort((a, b) => meetingSortKey(a.meeting).localeCompare(meetingSortKey(b.meeting)));
  }, [meetings, email, now, hidden]);

  if (!email || due.length === 0) return null;

  const { meeting, stage } = due[0];
  const copy = reminderCopy(stage, meeting, now);

  const dismiss = () => {
    dismissReminder(email, meeting.id, stage);
    setHidden(prev => ({ ...prev, [`${meeting.id}:${stage}`]: true }));
  };

  const join = () => {
    if (meeting.meeting_link) window.open(meeting.meeting_link, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      role="status"
      className="print-hide sticky z-30 border-b border-primary/25 bg-primary/[0.07] backdrop-blur-sm"
      style={{ top: `${offsetTop}px` }}
    >
      <div className="flex items-center gap-3 px-4 sm:px-6 lg:px-8 py-2">
        <span className="hidden sm:flex items-center justify-center w-8 h-8 rounded-md bg-primary/15 text-primary shrink-0">
          <CalendarClock className="w-4 h-4" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-primary leading-none mb-1">
            {copy.badge}
          </p>
          <p className="text-sm font-semibold text-foreground truncate">{meeting.title}</p>
          <p className="text-xs text-muted-foreground truncate">
            {copy.when}
            {meeting.organizer_name ? ` · with ${meeting.organizer_name}` : ''}
            {due.length > 1 ? ` · +${due.length - 1} more` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {meeting.meeting_link && (
            <button
              onClick={join}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              <Video className="w-3.5 h-3.5" />
              Join
            </button>
          )}
          <Link
            to="/master-calendar"
            className="hidden sm:inline-flex items-center rounded-md border border-border px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
          >
            Details
          </Link>
          <button
            onClick={dismiss}
            aria-label="Dismiss meeting reminder"
            className="p-1.5 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}