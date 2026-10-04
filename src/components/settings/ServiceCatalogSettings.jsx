import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { BookOpen, Search, Plus, Pencil, Trash2, Loader2, TrendingUp, TrendingDown, ChevronDown, ChevronRight, GripVertical, Copy, AlertTriangle, Download, Languages } from 'lucide-react';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { toast } from 'sonner';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import ServiceCatalogAuditTrail from '@/components/settings/ServiceCatalogAuditTrail';
import ServiceCatalogSuggestionsPanel from '@/components/settings/ServiceCatalogSuggestionsPanel';
import { REGION_TO_PRICING_REGION } from '@/lib/regionUtils';

const RENOVATION_TYPES = ['3PC Bathroom','4 Piece Bathroom','Powder Room','Basement Bath New Build','Full Kitchen Renovation','Miscellaneous Fees','Tub to Shower Conversion','Tile Install'];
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

const EMPTY_FORM = {
  title: '', titles: [], line_item: '', renovation_types: [], regions: [], service_number: '',
  unit_price: 0, description: '', labour_description: '', plumbing_description: '',
  electrical_description: '', hvac_description: '',
  title_fr: '', line_item_fr: '', description_fr: '', labour_description_fr: '', plumbing_description_fr: '',
  electrical_description_fr: '', hvac_description_fr: '',
  labour: 0, plumbing: 0, electrical: 0, hvac: 0,
};

