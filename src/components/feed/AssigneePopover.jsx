import React, { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Mail, Phone, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatPersonName } from '@/lib/displayName';

export default function AssigneePopover({ name, allUsers }) {
  const [open, setOpen] = useState(false);

  if (!name) return <span className="font-medium">{name}</span>;

  const userRecord = allUsers.find(
    u => u.full_name === name || u.email === name
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="font-medium text-primary underline decoration-dotted underline-offset-2 hover:text-primary/80 transition-colors"
          onClick={e => { e.stopPropagation(); setOpen(true); }}
        >
          {name}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-2">
          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <User className="w-4 h-4 text-primary" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{formatPersonName(userRecord?.full_name || name)}</p>
            <p className="text-xs text-muted-foreground capitalize">{userRecord?.role?.replace('_', ' ') || 'Team Member'}</p>
          </div>
        </div>
        <div className="space-y-1.5 mt-2">
          {userRecord?.email && (
            <a
              href={`mailto:${userRecord.email}`}
              className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={e => e.stopPropagation()}
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{userRecord.email}</span>
            </a>
          )}
          {userRecord?.phone && (
            <a
              href={`tel:${userRecord.phone}`}
              className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={e => e.stopPropagation()}
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>{userRecord.phone}</span>
            </a>
          )}
          {!userRecord?.email && !userRecord?.phone && (
            <p className="text-xs text-muted-foreground italic">No contact info available</p>
          )}
        </div>
        {userRecord?.email && (
          <Button
            size="sm"
            variant="outline"
            className="w-full mt-2 h-7 text-xs"
            asChild
            onClick={e => e.stopPropagation()}
          >
            <a href={`mailto:${userRecord.email}`}>
              <Mail className="w-3 h-3" /> Send Email
            </a>
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}