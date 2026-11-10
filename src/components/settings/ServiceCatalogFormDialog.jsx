import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Loader2, Languages, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { ServiceTypeGroupedGrid, RenovationTypeGrid, RegionsGrid } from '@/components/settings/ServiceCatalogSelectionGrids';

const PARENT_TO_SUBREGIONS = {
  'Ontario': ['GTA', 'Ottawa'],
  'British Columbia': ['Vancouver - Mainland', 'Victoria', 'Kelowna'],
  'Alberta': ['Calgary', 'Edmonton', 'Red Deer'],
  'Quebec': ['Montreal', 'Quebec City'],
};
const isParentRegion = (region) => !!PARENT_TO_SUBREGIONS[region];

const EMPTY_FORM = {
  title: '', titles: [], line_item: '', renovation_types: [], regions: [], service_number: '',
  unit_price: 0, description: '', labour_description: '', plumbing_description: '',
  electrical_description: '', hvac_description: '',
  title_fr: '', line_item_fr: '', description_fr: '', labour_description_fr: '', plumbing_description_fr: '',
  electrical_description_fr: '', hvac_description_fr: '',
  labour: 0, plumbing: 0, electrical: 0, hvac: 0,
  _customTitle: '', _useCustom: false,
};

const FR_PAIRS = [
  ['title_fr', 'title'],
  ['line_item_fr', 'line_item'],
  ['description_fr', 'description'],
  ['labour_description_fr', 'labour_description'],
  ['plumbing_description_fr', 'plumbing_description'],
  ['electrical_description_fr', 'electrical_description'],
  ['hvac_description_fr', 'hvac_description'],
];

