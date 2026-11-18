import React from 'react';
import { formatTime12, minutesToTime } from '@/lib/meetingAvailability';

/**
 * Who is booked when on the chosen day — one row per internal attendee, so the
 * organizer sees the busy periods behind a clash instead of only a warning.
 */
export default function AttendeeAvailabilityList({ attendees = [] }) {
  if (!attendees.length) return null;

  return (
    <div className="space-y-1 pt-1.5 border-t border-border/70">
      <p className="text-[11px] font-medium text-muted-foreground">Attendees that day</p>
      <ul className="space-y-1">
        {attendees.map(person => (
          <li key={person.email} className="flex items-start justify-between gap-2 text-[11px]">
            <span className="min-w-0 truncate text-foreground/90" title={person.email}>{person.name}</span>
            {person.blocks.length === 0 ? (
              <span className="shrink-0 text-emerald-700">Free</span>
            ) : (
              <span className="shrink-0 text-right text-amber-800">
                {person.blocks
                  .map(block => `${formatTime12(minutesToTime(block.start))}–${formatTime12(minutesToTime(block.end))}`)
                  .join(' · ')}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}