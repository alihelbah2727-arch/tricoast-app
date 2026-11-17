import React from 'react';
import { UserCheck } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/**
 * Compact multi-select for the subcontractors working a single scheduled task.
 * A task can be split between several crews, so the assignment is a list.
 */
export default function TaskContractorMultiSelect({ value = [], options = [], onChange, title }) {
  const assigned = value.filter(Boolean);
  const allOptions = [...new Set([...options, ...assigned])];

  const toggle = (name) => {
    const next = assigned.includes(name) ? assigned.filter(n => n !== name) : [...assigned, name];
    onChange(next);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title={title || 'Subcontractors assigned to this task'}
          className="h-6 max-w-[190px] text-[10px] border border-input rounded px-1.5 bg-background inline-flex items-center gap-1 hover:bg-muted/40 focus:outline-none focus:ring-1 focus:ring-ring"
        >
          <UserCheck className="w-3 h-3 shrink-0 text-muted-foreground" />
          <span className={`truncate ${assigned.length ? '' : 'text-muted-foreground'}`}>
            {assigned.length ? assigned.join(', ') : 'Unassigned'}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56 max-h-64 overflow-y-auto">
        {allOptions.length === 0 && (
          <p className="px-2 py-1.5 text-[11px] text-muted-foreground">No subcontractors on file.</p>
        )}
        {allOptions.map(name => (
          <DropdownMenuCheckboxItem
            key={name}
            checked={assigned.includes(name)}
            onCheckedChange={() => toggle(name)}
            onSelect={e => e.preventDefault()}
          >
            {name}
          </DropdownMenuCheckboxItem>
        ))}
        {assigned.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onChange([])}>Clear all</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}