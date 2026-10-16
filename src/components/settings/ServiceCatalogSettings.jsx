import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { BookOpen, Search, Plus, Pencil, Trash2, Loader2, TrendingUp, TrendingDown, ChevronDown, ChevronRight, GripVertical, Copy, AlertTriangle, Download } from 'lucide-react';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { toast } from 'sonner';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import ServiceCatalogAuditTrail from '@/components/settings/ServiceCatalogAuditTrail';
import ServiceCatalogFormDialog from '@/components/settings/ServiceCatalogFormDialog';

import { REGION_TO_PRICING_REGION } from '@/lib/regionUtils';

const ALL_REGIONS = ['Ontario','GTA','Ottawa','British Columbia','Vancouver - Mainland','Victoria','Kelowna','Alberta','Calgary','Edmonton','Red Deer','Quebec','Montreal','Quebec City'];

// Map parent regions to their sub-regions
const PARENT_TO_SUBREGIONS = {
  'Ontario': ['GTA', 'Ottawa'],
  'British Columbia': ['Vancouver - Mainland', 'Victoria', 'Kelowna'],
  'Alberta': ['Calgary', 'Edmonton', 'Red Deer'],
  'Quebec': ['Montreal', 'Quebec City'],
};

// Determine if a region is a parent region
const isParentRegion = (region) => !!PARENT_TO_SUBREGIONS[region];
// Determine if a region is a sub-region
const getParentRegion = (region) => {
  const key = (region || '').trim().toLowerCase();
  const match = Object.entries(REGION_TO_PRICING_REGION).find(([k]) => k === key);
  if (!match) return null;
  // Capitalize parent
  const parent = match[1];
  return ALL_REGIONS.find(r => r.toLowerCase() === parent) || null;
};

