import React from 'react';
import { Card } from '@/components/ui/card';
import RenovationSectionsPanel from '@/components/quote/RenovationSectionsPanel';
import AddRenovationSectionDialog from '@/components/quote/AddRenovationSectionDialog';

/**
 * The renovation-sections block of the Quote Builder: the collapsible section
 * cards plus the "Add Renovation Type" dialog. Kept as one component so the
 * builder page itself stays a thin composition of blocks.
 */
export default function QuoteRenovationSectionsCard({
  sections = [],
  labels = [],
  quote,
  serviceItems = [],
  materialItems = [],
  activeSectionId,
  readOnly = false,
  renovationTypes = [],
  addOpen = false,
  onAddOpenChange,
  handlers = {},
}) {
  return (
    <div id="section-renovation-sections" className="scroll-mt-16">
      <Card className="px-3 py-2.5">
        <RenovationSectionsPanel
          sections={sections}
          labels={labels}
          quote={quote}
          serviceItems={serviceItems}
          materialItems={materialItems}
          activeSectionId={activeSectionId}
          readOnly={readOnly}
          onSelect={handlers.onSelect}
          onToggleCollapse={handlers.onToggle}
          onAdd={() => onAddOpenChange?.(true)}
          onRename={handlers.onRename}
          onMove={handlers.onMove}
          onDuplicate={handlers.onDuplicate}
          onRemove={handlers.onRemove}
        />
      </Card>
      <AddRenovationSectionDialog
        open={addOpen}
        onOpenChange={onAddOpenChange}
        renovationTypes={renovationTypes}
        defaultType={quote?.renovation_type || ''}
        onAdd={handlers.onAdd}
      />
    </div>
  );
}