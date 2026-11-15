import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Card } from '@/components/ui/card';
import {
  ChevronDown, ChevronRight, Copy, ArrowUp, ArrowDown, Trash2, MoreVertical, Plus, Layers,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/lib/quoteUtils';
import { sectionLabel } from '@/lib/quoteSections';

/**
 * Compact, collapsible renovation-section cards for the Quote Builder.
 * Selecting a card makes it the active section — the Services and Materials
 * cards below then show only that section's lines.
 */
export default function RenovationSectionsPanel({
  sections = [],
  activeKey,
  stats = {},
  renovationTypes = [],
  readOnly = false,
  onActivate,
  onAdd,
  onUpdate,
  onMove,
  onDuplicate,
  onRemove,
}) {
  const [expandedKey, setExpandedKey] = useState(null);
  const multi = sections.length > 1;

  const addButton = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="w-full h-8 gap-1.5 text-xs border-dashed"
      onClick={onAdd}
      disabled={readOnly}
    >
      <Plus className="w-3.5 h-3.5" /> Add Renovation Type
    </Button>
  );

  return (
    <Card className="overflow-hidden" data-tour="renovations-section">
      <div className="px-4 py-2 border-b flex items-center gap-2">
        <div className="p-1.5 rounded-md bg-primary/10">
          <Layers className="w-3.5 h-3.5 text-primary" />
        </div>
        <div className="text-left">
          <h3 className="text-[13px] font-semibold">Renovation Sections</h3>
          <p className="text-[11px] text-muted-foreground">
            {sections.length} {sections.length === 1 ? 'renovation' : 'renovations'} · one quote, one contract, one job
          </p>
        </div>
      </div>

      <div className="px-2.5 py-2 space-y-1.5">
      {!readOnly && addButton}

      {sections.map((section, index) => {
        const key = section.section_key;
        const isActive = key === activeKey;
        const isExpanded = key === expandedKey;
        const stat = stats[key] || { lineCount: 0, subtotal: 0 };

        return (
          <div
            key={key}
            className={cn(
              'rounded-lg border transition-colors',
              isActive ? 'border-primary/50 bg-primary/[0.03]' : 'bg-card hover:bg-muted/30',
            )}
          >
            <div className="flex items-center gap-1 px-2 py-1.5">
              <button
                type="button"
                className="p-0.5 rounded text-muted-foreground hover:text-foreground shrink-0"
                onClick={() => setExpandedKey(isExpanded ? null : key)}
                aria-label={isExpanded ? 'Collapse section' : 'Expand section'}
              >
                {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => onActivate(key)}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
              >
                <span className={cn('text-[13px] font-semibold truncate', isActive && 'text-primary')}>
                  {sectionLabel(section, sections)}
                </span>
                {multi && section.renovation_type && (
                  <Badge variant="outline" className="hidden sm:inline-flex text-[10px] px-1.5 py-0 h-4 shrink-0 font-normal">
                    {section.renovation_type}
                  </Badge>
                )}
                {isActive && (
                  <Badge className="text-[10px] px-1.5 py-0 h-4 shrink-0 border-0 bg-primary/10 text-primary">
                    Editing
                  </Badge>
                )}
              </button>

              <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                {stat.lineCount}
                <span className="hidden sm:inline"> {stat.lineCount === 1 ? 'line' : 'lines'}</span>
              </span>
              <span className="text-[12px] font-semibold tabular-nums shrink-0 w-[74px] text-right">
                {formatCurrency(stat.subtotal)}
              </span>

              {!readOnly && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0">
                      <MoreVertical className="w-3.5 h-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem onClick={() => setExpandedKey(key)}>
                      <ChevronDown className="w-3.5 h-3.5 mr-2" /> Rename / change type
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onDuplicate(key)}>
                      <Copy className="w-3.5 h-3.5 mr-2" /> Duplicate section
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={index === 0} onClick={() => onMove(key, 'up')}>
                      <ArrowUp className="w-3.5 h-3.5 mr-2" /> Move up
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={index === sections.length - 1} onClick={() => onMove(key, 'down')}>
                      <ArrowDown className="w-3.5 h-3.5 mr-2" /> Move down
                    </DropdownMenuItem>
                    {multi && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onRemove(key)}>
                          <Trash2 className="w-3.5 h-3.5 mr-2" /> Remove section
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>

            {isExpanded && (
              <div className="px-2 pb-2 pt-1 border-t space-y-1.5">
                <Input
                  value={section.name || ''}
                  placeholder="Section name (optional)"
                  className="h-8 text-xs"
                  disabled={readOnly}
                  onChange={(e) => onUpdate(key, { name: e.target.value })}
                />
                <Select
                  value={section.renovation_type || ''}
                  disabled={readOnly}
                  onValueChange={(value) => onUpdate(key, { renovation_type: value, name: section.name === section.renovation_type ? '' : section.name })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Renovation type" />
                  </SelectTrigger>
                  <SelectContent>
                    {renovationTypes.map((type) => (
                      <SelectItem key={type} value={type} className="text-xs">{type}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-muted-foreground leading-snug">
                  Services, materials and templates below belong to this section.
                </p>
              </div>
            )}
          </div>
        );
      })}

      {!readOnly && addButton}
      </div>
    </Card>
  );
}