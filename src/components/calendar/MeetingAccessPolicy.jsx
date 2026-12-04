import React from 'react';
import { Video, UserRound } from 'lucide-react';

/**
 * The app's meeting access policy, shown wherever a video meeting is created or opened:
 * the person hosting signs in with a Gmail account, everyone else joins as a guest.
 */
export default function MeetingAccessPolicy({ className = '' }) {
  return (
    <div className={`rounded-lg border border-border bg-muted/40 px-3 py-2 space-y-1 ${className}`}>
      <p className="text-[11px] text-muted-foreground flex items-start gap-1.5">
        <Video className="w-3.5 h-3.5 mt-0.5 shrink-0 text-sky-600" />
        <span>
          <span className="font-semibold text-foreground">Host signs in with Gmail.</span> The person hosting
          the meeting must be signed in to a Gmail account before starting it.
        </span>
      </p>
      <p className="text-[11px] text-muted-foreground flex items-start gap-1.5">
        <UserRound className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary" />
        <span>
          <span className="font-semibold text-foreground">Guests need no email.</span> Everyone else can join
          as a guest from the meeting link, without an email address.
        </span>
      </p>
    </div>
  );
}