export default function ServiceCatalogSettings() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filterServiceType, setFilterServiceType] = useState('all');
  const [filterReno, setFilterReno] = useState('all');
  const [filterRegion, setFilterRegion] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkPct, setBulkPct] = useState('');
  const [bulkOp, setBulkOp] = useState('add');
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const [bulkUpdating, setBulkUpdating] = useState(false);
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

  const openAdd = () => { setEditing(null); setForm({ ...EMPTY_FORM, _customTitle: '' }); setShowForm(true); };

  const openEdit = (item) => {
    setEditing(item);
    setForm({
      title: item.title || '',
      line_item: item.line_item || '',
      renovation_types: item.renovation_type ? [item.renovation_type] : [],
      regions: item.region ? [item.region] : [],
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
    });
    setShowForm(true);
  };

  // Clone a parent region item into a specific sub-region as an override
  const openSubRegionOverride = (item, subRegion) => {
    setEditing(null); // create mode
    setForm({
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
    });
    setShowForm(true);
  };

  const toggleMulti = (field, value) => {
    setForm(p => {
      const arr = p[field] || [];
      return { ...p, [field]: arr.includes(value) ? arr.filter(x => x !== value) : [...arr, value] };
    });
  };

  // Maps each French field to its English source field
  const FR_PAIRS = [
    ['title_fr', 'title'],
    ['line_item_fr', 'line_item'],
    ['description_fr', 'description'],
    ['labour_description_fr', 'labour_description'],
    ['plumbing_description_fr', 'plumbing_description'],
    ['electrical_description_fr', 'electrical_description'],
    ['hvac_description_fr', 'hvac_description'],
  ];

  // Returns { frenchField: translatedText } for any French field that is empty but has an English source
  const translateEmptyFrench = async (source) => {
    const need = FR_PAIRS.filter(([fr, en]) => !String(source[fr] || '').trim() && String(source[en] || '').trim());
    if (need.length === 0) return {};
    const properties = {};
    need.forEach(([fr]) => { properties[fr] = { type: 'string' }; });
    const res = await base44.integrations.Core.InvokeLLM({
      prompt: `Translate the following renovation service text from English to Canadian French (Quebec French). Preserve construction/renovation terminology and product names. Return ONLY a JSON object mapping each key to its French translation. ${JSON.stringify(Object.fromEntries(need.map(([fr, en]) => [fr, source[en]])))}`,
      response_json_schema: { type: 'object', properties, required: need.map(([fr]) => fr) },
    });
    let parsed = res;
    if (typeof res === 'string') { try { parsed = JSON.parse(res); } catch { parsed = {}; } }
    const overrides = {};
    need.forEach(([fr]) => { if (parsed && typeof parsed[fr] === 'string' && parsed[fr].trim()) overrides[fr] = parsed[fr]; });
    return overrides;
  };

  // Button handler: translate empty French fields and show them in the form immediately
  const handleAutoTranslateFrench = async () => {
    setTranslating(true);
    try {
      const overrides = await translateEmptyFrench(form);
      if (Object.keys(overrides).length > 0) {
        setForm(p => ({ ...p, ...overrides }));
        toast.success(`Filled ${Object.keys(overrides).length} French field${Object.keys(overrides).length !== 1 ? 's' : ''}`);
      } else {
        toast.info('No empty French fields to translate (or no English source text found)');
      }
    } catch {
      toast.error('French translation failed');
    } finally {
      setTranslating(false);
    }
  };

  const handleSave = async () => {
    if (!form.line_item.trim()) { toast.error('Line item name is required'); return; }
    if (form.title === '__custom__') { toast.error('Please enter a service type name'); return; }
    setSaving(true);
    try {
      // Auto-fill empty French translation fields from their English counterparts via LLM
      const frOverrides = await translateEmptyFrench(form);
      const formData = { ...form, ...frOverrides };
      // Numeric price/cost fields are edited as raw strings (so intermediate
      // decimal input like "12." isn't truncated); coerce to numbers before persisting.
      ['unit_price', 'labour', 'plumbing', 'electrical', 'hvac'].forEach(f => {
        formData[f] = parseFloat(formData[f]) || 0;
      });
      if (Object.keys(frOverrides).length > 0) setForm(formData);

      if (editing) {
        // Build the shared update payload (no region/renovation_types keys)
        const baseUpdate = { ...formData };
        delete baseUpdate.renovation_types;
        delete baseUpdate.regions;

        const regionsToUpdate = formData.regions.length > 0 ? formData.regions : [editing.region || ''];
        const renoType = editing.renovation_type || formData.renovation_types[0] || '';

        // Always update the record being edited
        await base44.entities.Services.update(editing.id, {
          ...baseUpdate,
          region: editing.region || '',
          renovation_type: renoType,
        });

        // For any additional selected regions, find the matching catalog record and update it
        const otherRegions = regionsToUpdate.filter(r => r !== editing.region);
        if (otherRegions.length > 0) {
          await Promise.all(otherRegions.map(async (region) => {
            const match = catalog.find(c =>
              c.region === region &&
              c.line_item === editing.line_item &&
              c.renovation_type === renoType &&
              c.id !== editing.id
            );
            if (match) {
              await base44.entities.Services.update(match.id, {
                ...baseUpdate,
                region,
                renovation_type: renoType,
              });
            }
          }));
        }

        const totalUpdated = 1 + otherRegions.filter(r => catalog.some(c => c.region === r && c.line_item === editing.line_item && c.renovation_type === renoType && c.id !== editing.id)).length;
        toast.success(`Service updated across ${totalUpdated} region${totalUpdated !== 1 ? 's' : ''}`);

        // Compute field-level diff for audit
        const diffFields = ['title','line_item','unit_price','description','labour','plumbing','electrical','hvac',
          'labour_description','plumbing_description','electrical_description','hvac_description','service_number',
          'line_item_fr','description_fr','labour_description_fr','plumbing_description_fr','electrical_description_fr','hvac_description_fr','title_fr'];
        const changes = {};
        diffFields.forEach(f => {
          const from = editing[f] ?? '';
          const to = baseUpdate[f] ?? '';
          if (String(from) !== String(to)) changes[f] = { from, to };
        });
        await logAudit('updated', { ...editing, ...baseUpdate }, { changes: JSON.stringify(changes) });
      } else {
        // When creating, create one record per combination of service type × renovation type × region
        const titlesToUse = formData.titles && formData.titles.length > 0 ? formData.titles : (formData.title && formData.title !== '__custom__' ? [formData.title] : ['']);
        const renoTypesToUse = formData.renovation_types.length > 0 ? formData.renovation_types : [''];
        const regionsToUse = formData.regions.length > 0 ? formData.regions : [''];
        const baseData = { ...formData };
        delete baseData.renovation_types;
        delete baseData.regions;
        delete baseData.titles;
        delete baseData._customTitle;
        const combos = titlesToUse.flatMap(title =>
          renoTypesToUse.flatMap(rt =>
            regionsToUse.map(r => ({ ...baseData, title, renovation_type: rt, region: r }))
          )
        );
        const created = await Promise.all(combos.map(c => base44.entities.Services.create(c)));
        toast.success(`${combos.length} service${combos.length !== 1 ? 's' : ''} created`);
        await Promise.all(created.map(c => logAudit('created', c)));
      }
      queryClient.invalidateQueries({ queryKey: ['servicesEntity'] });
      setShowForm(false);
    } catch {
      toast.error('Failed to save service');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.line_item}"?`)) return;
    setDeletingId(item.id);
    try {
      await logAudit('deleted', item, { snapshot: JSON.stringify(item) });
      await base44.entities.Services.delete(item.id);
      toast.success('Service deleted');
      queryClient.invalidateQueries({ queryKey: ['servicesEntity'] });
    } catch {
      toast.error('Failed to delete service');
    } finally {
      setDeletingId(null);
    }
  };

  const set = (field, value) => setForm(p => ({ ...p, [field]: value }));

  const logAudit = async (action, item, extra = {}) => {
    try {
      const me = await base44.auth.me();
      await base44.entities.ServiceCatalogAuditLog.create({
        action,
        user_email: me?.email || '',
        user_name: me?.full_name || me?.email || '',
        service_id: item.id || '',
        line_item: item.line_item || '',
        region: item.region || '',
        renovation_type: item.renovation_type || '',
        title: item.title || '',
        ...extra,
      });
    } catch {}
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

  return (
    <>
    <ServiceCatalogSuggestionsPanel />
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

      {/* Add / Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {form._subRegionOverride
                ? `Create Sub-region Override — ${form.regions[0]}`
                : editing
                  ? 'Edit Service Item'
                  : 'Add Service Item'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Sub-region override banner */}
            {form._subRegionOverride && (
              <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-md p-3 text-sm text-blue-800">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-blue-500" />
                <span>
                  You are creating a <strong>{form.regions[0]}</strong> pricing override that will take priority over the parent <strong>{form._overrideParent}</strong> pricing for this line item. Adjust the price below before saving.
                </span>
              </div>
            )}
            {/* Parent region warning when editing */}
            {editing && isParentRegion(editing.region) && (
              <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-md p-3 text-sm text-amber-800">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
                <span>
                  <strong>{editing.region}</strong> is a parent region. Sub-regions ({(PARENT_TO_SUBREGIONS[editing.region] || []).join(', ')}) that don't have their own override will inherit this price. To set a different price for a sub-region, use the <strong>Sub-region Override</strong> button on that row instead.
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label className="text-xs text-muted-foreground mb-1 block">
                  Service Type{!editing && 's'} {!editing && <span className="text-primary font-normal">(select one or more)</span>}
                </Label>
                <div className="grid grid-cols-3 gap-1.5 border rounded-md p-2 bg-muted/20">
                  {[...serviceTypes, '__custom__'].map(t => (
                    <label key={t} className="flex items-center gap-2 text-sm cursor-pointer hover:text-foreground">
                      <input
                        type="checkbox"
                        className="rounded"
                        checked={t === '__custom__' ? form.title === '__custom__' : (editing ? form.title === t : (form.titles || []).includes(t))}
                        onChange={() => {
                          if (editing) {
                            set('title', t);
                          } else {
                            if (t === '__custom__') {
                              set('title', form.title === '__custom__' ? '' : '__custom__');
                            } else {
                              setForm(p => {
                                const titles = p.titles || [];
                                return { ...p, titles: titles.includes(t) ? titles.filter(x => x !== t) : [...titles, t] };
                              });
                            }
                          }
                        }}
                      />
                      {t === '__custom__' ? 'Other (custom)' : t}
                    </label>
                  ))}
                </div>
                {form.title === '__custom__' && (
                  <Input className="mt-1.5" value={form._customTitle || ''} onChange={e => setForm(p => ({ ...p, _customTitle: e.target.value, title: e.target.value === '' ? '__custom__' : e.target.value }))} placeholder="e.g. Plumbing" />
                )}
                {!editing && (form.titles || []).length > 0 && (
                  <p className="text-xs text-muted-foreground mt-1">{(form.titles || []).length} selected</p>
                )}
              </div>
              <div className="col-span-2">
                <Label className="text-xs text-muted-foreground mb-1 block">Line Item *</Label>
                <Input value={form.line_item} onChange={e => set('line_item', e.target.value)} placeholder="e.g. Rough-in shower valve" />
              </div>
              <div className="col-span-2">
                <Label className="text-xs text-muted-foreground mb-1 block">
                  Renovation Type{!editing && 's'} {!editing && <span className="text-primary font-normal">(select one or more)</span>}
                </Label>
                <div className="grid grid-cols-2 gap-1.5 border rounded-md p-2 bg-muted/20">
                  {RENOVATION_TYPES.map(t => (
                    <label key={t} className="flex items-center gap-2 text-sm cursor-pointer hover:text-foreground">
                      <input
                        type="checkbox"
                        className="rounded"
                        checked={(form.renovation_types || []).includes(t)}
                        onChange={() => toggleMulti('renovation_types', t)}
                      />
                      {t}
                    </label>
                  ))}
                </div>
                {!editing && form.renovation_types.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-1">{form.renovation_types.length} selected</p>
                )}
              </div>
              <div className="col-span-2">
                <Label className="text-xs text-muted-foreground mb-1 block">
                  Regions <span className="text-primary font-normal">(select one or more{editing ? ' — changes apply to all selected' : ''})</span>
                </Label>
                <div className="flex gap-3 flex-wrap border rounded-md p-2 bg-muted/20">
                  {ALL_REGIONS.map(r => (
                    <label key={r} className="flex items-center gap-2 text-sm cursor-pointer hover:text-foreground">
                      <input
                        type="checkbox"
                        className="rounded"
                        checked={(form.regions || []).includes(r)}
                        onChange={() => toggleMulti('regions', r)}
                      />
                      {r}
                    </label>
                  ))}
                </div>
                {!editing && form.regions.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-1">{form.regions.length} selected</p>
                )}
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Service Number</Label>
                <Input value={form.service_number} onChange={e => set('service_number', e.target.value)} placeholder="e.g. 101" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Unit Price ($)</Label>
                <Input type="number" min="0" step="0.01" value={form.unit_price} onChange={e => set('unit_price', e.target.value === '' ? '' : e.target.value)} />
              </div>
              <div className="col-span-2">
                <Label className="text-xs text-muted-foreground mb-1 block">Description</Label>
                <Textarea value={form.description} onChange={e => set('description', e.target.value)} rows={2} />
              </div>
            </div>

            <div className="border-t pt-4">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">French Translations (Quebec)</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={translating}
                  onClick={handleAutoTranslateFrench}
                  className="h-7 text-xs gap-1.5"
                >
                  {translating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Languages className="w-3.5 h-3.5" />}
                  {translating ? 'Translating…' : 'Auto-translate empty'}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <Label className="text-xs text-muted-foreground mb-1 block">Service Title (FR)</Label>
                  <Input value={form.title_fr} onChange={e => set('title_fr', e.target.value)} placeholder="Titre du service (français)" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <Label className="text-xs text-muted-foreground mb-1 block">Line Item (FR)</Label>
                  <Input value={form.line_item_fr} onChange={e => set('line_item_fr', e.target.value)} placeholder="Traduction française de l'élément" />
                </div>
                <div className="col-span-2">
                  <Label className="text-xs text-muted-foreground mb-1 block">Description (FR)</Label>
                  <Textarea value={form.description_fr} onChange={e => set('description_fr', e.target.value)} rows={2} placeholder="Description détaillée en français" />
                </div>
                {[
                  { label: 'Labour', desc: 'labour_description_fr' },
                  { label: 'Plumbing', desc: 'plumbing_description_fr' },
                  { label: 'Electrical', desc: 'electrical_description_fr' },
                  { label: 'HVAC', desc: 'hvac_description_fr' },
                ].map(({ label, desc }) => (
                  <div key={desc} className="col-span-2 sm:col-span-1">
                    <Label className="text-xs text-muted-foreground mb-1 block">{label} Description (FR)</Label>
                    <Input value={form[desc]} onChange={e => set(desc, e.target.value)} placeholder={`${label} (français)`} />
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t pt-4">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Cost Components</p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Labour', field: 'labour', desc: 'labour_description' },
                  { label: 'Plumbing', field: 'plumbing', desc: 'plumbing_description' },
                  { label: 'Electrical', field: 'electrical', desc: 'electrical_description' },
                  { label: 'HVAC', field: 'hvac', desc: 'hvac_description' },
                ].map(({ label, field, desc }) => (
                  <React.Fragment key={field}>
                    <div>
                      <Label className="text-xs text-muted-foreground mb-1 block">{label} ($)</Label>
                      <Input type="number" min="0" step="0.01" value={form[field]} onChange={e => set(field, e.target.value === '' ? '' : e.target.value)} />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground mb-1 block">{label} Description</Label>
                      <Input value={form[desc]} onChange={e => set(desc, e.target.value)} placeholder={`${label} work details`} />
                    </div>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving || !form.line_item.trim()} className="gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {saving ? 'Saving...' : editing ? 'Save Changes' : (() => {
  const tCount = (form.titles?.length > 0 ? form.titles.length : 1);
  const rtCount = form.renovation_types.length > 0 ? form.renovation_types.length : 1;
  const rCount = form.regions.length > 0 ? form.regions.length : 1;
  const total = tCount * rtCount * rCount;
  return total > 1 ? `Add Services (${total} records)` : 'Add Service';
})()}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
    </>
  );
}