// Mobile "More" menu for the lead header — the secondary lead actions that do not
// fit beside Book appointment and Create Quote on a phone screen.
import React from 'react';
import { MoreHorizontal, Pencil, Mail, Paperclip, Eye, PhoneCall, Printer } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';

const ITEM_CLASS = 'min-h-[44px] gap-2 text-sm';

export default function LeadMoreMenu({ onSelect, onPrint }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="More lead actions"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-input bg-card text-foreground"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem className={ITEM_CLASS} onSelect={() => onSelect?.('edit')}>
          <Pencil className="h-4 w-4" /> Edit Info
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM_CLASS} onSelect={() => onSelect?.('email')}>
          <Mail className="h-4 w-4" /> Send Email
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM_CLASS} onSelect={() => onSelect?.('ai_calls')}>
          <PhoneCall className="h-4 w-4" /> AI Calls
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM_CLASS} onSelect={() => onSelect?.('engagement')}>
          <Eye className="h-4 w-4" /> Quote Engagement
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM_CLASS} onSelect={() => onSelect?.('files')}>
          <Paperclip className="h-4 w-4" /> Files
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className={ITEM_CLASS} onSelect={onPrint}>
          <Printer className="h-4 w-4" /> Print Report
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}