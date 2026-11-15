import React from 'react';
import { Button } from '@/components/ui/button';
import { Layers, Plus } from 'lucide-react';
import RenovationSectionCard from '@/components/quote/RenovationSectionCard';
import { rowsForSection, sectionRenoType } from '@/lib/quoteSections';
import { calculateQuoteTotals } from '@/lib/quoteUtils';

/**
 * The renovation sections of one quote: a compact list of collapsible cards with
 * an "Add Renovation Type" action at the top and at the bottom.
 *
 * Selecting a card makes that section the one being edited — the Services and
 * Materials cards below always show the active section only.
 */
export default function RenovationSectionsPanel({
  sections = [],
  labels = [],
  quote,
  serviceItems = [],
  materialItems = [],
  activeSectionId,
  readOnly = false,
  onSelect,
  onToggleCollapse,
  onAdd,
  onRename,
  onMove,
  onDuplicate,
  onRemove,
}) {
  const subtotalFor = (section) => {
    const services = rowsForSection(serviceItems, section.section_id);
    const materials = rowsForSection(materialItems, section.section_id);
    const totals = calculateQuoteTotals(
      services,
      materials,
      quote?.management_fee_enabled,
      quote?.materials_markup_pct,
      quote?.tax_rate,
      quote?.condo_charge_enabled,
      [],
      false,
      0,
      false,
      0,
      sectionRenoType(section, quote),
    );
    return totals.serviceTotal + totals.materialTotal;
  };

  const addButton = (size) => (
    <Button
      type="button"
      variant="outline"
      size={size}
      onClick={onAdd}
      disabled={readOnly}
      className="gap-1.5 text-xs"
      data-testid="add-renovation-type"
    >
      <Plus className="w-3.5 h-3.5" /> Add Renovation Type
    </Button>
  );

  return (
    <div className="space-y-1.5" data-testid="renovation-sections">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-md bg-primary/10">
            <Layers className="w-3.5 h-3.5 text-primary" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold leading-tight">Renovation Sections</h3>
            <p className="text-[11px] text-muted-foreground leading-tight">
              {sections.length} section{sections.length === 1 ? '' : 's'} · one quote, one contract, one job
            </p>
          </div>
        </div>
        {!readOnly && addButton('sm')}
      </div>

      <div className="space-y-1">
        {sections.map((section, index) => (
          <RenovationSectionCard
            key={section.section_id}
            section={section}
            label={labels[index]}
            index={index}
            total={subtotalFor(section)}
            isActive={section.section_id === activeSectionId}
            canRemove={sections.length > 1}
            readOnly={readOnly}
            lines={[
              ...rowsForSection(serviceItems, section.section_id),
              ...rowsForSection(materialItems, section.section_id),
            ]}
            onSelect={() => onSelect(section.section_id)}
            onToggle={() => onToggleCollapse(section)}
            onRename={onRename}
            onMove={(delta) => onMove(section.section_id, delta)}
            onDuplicate={() => onDuplicate(section)}
            onRemove={() => onRemove(section)}
          />
        ))}
      </div>

      {!readOnly && (
        <Button type="button" variant="ghost" size="sm" onClick={onAdd} className="w-full gap-1.5 text-xs border border-dashed">
          <Plus className="w-3.5 h-3.5" /> Add Renovation Type
        </Button>
      )}
    </div>
  );
}