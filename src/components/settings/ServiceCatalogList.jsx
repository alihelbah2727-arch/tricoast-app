import React, { memo } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, Pencil, Trash2, Copy, GripVertical } from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';

const PARENT_TO_SUBREGIONS = {
  'Ontario': ['GTA', 'Ottawa'],
  'British Columbia': ['Vancouver - Mainland', 'Victoria', 'Kelowna'],
  'Alberta': ['Calgary', 'Edmonton', 'Red Deer'],
  'Quebec': ['Montreal', 'Quebec City'],
};
const isParentRegion = (region) => !!PARENT_TO_SUBREGIONS[region];

// Memoized so it only re-renders when the grouped data, selection, or a row's
// delete state actually changes — typing in the search box (debounced parent-
// side) and typing in the Add-Service form no longer force a full re-render of
// every Draggable row.
const ServiceCatalogList = memo(function ServiceCatalogList({
  groupedServices,
  totalFiltered,
  allSelected,
  selectedIds,
  deletingId,
  catalog,
  onDragEnd,
  onToggleSelect,
  onToggleSelectAll,
  onOpenEdit,
  onDelete,
  onSubRegionOverride,
}) {
  if (groupedServices.length === 0) {
    return <p className="text-sm text-muted-foreground text-center py-8">No catalog items found.</p>;
  }
  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <div className="border rounded-lg max-h-[70vh] overflow-y-auto">
        {/* Header row (sticky inside scroll area) */}
        <div className="sticky top-0 z-10 grid grid-cols-[24px_24px_60px_1fr_100px_90px_110px] gap-2 px-3 py-2 bg-muted/50 border-b text-xs font-medium text-muted-foreground">
          <div></div>
          <div>
            <input
              type="checkbox"
              className="rounded"
              checked={totalFiltered > 0 && allSelected}
              onChange={onToggleSelectAll}
            />
          </div>
          <div>#</div>
          <div>Line Item</div>
          <div>Region</div>
          <div className="text-right">Unit Price</div>
          <div className="text-right">Actions</div>
        </div>

        {groupedServices.map(({ region, renovationTypes }) => (
          <div key={region}>
            <div className="bg-secondary px-3 py-2 text-xs font-bold text-secondary-foreground uppercase tracking-wide">
              {region}
            </div>
            {renovationTypes.map(({ renovationType, serviceTypes: sTypes }) => (
              <div key={`${region}-${renovationType}`}>
                <div className="bg-secondary/20 pl-5 pr-3 py-1.5 text-xs font-semibold text-secondary border-b">
                  {renovationType}
                </div>
                {sTypes.map(({ serviceType, services }) => {
                  const droppableId = `${region}|||${renovationType}|||${serviceType}`;
                  return (
                    <div key={droppableId}>
                      <div className="bg-muted/30 pl-8 pr-3 py-1.5 text-xs font-medium text-muted-foreground italic border-b">
                        {serviceType}
                      </div>
                      <Droppable droppableId={droppableId}>
                        {(provided) => (
                          <div ref={provided.innerRef} {...provided.droppableProps}>
                            {services.map((item, i) => (
                              <Draggable key={item.id} draggableId={item.id} index={i}>
                                {(drag, snapshot) => (
                                  <div
                                    ref={drag.innerRef}
                                    {...drag.draggableProps}
                                    className={`grid grid-cols-[24px_24px_60px_1fr_100px_90px_110px] gap-2 items-center px-3 py-2 border-b text-sm transition-colors ${snapshot.isDragging ? 'bg-primary/10 shadow-lg rounded' : selectedIds.has(item.id) ? 'bg-primary/5' : 'hover:bg-muted/20'}`}
                                  >
                                    <div {...drag.dragHandleProps} className="flex items-center">
                                      <GripVertical className="w-3.5 h-3.5 text-muted-foreground cursor-grab active:cursor-grabbing" />
                                    </div>
                                    <div>
                                      <input type="checkbox" className="rounded" checked={selectedIds.has(item.id)} onChange={() => onToggleSelect(item.id)} />
                                    </div>
                                    <div className="text-muted-foreground font-mono text-xs truncate">{item.service_number || '—'}</div>
                                    <div className="font-medium truncate">{item.line_item}</div>
                                    <div className="text-muted-foreground text-xs truncate">{item.region || '—'}</div>
                                    <div className="text-right font-semibold text-xs">${(item.unit_price || 0).toFixed(2)}</div>
                                    <div className="flex justify-end gap-1">
                                      {isParentRegion(item.region) && (PARENT_TO_SUBREGIONS[item.region] || []).some(sub => !catalog.find(c => c.region === sub && c.line_item === item.line_item && c.renovation_type === item.renovation_type)) && (
                                        <div className="relative group">
                                          <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-500 hover:text-blue-700" title="Create sub-region price override">
                                            <Copy className="w-3 h-3" />
                                          </Button>
                                          {/* Sub-region dropdown */}
                                          <div className="absolute right-0 top-7 hidden group-hover:flex flex-col bg-popover border border-border rounded-md shadow-lg z-50 min-w-max">
                                            <p className="text-xs font-semibold text-muted-foreground px-3 pt-2 pb-1">Override for sub-region:</p>
                                            {(PARENT_TO_SUBREGIONS[item.region] || []).filter(sub => !catalog.find(c => c.region === sub && c.line_item === item.line_item && c.renovation_type === item.renovation_type)).map(sub => (
                                              <button
                                                key={sub}
                                                className="text-left text-sm px-3 py-1.5 hover:bg-muted transition-colors"
                                                onClick={(e) => { e.stopPropagation(); onSubRegionOverride(item, sub); }}
                                              >
                                                {sub}
                                              </button>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onOpenEdit(item)}>
                                        <Pencil className="w-3 h-3" />
                                      </Button>
                                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => onDelete(item)} disabled={deletingId === item.id}>
                                        {deletingId === item.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                                      </Button>
                                    </div>
                                  </div>
                                )}
                              </Draggable>
                            ))}
                            {provided.placeholder}
                          </div>
                        )}
                      </Droppable>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ))}
      </div>
    </DragDropContext>
  );
});

export default ServiceCatalogList;