export default function ServiceCatalogFormDialog({ open, onOpenChange, editing, overrideSeed, serviceTypes, catalog, renovationToServiceTypes }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);

  // (Re)initialize the form whenever the dialog opens or the target changes.
  useEffect(() => {
    if (!open) return;
    if (overrideSeed) {
      setForm({ ...EMPTY_FORM, ...overrideSeed });
    } else if (editing) {
      setForm({
        title: editing.title || '',
        titles: editing.title ? [editing.title] : [],
        line_item: editing.line_item || '',
        renovation_types: editing.renovation_type ? [editing.renovation_type] : [],
        regions: editing.region ? [editing.region] : [],
        service_number: editing.service_number || '',
        unit_price: editing.unit_price || 0,
        description: editing.description || '',
        labour_description: editing.labour_description || '',
        plumbing_description: editing.plumbing_description || '',
        electrical_description: editing.electrical_description || '',
        hvac_description: editing.hvac_description || '',
        line_item_fr: editing.line_item_fr || '',
        description_fr: editing.description_fr || '',
        labour_description_fr: editing.labour_description_fr || '',
        plumbing_description_fr: editing.plumbing_description_fr || '',
        electrical_description_fr: editing.electrical_description_fr || '',
        hvac_description_fr: editing.hvac_description_fr || '',
        title_fr: editing.title_fr || '',
        labour: editing.labour || 0,
        plumbing: editing.plumbing || 0,
        electrical: editing.electrical || 0,
        hvac: editing.hvac || 0,
      });
    } else {
      setForm({ ...EMPTY_FORM, _customTitle: '' });
    }
  }, [open, editing, overrideSeed]);

  const set = useCallback((field, value) => setForm(p => ({ ...p, [field]: value })), []);

  const toggleMulti = useCallback((field, value) => {
    setForm(p => {
      const arr = p[field] || [];
      return { ...p, [field]: arr.includes(value) ? arr.filter(x => x !== value) : [...arr, value] };
    });
  }, []);

  // Toggle a service type in the multi-select. The renovation type is derived
  // from the service itself: added when a service is picked, and dropped once
  // no picked service belongs to it, so no stale renovation type is saved. The
  // custom title is tracked separately and merged into `titles` at save time.
  const onToggleService = useCallback((title, rt) => {
    setForm(p => {
      const arr = p.titles || [];
      const nextTitles = arr.includes(title) ? arr.filter(x => x !== title) : [...arr, title];
      let nextReno = p.renovation_types || [];
      if (nextTitles.includes(title)) {
        if (!nextReno.includes(rt)) nextReno = [...nextReno, rt];
      } else {
        const siblings = (renovationToServiceTypes?.[rt] || []).filter(t => t !== title);
        if (!nextTitles.some(t => siblings.includes(t))) nextReno = nextReno.filter(x => x !== rt);
      }
      return { ...p, titles: nextTitles, renovation_types: nextReno };
    });
  }, [renovationToServiceTypes]);
  // Toggle a renovation type. When deselecting, also remove all service types
  // that belong to that renovation so stale titles don't create bad combos.
  const onToggleReno = useCallback((rt) => {
    setForm(p => {
      const arr = p.renovation_types || [];
      const isOn = arr.includes(rt);
      const nextReno = isOn ? arr.filter(x => x !== rt) : [...arr, rt];
      let nextTitles = p.titles || [];
      if (isOn) {
        const servicesUnderRt = new Set(renovationToServiceTypes?.[rt] || []);
        nextTitles = nextTitles.filter(t => !servicesUnderRt.has(t));
      }
      return { ...p, renovation_types: nextReno, titles: nextTitles };
    });
  }, [renovationToServiceTypes]);
  const toggleRegion = useCallback((r) => toggleMulti('regions', r), [toggleMulti]);
  const onCustomTitleChange = useCallback((val) => setForm(p => ({ ...p, _customTitle: val })), []);
  const onToggleCustom = useCallback((checked) => setForm(p => ({ ...p, _useCustom: checked })), []);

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

  const logAudit = async (action, item, extra = {}) => {
    try {
      const me = user;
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

  const handleSave = async () => {
    if (!form.line_item.trim()) { toast.error('Line item name is required'); return; }
    if (!editing) {
      const allTitles = [
        ...(form.titles || []),
        ...(form._useCustom && (form._customTitle || '').trim() ? [(form._customTitle || '').trim()] : []),
      ];
      if (allTitles.length === 0) { toast.error('Please select at least one service type'); return; }
      if (form._useCustom && !(form._customTitle || '').trim()) { toast.error('Please enter a custom service type name'); return; }
      if (form.renovation_types.length === 0) { toast.error('Please select at least one renovation type'); return; }
    }
    setSaving(true);
    try {
      const frOverrides = await translateEmptyFrench(form);
      const formData = { ...form, ...frOverrides };
      ['unit_price', 'labour', 'plumbing', 'electrical', 'hvac'].forEach(f => {
        formData[f] = parseFloat(formData[f]) || 0;
      });
      if (Object.keys(frOverrides).length > 0) setForm(formData);

      if (editing) {
        const baseUpdate = { ...formData };
        ['renovation_types', 'regions', 'titles', '_customTitle', '_useCustom'].forEach(k => delete baseUpdate[k]);

        const lineItem = String(formData.line_item || '').trim();
        const oldLineItem = String(editing.line_item || '').trim();
        const customTitle = (formData._useCustom && String(formData._customTitle || '').trim()) ? String(formData._customTitle).trim() : '';
        const titlesToUse = [...new Set([
          ...(formData.titles && formData.titles.length ? formData.titles : [editing.title]),
          ...(customTitle ? [customTitle] : []),
        ].filter(Boolean))];
        const regionsToUse = formData.regions.length > 0 ? formData.regions : [editing.region || ''].filter(Boolean);

        // Every added service keeps the renovation type it belongs to; a custom
        // service type falls back to the renovation type picked in the form.
        const renoForTitle = (title) => (
          Object.keys(renovationToServiceTypes || {}).find(key => (renovationToServiceTypes[key] || []).includes(title))
          || formData.renovation_types[0]
          || editing.renovation_type
          || ''
        );

        // Read the current server rows for this line item so re-saving can never
        // add a combination that already exists elsewhere in the catalog.
        let related = [];
        try {
          const res = await base44.entities.Services.filter(
            { line_item: { $in: [...new Set([lineItem, oldLineItem].filter(Boolean))] } },
            { limit: 5000 }
          );
          related = res.items || [];
        } catch {
          related = (catalog || []).filter(c => c.line_item === lineItem || c.line_item === oldLineItem);
        }

        // The row being edited keeps its own service / renovation / region.
        await base44.entities.Services.update(editing.id, {
          ...baseUpdate,
          title: editing.title || baseUpdate.title,
          region: editing.region || '',
          renovation_type: editing.renovation_type || '',
        });

        let added = 0;
        let updated = 0;
        for (const title of titlesToUse) {
          const reno = renoForTitle(title);
          for (const region of regionsToUse) {
            if (title === editing.title && reno === editing.renovation_type && region === editing.region) continue;
            const match = related.find(c =>
              c.id !== editing.id &&
              c.title === title &&
              c.renovation_type === reno &&
              c.region === region &&
              (c.line_item === lineItem || c.line_item === oldLineItem)
            );
            if (match) {
              await base44.entities.Services.update(match.id, { ...baseUpdate, title, renovation_type: reno, region });
              updated += 1;
            } else {
              await base44.entities.Services.create({ ...baseUpdate, title, renovation_type: reno, region });
              added += 1;
            }
          }
        }

        const summary = [added ? `${added} added` : '', updated ? `${updated} updated` : ''].filter(Boolean).join(' · ');
        toast.success(summary ? `Service saved — ${summary}` : 'Service saved');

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
        const customTitle = (formData._useCustom && (formData._customTitle || '').trim()) ? (formData._customTitle || '').trim() : '';
        const allTitles = [
          ...(formData.titles || []),
          ...(formData.title && formData.title !== '__custom__' && !(formData.titles || []).includes(formData.title) ? [formData.title] : []),
          ...(customTitle ? [customTitle] : []),
        ];
        const titlesToUse = allTitles.length > 0 ? [...new Set(allTitles)] : [''];
        const renoTypesToUse = formData.renovation_types.length > 0 ? formData.renovation_types : [''];
        const regionsToUse = formData.regions.length > 0 ? formData.regions : [''];
        const baseData = { ...formData };
        delete baseData.renovation_types;
        delete baseData.regions;
        delete baseData.titles;
        delete baseData._customTitle;
        delete baseData._useCustom;
        // Build every title × renovation × region combo, then drop any combo
        // that already exists in the catalog (same title + line_item +
        // renovation_type + region) so re-adding an item doesn't spawn
        // duplicates. Also collapse accidental repeats within the selection.
        const seenKeys = new Set();
        const allCombos = titlesToUse.flatMap(title =>
          renoTypesToUse.flatMap(rt =>
            regionsToUse.map(r => ({ ...baseData, title, renovation_type: rt, region: r }))
          )
        );
        const existingKey = (c) => `${c.title}|||${c.line_item}|||${c.renovation_type}|||${c.region}`;
        const existingKeys = new Set((catalog || []).map(existingKey));
        // Authoritative server-side check: the in-memory `catalog` can be stale
        // between two rapid saves (the list refetch hasn't completed yet), which
        // is how duplicate combos slip in. Fetch the current server state for
        // this exact line_item and merge those keys so a second save can never
        // re-create a combo that already exists on the server.
        try {
          const serverPage = await base44.entities.Services.filter(
            { line_item: formData.line_item.trim() },
            { limit: 5000, fields: ['title', 'line_item', 'renovation_type', 'region'] }
          );
          (serverPage.items || []).forEach(s => existingKeys.add(existingKey(s)));
        } catch {}
        const combos = [];
        const skipped = [];
        for (const c of allCombos) {
          const key = existingKey(c);
          if (seenKeys.has(key) || existingKeys.has(key)) { skipped.push(c); continue; }
          seenKeys.add(key);
          combos.push(c);
        }
        if (combos.length === 0) {
          toast.info(`No new services created — ${skipped.length} duplicate${skipped.length !== 1 ? 's' : ''} already in the catalog`);
        } else {
          const created = await Promise.all(combos.map(c => base44.entities.Services.create(c)));
          const msg = skipped.length > 0
            ? `${combos.length} service${combos.length !== 1 ? 's' : ''} created · ${skipped.length} duplicate${skipped.length !== 1 ? 's' : ''} skipped`
            : `${combos.length} service${combos.length !== 1 ? 's' : ''} created`;
          toast.success(msg);
          await Promise.all(created.map(c => logAudit('created', c)));
        }
      }
      queryClient.invalidateQueries({ queryKey: ['servicesEntity'] });
      onOpenChange(false);
    } catch {
      toast.error('Failed to save service');
    } finally {
      setSaving(false);
    }
  };

  const isOverride = !!overrideSeed;

  const addLabel = useMemo(() => {
    const allTitles = [
      ...(form.titles || []),
      ...(form._useCustom && (form._customTitle || '').trim() ? [(form._customTitle || '').trim()] : []),
    ];
    const hasReno = form.renovation_types.length > 0;
    if (allTitles.length === 0 || !hasReno) return 'Add Service';
    const tCount = allTitles.length;
    const rCount = form.renovation_types.length;
    const regCount = form.regions.length > 0 ? form.regions.length : 1;
    const total = tCount * rCount * regCount;
    return total > 1 ? `Add Services (${total} records)` : 'Add Service';
  }, [form.titles, form._useCustom, form._customTitle, form.renovation_types, form.regions]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isOverride
              ? `Create Sub-region Override — ${form.regions[0]}`
              : editing
                ? 'Edit Service Item'
                : 'Add Service Item'}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {isOverride && (
            <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-md p-3 text-sm text-blue-800">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-blue-500" />
              <span>
                You are creating a <strong>{form.regions[0]}</strong> pricing override that will take priority over the parent <strong>{form._overrideParent}</strong> pricing for this line item. Adjust the price below before saving.
              </span>
            </div>
          )}
          {editing && isParentRegion(editing.region) && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-md p-3 text-sm text-amber-800">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
              <span>
                <strong>{editing.region}</strong> is a parent region. Sub-regions ({(PARENT_TO_SUBREGIONS[editing.region] || []).join(', ')}) that don't have their own override will inherit this price. To set a different price for a sub-region, use the <strong>Sub-region Override</strong> button on that row instead.
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <ServiceTypeGroupedGrid
              renovationToServiceTypes={renovationToServiceTypes}
              selectedTitles={form.titles || []}
              selectedRenoTypes={form.renovation_types}
              onToggleService={onToggleService}
              customValue={form._customTitle}
              onCustomChange={onCustomTitleChange}
              useCustom={form._useCustom || form.title === '__custom__'}
              onToggleCustom={onToggleCustom}
              lockedTitles={editing?.title ? [editing.title] : []}
            />
            <div className="col-span-2">
              <Label className="text-xs text-muted-foreground mb-1 block">Line Item *</Label>
              <Input value={form.line_item} onChange={e => set('line_item', e.target.value)} placeholder="e.g. Rough-in shower valve" />
            </div>
            {/* Renovation type is derived from the selected service types, so the
                picker is only needed for a custom service type, which has no
                category of its own to inherit. */}
            {form._useCustom && (
              <RenovationTypeGrid
                value={form.renovation_types}
                onToggle={onToggleReno}
              />
            )}
            <RegionsGrid
              value={form.regions}
              onToggle={toggleRegion}
              onSetRegions={(regions) => set('regions', regions)}
              editing={!!editing}
              lockedRegions={editing?.region ? [editing.region] : []}
            />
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
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || !form.line_item.trim()} className="gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? 'Saving...' : editing ? 'Save Changes' : addLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}