export default function ServiceCatalogSettings() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filterServiceType, setFilterServiceType] = useState('all');
  const [filterReno, setFilterReno] = useState('all');
  const [filterRegion, setFilterRegion] = useState('all');
  const [dialog, setDialog] = useState({ open: false, editing: null, overrideSeed: null });
  const [deletingId, setDeletingId] = useState(null);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkPct, setBulkPct] = useState('');
  const [bulkOp, setBulkOp] = useState('add');
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [collapsed, setCollapsed] = useState(true);

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['servicesEntity'],
    queryFn: async () => {
      // The SDK caps list() at 5,000 records per request, but the catalog
      // can exceed that — paginate with `skip` so filtering sees every record.
      const all = [];
      let skip = 0;
      const pageSize = 5000;
      while (true) {
        const batch = await base44.entities.Services.list(null, pageSize, skip);
        all.push(...batch);
        if (batch.length < pageSize) break;
        skip += pageSize;
      }
      return all;
    },
    staleTime: 0,
    enabled: !collapsed,
  });

  const serviceTypes = useMemo(() => [...new Set(catalog.map(c => c.title).filter(Boolean))].sort(), [catalog]);
  const renoTypes = useMemo(() => [...new Set(catalog.map(c => c.renovation_type).filter(Boolean))].sort(), [catalog]);
  const regions = useMemo(() => {
    const fromDb = new Set(catalog.map(c => c.region).filter(Boolean));
    const merged = new Set([...ALL_REGIONS, ...fromDb]);
    return [...merged].sort();
  }, [catalog]);

  const filtered = useMemo(() => catalog.filter(c => {
    const matchType = filterServiceType === 'all' || c.title === filterServiceType;
    const matchReno = filterReno === 'all' || c.renovation_type === filterReno;
    const matchRegion = filterRegion === 'all' || c.region === filterRegion;
    const matchSearch = !search ||
      (c.line_item || '').toLowerCase().includes(search.toLowerCase()) ||
      (c.title || '').toLowerCase().includes(search.toLowerCase());
    return matchType && matchReno && matchRegion && matchSearch;
  }), [catalog, filterServiceType, filterReno, filterRegion, search]);

  const groupedServices = useMemo(() => {
    const regionGroups = {};
    filtered.forEach(item => {
      const region = item.region || 'Unspecified';
      const rType = item.renovation_type || 'General';
      const sType = item.title || 'Miscellaneous';
      if (!regionGroups[region]) regionGroups[region] = {};
      if (!regionGroups[region][rType]) regionGroups[region][rType] = {};
      if (!regionGroups[region][rType][sType]) regionGroups[region][rType][sType] = [];
      regionGroups[region][rType][sType].push(item);
    });
    return Object.entries(regionGroups).sort(([a], [b]) => a.localeCompare(b)).map(([region, renoMap]) => ({
      region,
      renovationTypes: Object.entries(renoMap).sort(([a], [b]) => a.localeCompare(b)).map(([renovationType, sTypeMap]) => ({
        renovationType,
        serviceTypes: Object.entries(sTypeMap).sort(([a], [b]) => {
          const aIdx = CONSTRUCTION_ORDER.indexOf(a);
          const bIdx = CONSTRUCTION_ORDER.indexOf(b);
          return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
        }).map(([serviceType, services]) => ({
          serviceType,
          services: services.sort((a, b) => {
            const partsA = (a.service_number || '').split('.').map(Number);
            const partsB = (b.service_number || '').split('.').map(Number);
            for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
              const diff = (partsA[i] || 0) - (partsB[i] || 0);
              if (diff !== 0) return diff;
            }
            return 0;
          }),
        })),
      })),
    }));
  }, [filtered]);

  const openAdd = () => setDialog({ open: true, editing: null, overrideSeed: null });

  const openEdit = (item) => setDialog({ open: true, editing: item, overrideSeed: null });

  // Clone a parent region item into a specific sub-region as an override
  const openSubRegionOverride = (item, subRegion) => setDialog({
    open: true,
    editing: null,
    overrideSeed: {
      title: item.title || '',
      line_item: item.line_item || '',
      renovation_types: item.renovation_type ? [item.renovation_type] : [],
      regions: [subRegion],
      service_number: item.service_number || '',
      unit_price: item.unit_price || 0,
      description: item.description || '',
      labour_description: item.labour_description || '',
      plumbing_description: item.plumbing_description || '',
      electrical_description: item.electrical_description || '',
      hvac_description: item.hvac_description || '',
      line_item_fr: item.line_item_fr || '',
      description_fr: item.description_fr || '',
      labour_description_fr: item.labour_description_fr || '',
      plumbing_description_fr: item.plumbing_description_fr || '',
      electrical_description_fr: item.electrical_description_fr || '',
      hvac_description_fr: item.hvac_description_fr || '',
      title_fr: item.title_fr || '',
      labour: item.labour || 0,
      plumbing: item.plumbing || 0,
      electrical: item.electrical || 0,
      hvac: item.hvac || 0,
      _subRegionOverride: true,
      _overrideParent: item.region,
    },
  });

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.line_item}"?`)) return;
    setDeletingId(item.id);
    try {
      const me = await base44.auth.me();
      await base44.entities.ServiceCatalogAuditLog.create({
        action: 'deleted',
        user_email: me?.email || '',
        user_name: me?.full_name || me?.email || '',
        service_id: item.id || '',
        line_item: item.line_item || '',
        region: item.region || '',
        renovation_type: item.renovation_type || '',
        title: item.title || '',
        snapshot: JSON.stringify(item),
      });
      await base44.entities.Services.delete(item.id);
      toast.success('Service deleted');
      queryClient.invalidateQueries({ queryKey: ['servicesEntity'] });
    } catch {
      toast.error('Failed to delete service');
    } finally {
      setDeletingId(null);
    }
  };

  const onDragEnd = async (result) => {
    if (!result.destination || result.source.index === result.destination.index) return;
    const droppableId = result.source.droppableId;
    // droppableId format: "region|||renoType|||serviceType"
    const [region, renovationType, serviceType] = droppableId.split('|||');

    // Get the current ordered items for this group
    const groupItems = catalog
      .filter(c =>
        (c.region || 'Unspecified') === region &&
        (c.renovation_type || 'General') === renovationType &&
        (c.title || 'Miscellaneous') === serviceType
      )
      .sort((a, b) => {
        const partsA = (a.service_number || '').split('.').map(Number);
        const partsB = (b.service_number || '').split('.').map(Number);
        for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
          const diff = (partsA[i] || 0) - (partsB[i] || 0);
          if (diff !== 0) return diff;
        }
        return 0;
      });

    const reordered = Array.from(groupItems);
    const [moved] = reordered.splice(result.source.index, 1);
    reordered.splice(result.destination.index, 0, moved);

    // Assign new service_number values based on new order (10, 20, 30...)
    const updates = reordered.map((item, idx) => ({
      id: item.id,
      service_number: String((idx + 1) * 10),
    }));

    try {
      await Promise.all(updates.map(({ id, service_number }) =>
        base44.entities.Services.update(id, { service_number })
      ));
      queryClient.invalidateQueries({ queryKey: ['servicesEntity'] });
    } catch {
      toast.error('Failed to save new order');
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map(item => item.id)));
    }
  };

  const handleExport = () => {
    if (filtered.length === 0) { toast.error('No services to export'); return; }
    const sortRows = [...filtered].sort((a, b) => {
      const keyA = `${a.renovation_type || ''}|${a.title || ''}|${a.service_number || ''}`;
      const keyB = `${b.renovation_type || ''}|${b.title || ''}|${b.service_number || ''}`;
      return keyA.localeCompare(keyB, undefined, { numeric: true });
    });
    const headers = ['Renovation Type', 'Service Type', 'Service Type (FR)', 'Service Number', 'Line Item', 'Line Item (FR)', 'Region', 'Unit Price', 'Labour', 'Plumbing', 'Electrical', 'HVAC', 'Description', 'Description (FR)', 'Labour Description', 'Labour Description (FR)', 'Plumbing Description', 'Plumbing Description (FR)', 'Electrical Description', 'Electrical Description (FR)', 'HVAC Description', 'HVAC Description (FR)'];
    const esc = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = sortRows.map(item => [
      item.renovation_type, item.title, item.title_fr, item.service_number, item.line_item, item.line_item_fr, item.region,
      item.unit_price ?? 0, item.labour ?? 0, item.plumbing ?? 0, item.electrical ?? 0, item.hvac ?? 0,
      item.description, item.description_fr, item.labour_description, item.labour_description_fr,
      item.plumbing_description, item.plumbing_description_fr, item.electrical_description, item.electrical_description_fr,
      item.hvac_description, item.hvac_description_fr,
    ].map(esc).join(','));
    const csv = [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const renoTag = filterReno !== 'all' ? filterReno : 'All-Reno';
    const svcTag = filterServiceType !== 'all' ? filterServiceType : 'All-Services';
    link.href = url;
    link.setAttribute('download', `service-catalog_${renoTag}_${svcTag}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${sortRows.length} service line${sortRows.length !== 1 ? 's' : ''}`);
  };

  const handleBulkUpdate = async () => {
    setBulkUpdating(true);
    setShowBulkConfirm(false);
    const pct = parseFloat(bulkPct) / 100;
    const priceFields = ['unit_price', 'labour', 'plumbing', 'electrical', 'hvac'];
    try {
      const toUpdate = catalog.filter(item => selectedIds.has(item.id));
      await Promise.all(toUpdate.map(item => {
        const updates = {};
        priceFields.forEach(f => {
          const val = item[f] || 0;
          updates[f] = bulkOp === 'add' ? val * (1 + pct) : val * (1 - pct);
        });
        return base44.entities.Services.update(item.id, updates);
      }));
      toast.success(`Updated ${toUpdate.length} service${toUpdate.length !== 1 ? 's' : ''}`);
      setSelectedIds(new Set());
      setBulkPct('');
      queryClient.invalidateQueries({ queryKey: ['servicesEntity'] });
    } catch {
      toast.error('Bulk update failed');
    } finally {
      setBulkUpdating(false);
    }
  };

  const handleBulkDelete = async () => {
    setBulkDeleting(true);
    setShowBulkDeleteConfirm(false);
    try {
      const toDelete = catalog.filter(item => selectedIds.has(item.id));
      const me = await base44.auth.me();
      await Promise.all(toDelete.map(async (item) => {
        try {
          await base44.entities.ServiceCatalogAuditLog.create({
            action: 'deleted',
            user_email: me?.email || '',
            user_name: me?.full_name || me?.email || '',
            service_id: item.id || '',
            line_item: item.line_item || '',
            region: item.region || '',
            renovation_type: item.renovation_type || '',
            title: item.title || '',
            snapshot: JSON.stringify(item),
          });
        } catch {}
        await base44.entities.Services.delete(item.id);
      }));
      toast.success(`Deleted ${toDelete.length} service${toDelete.length !== 1 ? 's' : ''}`);
      setSelectedIds(new Set());
      queryClient.invalidateQueries({ queryKey: ['servicesEntity'] });
    } catch {
      toast.error('Bulk delete failed');
    } finally {
      setBulkDeleting(false);
    }
  };

  return (
    <>
    <Card className="mt-6 overflow-hidden">
      {/* Collapsible Header */}
      <button
        onClick={() => setCollapsed(p => !p)}
        className="w-full flex items-center justify-between p-6 hover:bg-muted/30 transition-colors text-left"
      >
        <div className="flex items-center gap-3">
          <BookOpen className="w-4 h-4 text-primary" />
          <div>
            <h2 className="text-sm font-semibold text-foreground">Service Catalog</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{catalog.length} items in catalog</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!collapsed && (
            <Button size="sm" onClick={e => { e.stopPropagation(); openAdd(); }} className="gap-1.5">
              <Plus className="w-4 h-4" /> Add Service
            </Button>
          )}
          {collapsed ? <ChevronRight className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {collapsed ? null : <div className="px-6 pb-6">

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 mb-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search line items..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>
        <Select value={filterServiceType} onValueChange={setFilterServiceType}>
          <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Service Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Service Types</SelectItem>
            {serviceTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterReno} onValueChange={setFilterReno}>
          <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Renovation Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Renovation Types</SelectItem>
            {renoTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterRegion} onValueChange={setFilterRegion}>
          <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Region" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Regions</SelectItem>
            {regions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button size="sm" onClick={handleExport} disabled={filtered.length === 0} className="h-9 gap-1.5 self-end">
          <Download className="w-4 h-4" /> Export CSV
        </Button>
      </div>

      {/* Bulk Update Bar */}
      <div className="flex flex-wrap items-center gap-3 mb-4 p-3 bg-muted/40 rounded-lg border border-border/50">
        <span className="text-xs font-medium text-muted-foreground shrink-0">Bulk Price Update:</span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setBulkOp('add')}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${bulkOp === 'add' ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          >
            <TrendingUp className="w-3 h-3" /> Increase
          </button>
          <button
            onClick={() => setBulkOp('subtract')}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${bulkOp === 'subtract' ? 'bg-red-100 text-red-700' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          >
            <TrendingDown className="w-3 h-3" /> Decrease
          </button>
        </div>
        <div className="flex items-center gap-1">
          <Input
            type="number"
            min="0.01"
            step="0.01"
            max="100"
            placeholder="% e.g. 5"
            value={bulkPct}
            onChange={e => setBulkPct(e.target.value)}
            className="h-8 w-24 text-sm"
          />
          <span className="text-xs text-muted-foreground">%</span>
        </div>
        <Button
          size="sm"
          disabled={!bulkPct || parseFloat(bulkPct) <= 0 || selectedIds.size === 0 || bulkUpdating}
          onClick={() => setShowBulkConfirm(true)}
          className="gap-1.5 h-8"
          variant={bulkOp === 'subtract' ? 'destructive' : 'default'}
        >
          {bulkUpdating ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
          Apply to {selectedIds.size > 0 ? selectedIds.size : 0} selected
        </Button>
        {selectedIds.size > 0 && (
          <Button
            size="sm"
            variant="destructive"
            className="gap-1.5 h-8"
            disabled={bulkDeleting}
            onClick={() => setShowBulkDeleteConfirm(true)}
          >
            {bulkDeleting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
            Delete Selected ({selectedIds.size})
          </Button>
        )}
        {selectedIds.size > 0 && (
          <button onClick={() => setSelectedIds(new Set())} className="text-xs text-muted-foreground underline">Clear selection</button>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">No catalog items found.</p>
      ) : (
        <DragDropContext onDragEnd={onDragEnd}>
          <div className="border rounded-lg max-h-[70vh] overflow-y-auto">
            {/* Header row (sticky inside scroll area) */}
            <div className="sticky top-0 z-10 grid grid-cols-[24px_24px_60px_1fr_100px_90px_110px] gap-2 px-3 py-2 bg-muted/50 border-b text-xs font-medium text-muted-foreground">
              <div></div>
              <div>
                <input
                  type="checkbox"
                  className="rounded"
                  checked={filtered.length > 0 && selectedIds.size === filtered.length}
                  onChange={toggleSelectAll}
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
                                          <input type="checkbox" className="rounded" checked={selectedIds.has(item.id)} onChange={() => toggleSelect(item.id)} />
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
                                                    onClick={(e) => { e.stopPropagation(); openSubRegionOverride(item, sub); }}
                                                  >
                                                    {sub}
                                                  </button>
                                                ))}
                                              </div>
                                            </div>
                                          )}
                                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(item)}>
                                            <Pencil className="w-3 h-3" />
                                          </Button>
                                          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(item)} disabled={deletingId === item.id}>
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
      )}

      <ServiceCatalogAuditTrail />
      </div>}

      {/* Bulk Confirm Dialog */}
      <Dialog open={showBulkConfirm} onOpenChange={setShowBulkConfirm}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirm Bulk Price Update</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This will <strong>{bulkOp === 'add' ? 'increase' : 'decrease'}</strong> all price fields
            (Unit Price, Labour, Plumbing, Electrical, HVAC) by <strong>{bulkPct}%</strong> for{' '}
            <strong>{selectedIds.size}</strong> selected service{selectedIds.size !== 1 ? 's' : ''}.
          </p>
          <p className="text-xs text-muted-foreground mt-1">This cannot be undone.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowBulkConfirm(false)}>Cancel</Button>
            <Button variant={bulkOp === 'subtract' ? 'destructive' : 'default'} onClick={handleBulkUpdate}>
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Delete Confirm Dialog */}
      <Dialog open={showBulkDeleteConfirm} onOpenChange={setShowBulkDeleteConfirm}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirm Bulk Delete</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This will permanently delete <strong>{selectedIds.size}</strong> selected service{selectedIds.size !== 1 ? 's' : ''}. This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowBulkDeleteConfirm(false)}>Cancel</Button>
            <Button variant="destructive" onClick={handleBulkDelete}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Dialog (isolated state so typing doesn't re-render the catalog list) */}
      <ServiceCatalogFormDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog(d => ({ ...d, open }))}
        editing={dialog.editing}
        overrideSeed={dialog.overrideSeed}
        serviceTypes={serviceTypes}
        catalog={catalog}
      />
    </Card>
    </>
  );
}