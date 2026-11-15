import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ChevronDown, ChevronRight, ArrowUp, ArrowDown, Copy, Trash2, Pencil, Check, X } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

/**
 * One compact renovation section card.
 *
 * The header always shows the section label, its line count and its subtotal;
 * the body lists the section's lines. Clicking the header selects the section for
 * editing (its services/materials open in the cards below), the chevron only
 * collapses the preview.
 */
export default function RenovationSectionCard({
  section,
  label,
  index,
  total,
  isActive,
  canRemove,
  readOnly = false,
  lines = [],
  onSelect,
  onToggle,
  onRename,
  onMove,
  onDuplicate,
  onRemove,
}) {
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(label);
  const lineCount = lines.length;

  const startRename = () => {
    setDraft(section.name || label);
    setRenaming(true);
  };
  const commitRename = () => {
    onRename({ ...section, name: draft.trim() });
    setRenaming(false);
  };

  return (
    <div
      className={`rounded-lg border transition-colors ${isActive ? 'border-primary/60 bg-primary/5' : 'border-border bg-card hover:bg-muted/30'}`}
      data-section-id={section.section_id}
    >
      <div className="flex items-center gap-1.5 px-2 py-1.5">
        <button
          type="button"
          onClick={onToggle}
          className="p-1 rounded text-muted-foreground hover:bg-muted"
          aria-label={section.is_collapsed ? 'Expand section' : 'Collapse section'}
        >
          {section.is_collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        <button type="button" onClick={onSelect} className="flex-1 min-w-0 text-left">
          {renaming ? (
            <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
              <Input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setRenaming(false);
                }}
                className="h-7 text-xs"
                placeholder="e.g. Main Bathroom"
              />
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={commitRename} aria-label="Save name">
                <Check className="w-3.5 h-3.5" />
              </Button>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setRenaming(false)} aria-label="Cancel rename">
                <X className="w-3.5 h-3.5" />
              </Button>
            </span>
          ) : (
            <span className="flex items-center gap-2 min-w-0">
              <span className="w-5 h-5 shrink-0 rounded-full bg-secondary text-secondary-foreground text-[10px] font-bold flex items-center justify-center">
                {index + 1}
              </span>
              <span className="text-[13px] font-semibold truncate">{label}</span>
              {section.renovation_type && section.name?.trim() ? (
                <span className="text-[11px] text-muted-foreground truncate hidden sm:inline">{section.renovation_type}</span>
              ) : null}
            </span>
          )}
        </button>

        <span className="text-[11px] text-muted-foreground whitespace-nowrap">{lineCount} line{lineCount === 1 ? '' : 's'}</span>
        <span className="text-[12px] font-semibold whitespace-nowrap tabular-nums">{formatCurrency(total)}</span>

        {!readOnly && (
          <span className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={startRename} aria-label="Rename section" title="Rename">
              <Pencil className="w-3 h-3" />
            </Button>
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move section up" title="Move up">
              <ArrowUp className="w-3 h-3" />
            </Button>
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => onMove(1)} aria-label="Move section down" title="Move down">
              <ArrowDown className="w-3 h-3" />
            </Button>
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={onDuplicate} aria-label="Duplicate section" title="Duplicate">
              <Copy className="w-3 h-3" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-6 w-6 text-red-600 hover:text-red-700"
              onClick={onRemove}
              disabled={!canRemove}
              title={canRemove ? 'Remove section' : 'A quote keeps at least one section'}
              aria-label="Remove section"
            >
              <Trash2 className="w-3 h-3" />
            </Button>
          </span>
        )}
      </div>

      {!section.is_collapsed && (
        <div className="px-3 pb-2 -mt-0.5">
          {lines.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">
              {isActive ? 'No lines yet — add services or materials below.' : 'No lines yet — select this section to start.'}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {lines.slice(0, 6).map((l) => (
                <li key={l._key || l.id || l.line_item_name} className="flex items-baseline justify-between gap-3 text-[11px]">
                  <span className="truncate text-muted-foreground">{l.line_item_name || l.material || 'Item'}</span>
                  <span className="tabular-nums text-foreground/80">
                    {formatCurrency((Number(l.unit_price) || 0) * (Number(l.quantity ?? 1) || 1))}
                  </span>
                </li>
              ))}
              {lines.length > 6 && (
                <li className="text-[11px] text-muted-foreground">+{lines.length - 6} more…</li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}