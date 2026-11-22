import React from 'react';
import { format } from 'date-fns';
import { MoreVertical, UserPlus, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';

/**
 * Admin menu for one row of the Users table. Shows who invited the account and
 * when, so an admin can trace where a user came from without leaving the table.
 */
export default function UserAdminMenu({ user }) {
  const invitedBy = user?.invited_by_name || user?.invited_by_email;
  const invitedOn = user?.invited_at || user?.created_date;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-primary"
          title="Admin details"
        >
          <MoreVertical className="w-4 h-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Admin details
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="px-2 py-2 space-y-2.5">
          <div className="flex items-start gap-2">
            <UserPlus className="w-3.5 h-3.5 mt-0.5 text-muted-foreground shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Invited by</p>
              {invitedBy ? (
                <>
                  <p className="text-sm font-medium truncate">{user.invited_by_name || user.invited_by_email}</p>
                  {user.invited_by_name && user.invited_by_email && (
                    <p className="text-xs text-muted-foreground truncate">{user.invited_by_email}</p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Not recorded</p>
              )}
            </div>
          </div>
          <div className="flex items-start gap-2">
            <CalendarDays className="w-3.5 h-3.5 mt-0.5 text-muted-foreground shrink-0" />
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Invited on</p>
              <p className="text-sm">{invitedOn ? format(new Date(invitedOn), 'MMM d, yyyy') : '—'}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <CalendarDays className="w-3.5 h-3.5 mt-0.5 text-muted-foreground shrink-0" />
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">First sign-in</p>
              <p className="text-sm">
                {user.first_sign_in_date ? format(new Date(user.first_sign_in_date), 'MMM d, yyyy') : 'Pending'}
              </p>
            </div>
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}