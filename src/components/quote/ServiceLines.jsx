import { fetchCompleteRecords } from '@/lib/kpiFetch';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Plus, Trash2, Search, CheckSquare, BookOpen, ChevronDown, ChevronRight, AlertTriangle, Lightbulb } from 'lucide-react';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';
import SuggestLineItemDialog from '@/components/quote/SuggestLineItemDialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ApprovalPill from '@/components/ApprovalPill';
import { CONSTRUCTION_ORDER, effectiveRenoType, adjustedUnitPrice } from '@/lib/quoteUtils';
import { regionMatches, regionMatchesWithFallback } from '@/lib/regionUtils';
import { toast } from 'sonner';
import LineItemWordingHover from '@/components/quote/LineItemWordingHover';
import { serviceKeyFor } from '@/lib/useServiceDescriptionPreferences';
import { dedupeLabels, buildCanonicalLookup, labelKey } from '@/lib/dedupeLabels';
import { useLanguage } from '@/lib/LanguageContext';

const ALL_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
const ALL_CATEGORIES = ['Labour', 'Plumbing', 'Electrical', 'HVAC', 'Custom'];


function ServiceLines({ serviceItems, setServiceItems, renovationType, region, isSalesRep, isPOOrderer, hidePrices, salesRepPriceAdjustment = 0, readOnly = false, canBypassApproval = false, showPriceAdjBadge = false, quoteId, quoteNumber, descriptionPreferences = {}, onOpenCatalog }) {
  // "Home Renos" resolves to the Full Kitchen Renovation catalog (no Services rows
  // are tagged "Home Renos" — they're tagged kitchen). Keep every other type as-is.
  const effectiveReno = effectiveRenoType(renovationType);
  const { label } = useLanguage();
  const [selectedIdxs, setSelectedIdxs] = useState(new Set());
  const [bulkMode, setBulkMode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null); // idx to delete
  const [bulkScopes, setBulkScopes] = useState([]);
  const [bulkCategory, setBulkCategory] = useState('');
  const [optionalGalleryOpen, setOptionalGalleryOpen] = useState(false);
  const [optionalSearch, setOptionalSearch] = useState('');
  const [optionalServiceType, setOptionalServiceType] = useState('');
  const [optionalExpanded, setOptionalExpanded] = useState(true);
  const [expandedRows, setExpandedRows] = useState(new Set());
  const [suggestOpen, setSuggestOpen] = useState(false);

  const toggleBulkMode = () => {
    setBulkMode(v => !v);
    setSelectedIdxs(new Set());
    setBulkScopes([]);
    setBulkCategory('');
  };

  const toggleSelect = (idx) => {
    setSelectedIdxs(prev => {
      const next = new Set(prev);
      next.has(idx) ? next.delete(idx) : next.add(idx);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedIdxs(new Set(serviceItems.map((_, i) => i)));
  };

  const applyBulk = () => {
    if (selectedIdxs.size === 0) return;
    setServiceItems(prev => {
      const updated = [...prev];
      selectedIdxs.forEach(idx => {
        if (bulkScopes.length > 0) updated[idx] = { ...updated[idx], assigned_scopes: bulkScopes };
        if (bulkCategory) updated[idx] = { ...updated[idx], category: bulkCategory };
      });
      return updated;
    });
    setSelectedIdxs(new Set());
    setBulkScopes([]);
    setBulkCategory('');
  };

  // Helper: returns true if a service number passes the "start from 10.10.11" gate,
  // OR if there is no service number (renovation-type-specific items like Tub to Shower)
  const passesServiceNumberGate = (serviceNum) => {
    if (!serviceNum) return true; // no number → always include
    return serviceNum.localeCompare('10.10.11', undefined, { numeric: true }) >= 0;
  };

  const { data: dependencies = [], isSuccess: dependenciesReady } = useQuery({
    queryKey: ['activeServiceDependencies'],
    queryFn: () => fetchCompleteRecords('ServiceDependency', { is_active: true }, { fields: ['id', 'created_date', 'service_number', 'depends_on_service_number', 'error_message', 'is_active'] }),
  });


  const { data: catalog = [] } = useQuery({
    queryKey: ['servicesEntity', effectiveReno, dependencies.map(d => d.depends_on_service_number).sort().join(',')],
    enabled: !!effectiveReno && dependenciesReady,
    queryFn: async () => {
      // Read this renovation plus universal rows and dependency targets.
      // No full-catalog download per renovation type; cursor pages are complete.
      const alternatives = [
        { renovation_type: { $in: [effectiveReno, 'All', '', null] } },
        { renovation_type: { $exists: false } },
      ];
      const dependencyNumbers = dependencies.flatMap(d => [d.service_number, d.depends_on_service_number]).filter(Boolean);
      if (dependencyNumbers.length) alternatives.push({ service_number: { $in: dependencyNumbers } });
      const rows = await fetchCompleteRecords('Services', effectiveReno ? { $or: alternatives } : {}, { fields: ['id', 'created_date', 'updated_date', 'service_number', 'renovation_type', 'title', 'line_item', 'description', 'unit_price', 'region', 'plumbing', 'labour', 'electrical', 'hvac', 'plumbing_description', 'labour_description', 'electrical_description', 'hvac_description'] });
      const merged = new Map(rows.map(item => [item.id, item]));
      return [...merged.values()].map(item => ({
        id: item.id,
        service_type: item.title,
        line_item: item.line_item,
        renovation_type: item.renovation_type,
        region: item.region,
        service_number: item.service_number,
        unit_price: item.unit_price || 0,
        description: item.description || '',
        labour_description: item.labour_description || '',
        plumbing_description: item.plumbing_description || '',
        electrical_description: item.electrical_description || '',
        hvac_description: item.hvac_description || '',
        plumbing: item.plumbing || 0,
        labour: item.labour || 0,
        electrical: item.electrical || 0,
        hvac: item.hvac || 0,
      }));
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,

  });

  // Persist catalog so dropdowns never go blank during background re-fetches
  const [persistedCatalog, setPersistedCatalog] = useState([]);
  useEffect(() => {
    if (catalog.length > 0) {
      setPersistedCatalog(catalog);
    }
  }, [catalog]);
  const safeCatalog = catalog.length > 0 ? catalog : persistedCatalog;

  // Personal description preferences: when a catalog item is added, use the
  // signed-in user's saved wording for that service instead of the catalog
  // description. The preference applies to the main description and to the
  // trade descriptions this item carries (mirroring the Quote Builder's
  // description-edit sync, so scope docs reflect the user's wording).
  const descFieldsFor = (catalogItem) => {
    const base = {
      description: catalogItem.description || '',
      labour_description: catalogItem.labour_description || '',
      plumbing_description: catalogItem.plumbing_description || '',
      electrical_description: catalogItem.electrical_description || '',
      hvac_description: catalogItem.hvac_description || '',
    };
    const pref = descriptionPreferences[serviceKeyFor(catalogItem)];
    if (!pref || typeof pref !== 'string' || !pref.trim()) return base;
    const fields = { ...base, description: pref };
    if ((catalogItem.labour || 0) > 0) fields.labour_description = pref;
    if ((catalogItem.plumbing || 0) > 0) fields.plumbing_description = pref;
    if ((catalogItem.electrical || 0) > 0) fields.electrical_description = pref;
    if ((catalogItem.hvac || 0) > 0) fields.hvac_description = pref;
    return fields;
  };

  // Note: the rep's price adjustment is baked in ONCE when a catalog line item is
  // added to the quote (see the line_item_name / optional-gallery / bulk-add insert
  // paths below), not retroactively on open. This keeps existing quotes at their
  // saved prices — changing service_price_adjustment_pct on a user only affects
  // line items added to new quotes from that point forward.


  const ELECTRICAL_MIN_AMOUNT = 795;
  // Auto-added electrical permits are fee line items, not "performed work" — exclude them
  // from the electrical minimum check so the $795 floor applies only to real electrical scope.
  const electricalPermitNums = new Set(
    dependencies.map(d => String(d.depends_on_service_number)).filter(Boolean)
  );
  const isElectricalPermit = (s) => {
    const sNum = s.service_number
      || safeCatalog.find(c => c.line_item === s.line_item_name)?.service_number;
    return !!sNum && electricalPermitNums.has(String(sNum));
  };
  const electricalTotal = serviceItems
    .filter(s => s.category === 'Electrical' && !isElectricalPermit(s))
    .reduce((sum, s) => sum + (s.total_price || 0), 0);
  const showElectricalMinWarning = electricalTotal > 0 && electricalTotal < ELECTRICAL_MIN_AMOUNT;

  const PLUMBING_MIN_AMOUNT = 750;
  const PLUMBING_LABOUR_FEE = 350;
  const PLUMBING_MIN_LABOUR_FEE_NAME = 'Plumbing Minimum Labour Fee';
  // The $750 plumbing minimum applies to any line item with a populated
  // plumbing trade description, regardless of its displayed category — so a
  // multi-trade row (e.g. Labour) that carries plumbing scope still counts.
  const plumbingTotal = serviceItems
    .filter(s => s.line_item_name !== PLUMBING_MIN_LABOUR_FEE_NAME &&
      String(s.plumbing_description || '').trim() !== '')
    .reduce((sum, s) => sum + (s.total_price || 0), 0);
  const hasTubShowerAreaItem = serviceItems.some(s => s.line_item_name && (
    (s.service_type || '').toLowerCase().includes('tub') ||
    (s.category || '').toLowerCase().includes('tub') ||
    (s.line_item_name || '').toLowerCase().includes('tub/shower area')
  ));
  const showPlumbingMinWarning = plumbingTotal > 0 && plumbingTotal < PLUMBING_MIN_AMOUNT && !hasTubShowerAreaItem;

  // Auto-add/remove the $350 Labour fee when plumbing minimum is triggered
  useEffect(() => {
    const hasLabourFee = serviceItems.some(s => s.line_item_name === PLUMBING_MIN_LABOUR_FEE_NAME);
    if (showPlumbingMinWarning && !hasLabourFee) {
      setServiceItems(prev => [...prev, {
        _key: `plumbing-min-labour-fee-${Date.now()}`,
        category: 'Labour',
        service_type: 'Labour',
        line_item_name: PLUMBING_MIN_LABOUR_FEE_NAME,
        description: 'Labour fee applied when plumbing services do not meet the $750 minimum.',
        quantity: 1,
        unit_price: 0,
        total_price: 0,
        is_custom: false,
        is_optional: false,
        approval_status: 'N/A',
        sort_order: CONSTRUCTION_ORDER.indexOf('Labour') + 1,
        quote_id: '',
        scope_labour_prices: { Labour: PLUMBING_LABOUR_FEE, Plumbing: 0, Electrical: 0, HVAC: 0 },
      }]);
    } else if (!showPlumbingMinWarning && hasLabourFee) {
      setServiceItems(prev => prev.filter(s => s.line_item_name !== PLUMBING_MIN_LABOUR_FEE_NAME));
    }
  }, [showPlumbingMinWarning]);

  const addRow = () => {
    setServiceItems(prev => [...prev, {
      _key: Date.now(),
      category: '',
      service_type: '',
      line_item_name: '',
      description: '',
      labour_description: '',
      plumbing_description: '',
      electrical_description: '',
      hvac_description: '',
      quantity: 1,
      unit_price: 0,
      total_price: 0,
      is_custom: false,
      approval_status: 'N/A',
      sort_order: 0,
      quote_id: '',
      scope_labour_prices: { Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 },
    }]);
  };

  // Get unique service_type values from safeCatalog (persisted) to prevent dropdown clearing during re-fetches
  const filteredServiceTypes = safeCatalog
    .filter(c => {
      const matchRenovation = !c.renovation_type || c.renovation_type === 'All' || !effectiveReno || c.renovation_type === effectiveReno;
      const matchRegion = regionMatchesWithFallback(c.region, region);
      return matchRenovation && matchRegion && c.service_type;
    })
    .map(c => c.service_type);

  // Also include service_types already used on existing items so saved rows never lose their label
  const existingServiceTypes = serviceItems.map(s => s.service_type).filter(Boolean);
  // Fallback: if reno-type filter yields nothing but catalog has loaded, show all catalog service types
  const allCatalogServiceTypes = safeCatalog
    .filter(c => regionMatchesWithFallback(c.region, region) && c.service_type)
    .map(c => c.service_type);

  const baseServiceTypes = filteredServiceTypes.length > 0
    ? filteredServiceTypes
    : allCatalogServiceTypes.length > 0 ? allCatalogServiceTypes : [];

  // Dedupe case/whitespace variants (e.g. "Add ons / custom finishes" and
  // "Add ons / Custom Finishes") into a single dropdown option, and build a
  // lookup that maps any legacy-cased saved row to that canonical option so a
  // row created before the catalog normalization still resolves correctly.
  const availableServiceTypes = dedupeLabels([...baseServiceTypes, ...existingServiceTypes, 'Custom']).sort((a, b) => {
    const aIdx = CONSTRUCTION_ORDER.indexOf(a);
    const bIdx = CONSTRUCTION_ORDER.indexOf(b);
    return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
  });
  const canonicalFor = buildCanonicalLookup(availableServiceTypes);

  const updateRow = (idx, field, value) => {
    setServiceItems(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], [field]: value };

      // When service_type changes — reset line item
      if (field === 'service_type') {
        updated[idx].line_item_name = '';
        updated[idx].description = '';
        updated[idx].unit_price = 0;
        updated[idx].total_price = 0;
        updated[idx].category = '';
        updated[idx].is_custom = value === 'Custom';
        // Only reset approval status if switching TO Custom (needs approval) or FROM Custom to catalog item (N/A)
        // If already Approved and staying Custom, keep Approved
        const wasCustom = updated[idx].is_custom;
        const isNowCustom = value === 'Custom';
        if (wasCustom && isNowCustom && updated[idx].approval_status === 'Approved') {
          // Keep Approved if still custom
        } else {
          updated[idx].approval_status = isNowCustom ? (canBypassApproval ? 'Approved' : 'Pending') : 'N/A';
        }
        updated[idx].sort_order = CONSTRUCTION_ORDER.indexOf(value) + 1;
      }

      // When category changes manually (kept for custom items)
      if (field === 'category') {
        updated[idx].line_item_name = '';
        updated[idx].description = '';
        updated[idx].unit_price = 0;
        updated[idx].total_price = 0;
        updated[idx].is_custom = value === 'Custom';
        // Preserve approval status if already approved and staying custom
        const wasCustom = updated[idx].is_custom;
        const isNowCustom = value === 'Custom';
        if (wasCustom && isNowCustom && updated[idx].approval_status === 'Approved') {
          // Keep Approved if still custom
        } else {
          updated[idx].approval_status = isNowCustom ? (canBypassApproval ? 'Approved' : 'Pending') : 'N/A';
        }
        updated[idx].sort_order = CONSTRUCTION_ORDER.indexOf(value) + 1;
      }

      // When line item selected from catalog — auto-set category + description + price
      if (field === 'line_item_name') {
      const catalogItem = safeCatalog.find(c => {
        const matchItem = c.line_item === value || c.name === value;
        const matchServiceType = !updated[idx].service_type || labelKey(c.service_type) === labelKey(updated[idx].service_type);
        const matchRenovation = !c.renovation_type || c.renovation_type === 'All' || !effectiveReno || c.renovation_type === effectiveReno;
        const matchRegion = regionMatchesWithFallback(c.region, region);
        return matchItem && matchServiceType && matchRenovation && matchRegion;
      });
        if (catalogItem) {
          const autoServiceType = catalogItem.service_type || updated[idx].service_type;
          const autoCategory = catalogItem.service_type || catalogItem.title || updated[idx].category;
          updated[idx].service_type = autoServiceType;
          updated[idx].category = autoCategory;
          updated[idx].is_custom = false;
          // Switching from custom to catalog item — reset to N/A
          updated[idx].approval_status = 'N/A';
          updated[idx].sort_order = CONSTRUCTION_ORDER.indexOf(autoCategory) + 1;
          updated[idx].service_number = catalogItem.service_number ? String(catalogItem.service_number) : '';
          Object.assign(updated[idx], descFieldsFor(catalogItem));
          if (updated[idx].approval_status !== 'Approved') {
            const basePrice = catalogItem.unit_price ?? catalogItem.default_unit_price ?? 0;
            const computedPrice = adjustedUnitPrice(basePrice, salesRepPriceAdjustment, catalogItem.renovation_type);
            updated[idx].unit_price = computedPrice;
          }
          // Populate scope_labour_prices from catalog
          updated[idx].scope_labour_prices = {
            Labour: catalogItem.labour || 0,
            Plumbing: catalogItem.plumbing || 0,
            Electrical: catalogItem.electrical || 0,
            HVAC: catalogItem.hvac || 0,
          };

          // Auto-add the parent permit (e.g. Electrical Permit) when a dependent
          // catalog item (pot lights, heated floor, …) is selected. Without the
          // parent on the quote, the QuotePreview's isDependentService filter hides
          // the child — which is why electrical labor items go missing in the
          // preview even though they show in the builder.
          const selectedServiceNum = catalogItem.service_number ? String(catalogItem.service_number) : '';
          if (selectedServiceNum) {
            const dep = dependencies.find(d => String(d.service_number) === selectedServiceNum);
            if (dep && dep.depends_on_service_number) {
              const permitServiceNum = String(dep.depends_on_service_number);
              const permitCatalogItem = safeCatalog.find(c => String(c.service_number) === permitServiceNum);
              if (permitCatalogItem) {
                const permitAlreadyExists = updated.some(s =>
                  String(s.service_number) === permitServiceNum ||
                  s.line_item_name === permitCatalogItem.line_item
                );
                if (!permitAlreadyExists) {
                  const permitPrice = (permitCatalogItem.unit_price ?? 0) * (1 + salesRepPriceAdjustment / 100);
                  updated.push({
                    _key: Date.now() + 1,
                    category: permitCatalogItem.service_type,
                    service_type: permitCatalogItem.service_type,
                    line_item_name: permitCatalogItem.line_item,
                    description: permitCatalogItem.description || '',
                    labour_description: permitCatalogItem.labour_description || '',
                    plumbing_description: permitCatalogItem.plumbing_description || '',
                    electrical_description: permitCatalogItem.electrical_description || '',
                    hvac_description: permitCatalogItem.hvac_description || '',
                    quantity: 1,
                    unit_price: permitPrice,
                    total_price: permitPrice,
                    is_custom: false,
                    is_optional: false,
                    approval_status: 'N/A',
                    sort_order: CONSTRUCTION_ORDER.indexOf(permitCatalogItem.service_type) + 1,
                    service_number: permitServiceNum,
                    quote_id: '',
                    scope_labour_prices: {
                      Labour: permitCatalogItem.labour || 0,
                      Plumbing: permitCatalogItem.plumbing || 0,
                      Electrical: permitCatalogItem.electrical || 0,
                      HVAC: permitCatalogItem.hvac || 0,
                    },
                  });
                  toast.info(`"${permitCatalogItem.line_item}" added automatically.`);
                }
              }
            }
          }
        }
        updated[idx].total_price = (updated[idx].quantity || 0) * (updated[idx].unit_price || 0);
      }

      // Recalculate total for qty/price changes
      if (['quantity', 'unit_price'].includes(field)) {
        updated[idx].total_price = (updated[idx].quantity || 0) * (updated[idx].unit_price || 0);
        // Editing the unit price of an already-Approved custom item invalidates
        // the prior approval. Approvers (canBypassApproval) keep it Approved and
        // sync approved_unit_price to the new value so they never diverge;
        // everyone else reverts to Pending so the change is re-queued for
        // approval on save (the create-event Pending notify path handles it).
        if (field === 'unit_price' && updated[idx].is_custom && updated[idx].approval_status === 'Approved') {
          if (canBypassApproval) {
            updated[idx].approved_unit_price = updated[idx].unit_price;
          } else {
            updated[idx].approval_status = 'Pending';
            updated[idx].approved_unit_price = null;
            updated[idx].approved_by = null;
            updated[idx].approved_at = null;
          }
        }
      }

      return updated;
    });
  };

  const removeRow = (idx) => {
    setServiceItems(prev => prev.filter((_, i) => i !== idx));
  };

  // Auto-append a blank row when the last non-optional row has a line_item_name filled in
  const prevLastItemKey = React.useRef(null);
  useEffect(() => {
    if (readOnly) return;
    const lastRegular = serviceItems.filter(s => !s.is_optional).slice(-1)[0];
    if (!lastRegular) return;
    const lastKey = lastRegular._key || lastRegular.id;
    if (lastRegular.line_item_name && lastKey !== prevLastItemKey.current) {
      prevLastItemKey.current = lastKey;
      setServiceItems(prev => {
        const lastItem = prev.filter(s => !s.is_optional).slice(-1)[0];
        if (!lastItem?.line_item_name) return prev; // already has a blank at end
        return [...prev, {
          _key: Date.now(),
          category: '',
          service_type: '',
          line_item_name: '',
          description: '',
          labour_description: '',
          plumbing_description: '',
          electrical_description: '',
          hvac_description: '',
          quantity: 1,
          unit_price: 0,
          total_price: 0,
          is_custom: false,
          approval_status: 'N/A',
          sort_order: 0,
          quote_id: '',
          scope_labour_prices: { Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 },
        }];
      });
    }
  }, [serviceItems, readOnly]);

  const autoExpandRow = (rowKey, description) => {
    if (description) {
      setExpandedRows(prev => { const next = new Set(prev); next.add(rowKey); return next; });
    }
  };

  const [savingDefaultKey, setSavingDefaultKey] = useState(null);
  // Explicitly save the current description as the signed-in rep's personal
  // default for this service (reused on their future quotes). Opt-in only — the
  // quote save no longer auto-writes personal defaults, so a one-off wording
  // tweak stays quote-specific unless the rep deliberately saves it here.
  const saveDescriptionAsDefault = async (item, rowKey) => {
    if (!item.line_item_name || item.is_custom) return;
    setSavingDefaultKey(rowKey);
    try {
      await base44.functions.invoke('saveServiceDescriptionPreferences', {
        preferences: [{
          service_key: serviceKeyFor({ service_number: item.service_number, line_item: item.line_item_name, renovation_type: renovationType, region }),
          service_number: item.service_number || '',
          line_item: item.line_item_name,
          renovation_type: renovationType,
          region,
          description: item.description || '',
        }],
      });
      toast.success('Saved as your default for this service');
    } catch (e) {
      toast.error('Could not save default');
    } finally {
      setSavingDefaultKey(null);
    }
  };

  const addOptionalFromCatalog = (catalogItem) => {
    const basePrice = catalogItem.unit_price ?? 0;
    const computedPrice = adjustedUnitPrice(basePrice, salesRepPriceAdjustment, catalogItem.renovation_type);
    const selectedServiceNum = catalogItem.service_number ? String(catalogItem.service_number) : null;

    setServiceItems(prev => {
      const updated = [...prev, {
        _key: Date.now(),
        category: catalogItem.service_type || 'Custom',
        service_type: catalogItem.service_type || '',
        line_item_name: catalogItem.line_item || '',
        ...descFieldsFor(catalogItem),
        quantity: 1,
        unit_price: computedPrice,
        total_price: computedPrice,
        is_custom: false,
        is_optional: true,
        approval_status: 'N/A',
        sort_order: 999,
        quote_id: '',
        scope_labour_prices: {
          Labour: catalogItem.labour || 0,
          Plumbing: catalogItem.plumbing || 0,
          Electrical: catalogItem.electrical || 0,
          HVAC: catalogItem.hvac || 0,
        },
      }];

      // Auto-add electrical permit if dependency requires it
      if (selectedServiceNum) {
        const dep = dependencies.find(d => String(d.service_number) === selectedServiceNum);
        if (dep) {
          const permitServiceNum = String(dep.depends_on_service_number);
          const permitCatalogItem = catalog.find(c => String(c.service_number) === permitServiceNum);
          if (permitCatalogItem && permitCatalogItem.service_type === 'Electrical') {
            const permitAlreadyExists = updated.some(s => String(s.service_number) === permitServiceNum || (permitCatalogItem && s.line_item_name === permitCatalogItem.line_item));
            if (!permitAlreadyExists) {
              const permitPrice = (permitCatalogItem.unit_price ?? 0) * (1 + salesRepPriceAdjustment / 100);
              updated.push({
                _key: Date.now() + 1,
                category: permitCatalogItem.service_type,
                service_type: permitCatalogItem.service_type,
                line_item_name: permitCatalogItem.line_item,
                description: permitCatalogItem.description || '',
                labour_description: permitCatalogItem.labour_description || '',
                plumbing_description: permitCatalogItem.plumbing_description || '',
                electrical_description: permitCatalogItem.electrical_description || '',
                hvac_description: permitCatalogItem.hvac_description || '',
                quantity: 1,
                unit_price: permitPrice,
                total_price: permitPrice,
                is_custom: false,
                is_optional: true,
                approval_status: 'N/A',
                sort_order: 999,
                service_number: permitServiceNum,
                quote_id: '',
                scope_labour_prices: {
                  Labour: permitCatalogItem.labour || 0,
                  Plumbing: permitCatalogItem.plumbing || 0,
                  Electrical: permitCatalogItem.electrical || 0,
                  HVAC: permitCatalogItem.hvac || 0,
                },
              });
              toast.info(`"${permitCatalogItem.line_item}" added automatically.`);
            }
          } else if (permitCatalogItem) {
            toast.warning(dep.error_message || `"${permitCatalogItem.line_item}" is required for this service. Please add it manually.`);
          }
        }
      }

      return updated;
    });
  };

  const addCustomOptionalItem = () => {
    setServiceItems(prev => [...prev, {
      _key: Date.now(),
      category: 'Custom',
      service_type: 'Custom',
      line_item_name: '',
      description: '',
      quantity: 1,
      unit_price: 0,
      total_price: 0,
      is_custom: true,
      is_optional: true,
      approval_status: 'N/A',
      sort_order: 999,
      quote_id: '',
      scope_labour_prices: { Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 },
    }]);
  };

  const getFilteredCatalog = (serviceType) => {
    const key = labelKey(serviceType);
    return safeCatalog.filter(c => {
      const matchServiceType = key && labelKey(c.service_type) === key;
      const matchRenovation = !c.renovation_type || c.renovation_type === 'All' || !effectiveReno || c.renovation_type === effectiveReno;
      const matchRegion = regionMatchesWithFallback(c.region, region);
      return matchServiceType && matchRenovation && matchRegion;
    });
  };

  // Searchable Line Item component
  function LineItemSearch({ item, idx }) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [focusedIndex, setFocusedIndex] = useState(-1);
    const containerRef = useRef(null);
    const listRef = useRef(null);
    const catalogItems = getFilteredCatalog(item.service_type);
    const filtered = catalogItems.filter(c => {
      if (!search) return true;
      const s = search.toLowerCase();
      return (c.line_item || c.name || '').toLowerCase().includes(s)
        || (c.description || '').toLowerCase().includes(s)
        || (c.service_number?.toString() || '').includes(s);
    });

    // Check if current item has a dependency
    const itemDependency = dependencies.find(d => d.service_number === item.service_number);
    const isDependencySatisfied = !itemDependency || 
      serviceItems.some(s => s.service_number === itemDependency.depends_on_service_number);

    useEffect(() => {
      const handler = (e) => {
        if (containerRef.current && !containerRef.current.contains(e.target)) {
          setOpen(false);
          setSearch('');
          setFocusedIndex(-1);
        }
      };
      document.addEventListener('mousedown', handler);
      return () => document.removeEventListener('mousedown', handler);
    }, []);

    // Reset focused index when search changes or dropdown opens
    useEffect(() => {
      setFocusedIndex(-1);
    }, [search, open]);

    // Scroll focused item into view
    useEffect(() => {
      if (focusedIndex >= 0 && listRef.current) {
        const focusedElement = listRef.current.children[focusedIndex];
        if (focusedElement) {
          focusedElement.scrollIntoView({ block: 'nearest' });
        }
      }
    }, [focusedIndex]);

    // Helper to get line item name from service number
    const getLineItemName = (serviceNumber) => {
      const catalogItem = catalog.find(c => String(c.service_number) === String(serviceNumber));
      return catalogItem?.line_item || catalogItem?.name || serviceNumber;
    };

    return (
      <div ref={containerRef} className="relative">
        <div
          className={`h-9 flex items-center justify-between px-3 rounded-md border text-sm cursor-pointer hover:bg-accent/10 transition-colors gap-2 ${!isDependencySatisfied && item.line_item_name ? 'border-red-400 bg-red-50' : 'border-input bg-transparent'}`}
          onClick={() => { if (item.service_type) { setOpen(o => !o); setSearch(''); } }}
        >
          <span className={`truncate flex-1 ${!isDependencySatisfied && item.line_item_name ? 'text-red-700' : item.line_item_name ? 'text-foreground' : 'text-muted-foreground'}`}>
            {item.line_item_name || (item.service_type ? 'Select line item' : 'Select service first')}
          </span>
          {!isDependencySatisfied && item.line_item_name
            ? <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0" />
            : <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          }
        </div>
        {open && item.service_type && (
          <div className="fixed z-50 bg-popover border border-border rounded-md shadow-lg min-w-[400px] max-w-[700px]" style={(() => {
            const rect = containerRef.current?.getBoundingClientRect();
            const DROPDOWN_HEIGHT = 280;
            const spaceBelow = rect ? window.innerHeight - rect.bottom : 0;
            const openUpward = rect ? spaceBelow < DROPDOWN_HEIGHT && rect.top > DROPDOWN_HEIGHT : false;
            return {
              top: openUpward ? Math.max(8, rect.top - DROPDOWN_HEIGHT - 4) : (rect ? rect.bottom + 4 : 0),
              left: rect ? rect.left : 0,
              maxHeight: DROPDOWN_HEIGHT,
            };
          })()}>
            <div className="p-2 border-b">
              <Input
                autoFocus
                placeholder="Search line items..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setFocusedIndex(prev => Math.min(prev + 1, filtered.length - 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setFocusedIndex(prev => Math.max(prev - 1, 0));
                  } else if (e.key === 'Enter' && focusedIndex >= 0) {
                    e.preventDefault();
                    const selected = filtered[focusedIndex];
                    if (selected) {
                      const depForSelected = dependencies.find(d => String(d.service_number) === String(selected.service_number));
                      const isSelectedDepSatisfied = !depForSelected || serviceItems.some(s => String(s.service_number) === String(depForSelected.depends_on_service_number));
                      if (!isSelectedDepSatisfied) {
                        toast.error(`"${getLineItemName(depForSelected.depends_on_service_number)}" must be added before selecting this item.`);
                        return;
                      }
                      const selectedServiceNum = selected.service_number ? String(selected.service_number) : null;
                      // `selected` is already the exact catalog row the user clicked
                      // (it came from getFilteredCatalog(item.service_type)), so use it
                      // directly. Re-finding by service_number can resolve to the wrong
                      // category for renovation types that repeat the same line item
                      // across multiple area categories (e.g. Tile Install), which is
                      // what caused Backsplash picks to flip the row to Tub Enclosure.
                      const selectedCatalogItem = selected;
                      const autoServiceType = selectedCatalogItem?.service_type || serviceItems[idx]?.service_type;
                      const basePrice = selectedCatalogItem?.unit_price ?? 0;
                      const computedPrice = adjustedUnitPrice(basePrice, salesRepPriceAdjustment, selectedCatalogItem?.renovation_type);
                      setServiceItems(prev => {
                        const updated = [...prev];
                        updated[idx] = {
                          ...updated[idx],
                          line_item_name: selected.line_item || selected.name,
                          service_type: autoServiceType,
                          category: autoServiceType,
                          is_custom: false,
                          approval_status: 'N/A',
                          sort_order: CONSTRUCTION_ORDER.indexOf(autoServiceType) + 1,
                          service_number: selectedServiceNum,
                          unit_price: computedPrice,
                          total_price: computedPrice * (updated[idx]?.quantity || 1),
                          ...descFieldsFor(selectedCatalogItem),
                          scope_labour_prices: {
                            Labour: selectedCatalogItem?.labour || 0,
                            Plumbing: selectedCatalogItem?.plumbing || 0,
                            Electrical: selectedCatalogItem?.electrical || 0,
                            HVAC: selectedCatalogItem?.hvac || 0,
                          },
                        };

                        // Handle dependencies: auto-add Electrical permits only; block for others
                        const dep = dependencies.find(d => String(d.service_number) === selectedServiceNum);
                        if (dep) {
                          const permitServiceNum = String(dep.depends_on_service_number);
                          const permitCatalogItem = catalog.find(cat => String(cat.service_number) === permitServiceNum);
                          if (permitCatalogItem) {
                            const permitAlreadyExists = updated.some(s => String(s.service_number) === permitServiceNum || (permitCatalogItem && s.line_item_name === permitCatalogItem.line_item));
                            if (!permitAlreadyExists) {
                              if (permitCatalogItem.service_type === 'Electrical') {
                                const permitPrice = (permitCatalogItem.unit_price ?? 0) * (1 + salesRepPriceAdjustment / 100);
                                updated.push({
                                  _key: Date.now() + 1,
                                  category: permitCatalogItem.service_type,
                                  service_type: permitCatalogItem.service_type,
                                  line_item_name: permitCatalogItem.line_item,
                                  description: permitCatalogItem.description || '',
                                  labour_description: permitCatalogItem.labour_description || '',
                                  plumbing_description: permitCatalogItem.plumbing_description || '',
                                  electrical_description: permitCatalogItem.electrical_description || '',
                                  hvac_description: permitCatalogItem.hvac_description || '',
                                  quantity: 1,
                                  unit_price: permitPrice,
                                  total_price: permitPrice,
                                  is_custom: false,
                                  is_optional: !!item.is_optional,
                                  approval_status: 'N/A',
                                  sort_order: item.is_optional ? 999 : (CONSTRUCTION_ORDER.indexOf(permitCatalogItem.service_type) + 1),
                                  service_number: permitServiceNum,
                                  quote_id: '',
                                  scope_labour_prices: {
                                    Labour: permitCatalogItem.labour || 0,
                                    Plumbing: permitCatalogItem.plumbing || 0,
                                    Electrical: permitCatalogItem.electrical || 0,
                                    HVAC: permitCatalogItem.hvac || 0,
                                  },
                                });
                                toast.info(`"${permitCatalogItem.line_item}" added automatically.`);
                              } else {
                                // Non-Electrical: block selection, user must add dependency manually
                                toast.error(`You must first add "${permitCatalogItem.line_item}" before selecting this item.`);
                                return updated;
                              }
                            }
                          }
                        }

                        return updated;
                      });
                      const rowKey = serviceItems[idx]?._key || serviceItems[idx]?.id || idx;
                      autoExpandRow(rowKey, selectedCatalogItem?.description);
                      setOpen(false);
                      setSearch('');
                    }
                  } else if (e.key === 'Escape') {
                    setOpen(false);
                    setSearch('');
                  }
                }}
                className="h-8 text-sm"
                onClick={e => e.stopPropagation()}
              />
            </div>
            <div ref={listRef} className="max-h-48 overflow-y-auto" role="listbox">
              {filtered.length === 0 ? (
                <div className="px-3 py-2 text-sm text-muted-foreground">No items found</div>
              ) : (
                filtered.map((c, index) => {
                  const isFocused = index === focusedIndex;
                  const depForItem = dependencies.find(d => String(d.service_number) === String(c.service_number));
                  const isDepSatisfied = !depForItem || serviceItems.some(s => String(s.service_number) === String(depForItem.depends_on_service_number));
                  const requiredItemName = depForItem ? getLineItemName(depForItem.depends_on_service_number) : null;

                  return (
                    <div
                      key={c.id}
                      role="option"
                      aria-selected={isFocused}
                      className={`px-3 py-2 text-sm transition-colors cursor-pointer ${!isDepSatisfied ? 'border-l-2 border-amber-300 bg-amber-50/60 hover:bg-amber-100' : `hover:bg-accent hover:text-accent-foreground ${item.line_item_name === (c.line_item || c.name) ? 'bg-accent/50 font-medium' : ''} ${isFocused ? 'bg-accent text-accent-foreground' : ''}`}`}
                      onMouseDown={e => {
                        e.preventDefault();
                        // If dependency unmet, auto-add the permit first then select this item
                        if (!isDepSatisfied && depForItem) {
                          const permitServiceNum = String(depForItem.depends_on_service_number);
                          const permitCatalogItem = catalog.find(cat => String(cat.service_number) === permitServiceNum);
                          if (permitCatalogItem) {
                            if (permitCatalogItem.service_type === 'Electrical') {
                              // Electrical: auto-add as before
                              const permitAlreadyExists = serviceItems.some(s => String(s.service_number) === permitServiceNum || (permitCatalogItem && s.line_item_name === permitCatalogItem.line_item));
                              if (!permitAlreadyExists) {
                                const permitPrice = (permitCatalogItem.unit_price ?? 0) * (1 + salesRepPriceAdjustment / 100);
                                setServiceItems(prev => {
                                  if (prev.some(s => String(s.service_number) === permitServiceNum)) return prev;
                                  return [...prev, {
                                    _key: Date.now() + 2,
                                    category: permitCatalogItem.service_type,
                                    service_type: permitCatalogItem.service_type,
                                    line_item_name: permitCatalogItem.line_item,
                                    description: permitCatalogItem.description || '',
                                    labour_description: permitCatalogItem.labour_description || '',
                                    plumbing_description: permitCatalogItem.plumbing_description || '',
                                    electrical_description: permitCatalogItem.electrical_description || '',
                                    hvac_description: permitCatalogItem.hvac_description || '',
                                    quantity: 1,
                                    unit_price: permitPrice,
                                    total_price: permitPrice,
                                    is_custom: false,
                                    is_optional: !!item.is_optional,
                                    approval_status: 'N/A',
                                    sort_order: item.is_optional ? 999 : (CONSTRUCTION_ORDER.indexOf(permitCatalogItem.service_type) + 1),
                                    service_number: permitServiceNum,
                                    quote_id: '',
                                    scope_labour_prices: {
                                      Labour: permitCatalogItem.labour || 0,
                                      Plumbing: permitCatalogItem.plumbing || 0,
                                      Electrical: permitCatalogItem.electrical || 0,
                                      HVAC: permitCatalogItem.hvac || 0,
                                    },
                                  }];
                                });
                                toast.info(`"${permitCatalogItem.line_item}" added automatically.`);
                              }
                            } else {
                              // Non-Electrical (Floor, Wall, Labour, etc.): block selection, user must add dependency manually
                              toast.error(`You must first add "${permitCatalogItem.line_item}" before selecting this item.`);
                              return;
                            }
                          }
                        }

                        const selectedServiceNum = c.service_number ? String(c.service_number) : null;

                        setServiceItems(prev => {
                          const updated = [...prev];

                          // Use the exact catalog row that was clicked (c) rather than
                          // re-finding by service_number — Tile Install repeats the same
                          // line item across many area categories, so the first
                          // service_number match could be a different category (e.g.
                          // Backsplash → Tub Enclosure).
                          const selectedCatalogItem = c;

                          const autoServiceType = selectedCatalogItem?.service_type || updated[idx]?.service_type;
                          const basePrice = selectedCatalogItem?.unit_price ?? 0;
                          const computedPrice = adjustedUnitPrice(basePrice, salesRepPriceAdjustment, selectedCatalogItem?.renovation_type);
                          updated[idx] = {
                            ...updated[idx],
                            line_item_name: c.line_item || c.name,
                            service_type: autoServiceType,
                            category: autoServiceType,
                            is_custom: false,
                            approval_status: 'N/A',
                            sort_order: CONSTRUCTION_ORDER.indexOf(autoServiceType) + 1,
                            service_number: selectedServiceNum,
                            unit_price: computedPrice,
                            total_price: computedPrice * (updated[idx]?.quantity || 1),
                            ...descFieldsFor(selectedCatalogItem),
                            scope_labour_prices: {
                              Labour: selectedCatalogItem?.labour || 0,
                              Plumbing: selectedCatalogItem?.plumbing || 0,
                              Electrical: selectedCatalogItem?.electrical || 0,
                              HVAC: selectedCatalogItem?.hvac || 0,
                            },
                          };

                          // Handle dependencies: auto-add Electrical permits only; warn for others
                          const dep = dependencies.find(d => String(d.service_number) === selectedServiceNum);
                          if (dep) {
                            const permitServiceNum = String(dep.depends_on_service_number);
                            const permitCatalogItem = catalog.find(cat => String(cat.service_number) === permitServiceNum);
                            if (permitCatalogItem) {
                              // Check if permit already exists by service_number ONLY (most reliable identifier)
                              const permitAlreadyExists = updated.some(s => String(s.service_number) === permitServiceNum || (permitCatalogItem && s.line_item_name === permitCatalogItem.line_item));
                              if (!permitAlreadyExists) {
                                if (permitCatalogItem.service_type === 'Electrical') {
                                  const permitPrice = (permitCatalogItem.unit_price ?? 0) * (1 + salesRepPriceAdjustment / 100);
                                  updated.push({
                                    _key: Date.now() + 1,
                                    category: permitCatalogItem.service_type,
                                    service_type: permitCatalogItem.service_type,
                                    line_item_name: permitCatalogItem.line_item,
                                    description: permitCatalogItem.description || '',
                                    labour_description: permitCatalogItem.labour_description || '',
                                    plumbing_description: permitCatalogItem.plumbing_description || '',
                                    electrical_description: permitCatalogItem.electrical_description || '',
                                    hvac_description: permitCatalogItem.hvac_description || '',
                                    quantity: 1,
                                    unit_price: permitPrice,
                                    total_price: permitPrice,
                                    is_custom: false,
                                    is_optional: !!item.is_optional,
                                    approval_status: 'N/A',
                                    sort_order: item.is_optional ? 999 : (CONSTRUCTION_ORDER.indexOf(permitCatalogItem.service_type) + 1),
                                    service_number: permitServiceNum,
                                    quote_id: '',
                                    scope_labour_prices: {
                                      Labour: permitCatalogItem.labour || 0,
                                      Plumbing: permitCatalogItem.plumbing || 0,
                                      Electrical: permitCatalogItem.electrical || 0,
                                      HVAC: permitCatalogItem.hvac || 0,
                                    },
                                  });
                                  toast.info(`"${permitCatalogItem.line_item}" added automatically.`);
                                } else {
                                  toast.warning(dep.error_message || `"${permitCatalogItem.line_item}" is required for this service. Please add it manually.`);
                                }
                              }
                            }
                          }

                          return updated;
                        });

                        const rowKey = serviceItems[idx]?._key || serviceItems[idx]?.id || idx;
                        autoExpandRow(rowKey, c?.description);
                        setOpen(false);
                        setSearch('');
                      }}
                      onMouseEnter={() => setFocusedIndex(index)}
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className={`truncate ${!isDepSatisfied ? 'text-amber-800 font-medium' : ''}`}>{c.line_item || c.name}</span>
                        {!isDepSatisfied && (
                         <span className="text-xs text-red-700 flex items-center gap-1">
                           <AlertTriangle className="w-3 h-3 shrink-0" />
                             Requires <span className="truncate font-semibold">"{requiredItemName}"</span> — add it first
                           </span>
                         )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    );
  }



  const regularItems = serviceItems.filter(s => !s.is_optional && s.line_item_name !== PLUMBING_MIN_LABOUR_FEE_NAME);
  const optionalItems = serviceItems.filter(s => s.is_optional);

  // Gallery catalog items filtered by service type / reno / region
  const galleryCatalog = safeCatalog.filter(c => {
    const matchRenovation = !c.renovation_type || c.renovation_type === 'All' || !effectiveReno || c.renovation_type === effectiveReno;
    const matchRegion = regionMatchesWithFallback(c.region, region);
    const matchType = !optionalServiceType || labelKey(c.service_type) === labelKey(optionalServiceType);
    const matchSearch = !optionalSearch || (c.line_item || '').toLowerCase().includes(optionalSearch.toLowerCase());
    return matchRenovation && matchRegion && matchType && matchSearch && c.line_item;
  });

  if (serviceItems.length === 0) {
    if (readOnly) return <div className="text-sm text-muted-foreground py-4">{label('No service lines.')}</div>;
    return (
      <div className="text-center py-6 flex gap-2 flex-wrap justify-center">
        <Button onClick={onOpenCatalog || addRow} className="gap-2">
          <BookOpen className="w-4 h-4" /> {label('Add Services from Catalog')}
        </Button>
        <Button variant="ghost" onClick={() => {
          setServiceItems(prev => [...prev, {
            _key: Date.now(),
            category: 'Custom',
            service_type: 'Custom',
            line_item_name: '',
            description: '',
            quantity: 1,
            unit_price: 0,
            total_price: 0,
            is_custom: true,
            is_optional: false,
            approval_status: canBypassApproval ? 'Approved' : 'Pending',
            sort_order: 4,
            quote_id: '',
            scope_labour_prices: { Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 },
          }]);
        }} className="gap-2 text-muted-foreground">
          <Plus className="w-4 h-4" /> {label('Add Custom Item')}
        </Button>
        <Button variant="outline" onClick={() => setOptionalGalleryOpen(true)} className="gap-2 text-muted-foreground border-dashed">
          <BookOpen className="w-4 h-4" /> {label('Add Optional Line Item')}
        </Button>
        <Button variant="ghost" onClick={addCustomOptionalItem} className="gap-2 text-muted-foreground border-dashed">
          <Plus className="w-4 h-4" /> {label('Add Custom Optional Item')}
        </Button>
        <Button variant="ghost" onClick={() => setSuggestOpen(true)} className="gap-2 text-muted-foreground border-dashed">
          <Lightbulb className="w-4 h-4" /> {label('Suggest a Line Item')}
        </Button>
      </div>
    );
  }

  return (
    <div>
      {showPriceAdjBadge && salesRepPriceAdjustment ? (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-sm">
          <span className="inline-flex items-center rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
            Price Adj.
          </span>
          <span className="font-medium text-foreground">
            {salesRepPriceAdjustment > 0 ? '+' : ''}{salesRepPriceAdjustment}% applied to catalog line items for this rep
          </span>
        </div>
      ) : null}
      {/* Bulk edit toolbar */}
      {!isSalesRep && !isPOOrderer && !readOnly && (
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <Button
            variant={bulkMode ? 'secondary' : 'outline'}
            size="sm"
            className="gap-1.5 text-xs h-8"
            onClick={toggleBulkMode}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            {label(bulkMode ? 'Exit Bulk Edit' : 'Bulk Edit')}
          </Button>

          {bulkMode && (
            <>
              <Button variant="ghost" size="sm" className="text-xs h-8" onClick={selectAll}>
                {label('Select All')}
              </Button>
              <span className="text-xs text-muted-foreground">{selectedIdxs.size} selected</span>

              {/* Scope checkboxes */}
              <div className="flex items-center gap-2 border-l pl-3 ml-1">
                <span className="text-xs text-muted-foreground font-medium">Scopes:</span>
                {ALL_SCOPES.map(scope => (
                  <label key={scope} className="flex items-center gap-1 text-xs cursor-pointer">
                    <Checkbox
                      checked={bulkScopes.includes(scope)}
                      onCheckedChange={checked => setBulkScopes(prev =>
                        checked ? [...prev, scope] : prev.filter(s => s !== scope)
                      )}
                    />
                    {scope}
                  </label>
                ))}
              </div>

              {/* Category select */}
              <div className="flex items-center gap-2 border-l pl-3 ml-1">
                <span className="text-xs text-muted-foreground font-medium">Category:</span>
                <select
                  className="text-xs border border-input rounded-md px-2 py-1 bg-transparent focus:outline-none h-7"
                  value={bulkCategory}
                  onChange={e => setBulkCategory(e.target.value)}
                >
                  <option value="">— no change —</option>
                  {ALL_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <Button
                size="sm"
                className="text-xs h-8 gap-1.5"
                disabled={selectedIdxs.size === 0 || (bulkScopes.length === 0 && !bulkCategory)}
                onClick={applyBulk}
              >
                Apply to {selectedIdxs.size} item{selectedIdxs.size !== 1 ? 's' : ''}
              </Button>
            </>
          )}
        </div>
      )}

      {showElectricalMinWarning && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <span className="font-semibold">⚠ Electrical Minimum:</span>
          Electrical services total ${electricalTotal.toFixed(2)} — minimum is ${ELECTRICAL_MIN_AMOUNT}. A <strong>${(ELECTRICAL_MIN_AMOUNT - electricalTotal).toFixed(2)} minimum charge</strong> will apply.
        </div>
      )}
      {showPlumbingMinWarning && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <span className="font-semibold">⚠ Plumbing Minimum:</span>
          {isSalesRep ? (
            <>Plumbing services total ${plumbingTotal.toFixed(2)} — minimum is ${PLUMBING_MIN_AMOUNT}. A <strong>${(PLUMBING_MIN_AMOUNT - plumbingTotal).toFixed(2)} minimum charge</strong> will apply.</>
          ) : (
            <>Plumbing services total ${plumbingTotal.toFixed(2)} — minimum is ${PLUMBING_MIN_AMOUNT}. A <strong>${(PLUMBING_MIN_AMOUNT - plumbingTotal).toFixed(2)} minimum charge</strong> + <strong>$350.00 labour fee</strong> (total: <strong>${(PLUMBING_MIN_AMOUNT - plumbingTotal + 350).toFixed(2)}</strong>) will apply.</>
          )}
        </div>
      )}

      {/* Table header — desktop only */}
      <div className={`hidden sm:grid gap-x-2 text-xs font-medium text-muted-foreground uppercase tracking-wide px-2 pb-1 border-b ${!hidePrices && !isSalesRep && !isPOOrderer ? 'grid-cols-[1fr_2.5fr_48px_80px_80px_28px_28px]' : !hidePrices ? 'grid-cols-[1fr_2.5fr_48px_80px_80px_28px]' : 'grid-cols-[1fr_2.5fr_48px_28px_28px]'}`}>
        {bulkMode && <span />}
        <span>Service</span>
        <span>Line Item</span>
        <span className="text-center">Qty</span>
        {!hidePrices && <span className="text-right">Unit $</span>}
        {!hidePrices && <span className="text-right">Total</span>}
        <span />
        <span />
      </div>

      <div className="divide-y divide-border/40">
        {regularItems.map((item) => {
          const idx = serviceItems.indexOf(item);
          const isAutoAdded = item.service_type === 'Electrical' && dependencies.some(d => String(d.depends_on_service_number) === String(item.service_number));
          const itemServiceNum = item.service_number || catalog.find(c => c.line_item === item.line_item_name)?.service_number;
          const itemOwnDep = itemServiceNum ? dependencies.find(d => String(d.service_number) === String(itemServiceNum)) : null;
          const isOwnDepUnmet = itemOwnDep && !serviceItems.some(s => {
            const sNum = s.service_number || catalog.find(c => c.line_item === s.line_item_name)?.service_number;
            return String(sNum) === String(itemOwnDep.depends_on_service_number);
          });
          const requiredParentName = isOwnDepUnmet ? (catalog.find(c => String(c.service_number) === String(itemOwnDep.depends_on_service_number))?.line_item || `Service #${itemOwnDep.depends_on_service_number}`) : null;
          const rowKey = item._key || item.id || idx;
          const isExpanded = expandedRows.has(rowKey);

          return (
            <div key={rowKey} className={`transition-colors ${isOwnDepUnmet ? 'bg-red-50/40' : isAutoAdded ? 'bg-blue-50/30' : ''}`}>
              {/* Dependency warning */}
              {isOwnDepUnmet && (
                <div className="flex items-center justify-between gap-2 mx-2 mt-1.5 rounded-md bg-red-50 border border-red-200 px-2.5 py-1">
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3 h-3 text-red-500 shrink-0" />
                    <span className="text-xs text-red-700">Requires <strong>"{requiredParentName}"</strong></span>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      className="text-xs font-semibold text-white bg-red-500 hover:bg-red-600 rounded px-2 py-0.5 shrink-0"
                      onClick={(e) => {
                        e.stopPropagation();
                        const permitServiceNum = String(itemOwnDep.depends_on_service_number);
                        const permitCatalogItem = catalog.find(c => String(c.service_number) === permitServiceNum);
                        if (!permitCatalogItem) { toast.error('Could not find the required item in catalog.'); return; }
                        const permitAlreadyExists = serviceItems.some(s => String(s.service_number) === permitServiceNum || (permitCatalogItem && s.line_item_name === permitCatalogItem.line_item));
                        if (permitAlreadyExists) { toast.info('Item is already added.'); return; }
                        const permitPrice = (permitCatalogItem.unit_price ?? 0) * (1 + salesRepPriceAdjustment / 100);
                        setServiceItems(prev => [...prev, {
                          _key: Date.now(), category: permitCatalogItem.service_type, service_type: permitCatalogItem.service_type,
                          line_item_name: permitCatalogItem.line_item, description: permitCatalogItem.description || '',
                          labour_description: permitCatalogItem.labour_description || '', plumbing_description: permitCatalogItem.plumbing_description || '',
                          electrical_description: permitCatalogItem.electrical_description || '', hvac_description: permitCatalogItem.hvac_description || '',
                          quantity: 1, unit_price: permitPrice, total_price: permitPrice, is_custom: false, is_optional: false,
                          approval_status: 'N/A', sort_order: CONSTRUCTION_ORDER.indexOf(permitCatalogItem.service_type) + 1,
                          service_number: permitServiceNum, quote_id: '',
                          scope_labour_prices: { Labour: permitCatalogItem.labour || 0, Plumbing: permitCatalogItem.plumbing || 0, Electrical: permitCatalogItem.electrical || 0, HVAC: permitCatalogItem.hvac || 0 },
                        }]);
                        toast.success(`"${permitCatalogItem.line_item}" added.`);
                      }}
                    >{(() => { const depCatalogItem = catalog.find(c => String(c.service_number) === String(itemOwnDep.depends_on_service_number)); return depCatalogItem?.service_type === 'Electrical' ? '+ Add Permit' : '+ Add Dependant Line'; })()}</button>
                  )}
                </div>
              )}
              {isAutoAdded && !isOwnDepUnmet && (
                <div className="px-2 pt-1">
                  <span className="text-xs font-medium text-blue-600 bg-blue-100 rounded-full px-2 py-0.5">⚡ Auto-added permit</span>
                </div>
              )}

              {/* Desktop row */}
              <div className={`hidden sm:flex items-center gap-2 px-2 py-1.5`}>
                {bulkMode && <Checkbox checked={selectedIdxs.has(idx)} onCheckedChange={() => toggleSelect(idx)} />}
                <div className="w-28 shrink-0">
                  {(item.is_custom || readOnly) ? (
                    <div className="h-7 flex items-center px-2 rounded border border-input bg-muted/40 text-xs text-muted-foreground truncate">{item.service_type || 'Custom'}</div>
                  ) : (
                    <Select value={canonicalFor(item.service_type) || ''} onValueChange={v => updateRow(idx, 'service_type', v)}>
                      <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Service" /></SelectTrigger>
                      <SelectContent>{availableServiceTypes.map(st => <SelectItem key={st} value={st}>{st}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <LineItemWordingHover item={item}>
                    {readOnly ? <div className="h-7 flex items-center px-2 rounded border border-input bg-muted/40 text-xs truncate">{item.line_item_name || '—'}</div>
                      : item.is_custom ? <Input className="h-7 text-xs" defaultValue={item.line_item_name} key={`name-${item._key || item.id}`} onBlur={e => updateRow(idx, 'line_item_name', e.target.value)} placeholder="Custom service name" />
                      : <LineItemSearch item={item} idx={idx} />}
                  </LineItemWordingHover>
                </div>
                <div className="w-12 shrink-0">
                  <Input type="number" min="1" className="h-7 text-xs text-center px-1" value={item.quantity} onChange={e => updateRow(idx, 'quantity', e.target.value === '' ? '' : (parseInt(e.target.value) || 1))} onBlur={e => updateRow(idx, 'quantity', parseInt(e.target.value) || 1)} readOnly={readOnly} disabled={readOnly} />
                </div>
                {!hidePrices && (
                  <div className="w-20 shrink-0 text-right">
                    {item.is_custom && !readOnly ? <Input type="number" min="0" step="0.01" className="h-7 text-xs text-right px-1" value={item.unit_price || 0} onChange={e => updateRow(idx, 'unit_price', parseFloat(e.target.value) || 0)} />
                      : <span className="text-xs font-medium">${(item.unit_price || 0).toFixed(2)}</span>}
                  </div>
                )}
                {!hidePrices && <div className="w-20 shrink-0 text-right"><span className="text-xs font-semibold">${(item.total_price || 0).toFixed(2)}</span></div>}
                <button type="button" className={`w-7 h-7 flex items-center justify-center rounded transition-colors shrink-0 border ${isExpanded ? 'bg-primary text-primary-foreground hover:bg-primary/90 border-primary' : 'bg-muted/60 border-border text-muted-foreground hover:bg-muted hover:border-primary/40 hover:text-foreground'}`}
                  onClick={() => setExpandedRows(prev => { const next = new Set(prev); next.has(rowKey) ? next.delete(rowKey) : next.add(rowKey); return next; })}>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                </button>
                {!readOnly && <button type="button" className="w-7 h-7 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive transition-colors shrink-0" onClick={() => setConfirmDelete(idx)}><Trash2 className="w-3.5 h-3.5" /></button>}
              </div>

              {/* Mobile card row */}
              <div className="sm:hidden px-3 py-2.5 space-y-2">
                <div className="flex items-start gap-2">
                  {bulkMode && <Checkbox checked={selectedIdxs.has(idx)} onCheckedChange={() => toggleSelect(idx)} className="mt-1" />}
                  <div className="flex-1 min-w-0 space-y-2">
                    <div>
                      <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Service</label>
                      {(item.is_custom || readOnly) ? (
                        <div className="h-11 flex items-center px-2 rounded border border-input bg-muted/40 text-xs text-muted-foreground truncate">{item.service_type || 'Custom'}</div>
                      ) : (
                        <Select value={canonicalFor(item.service_type) || ''} onValueChange={v => updateRow(idx, 'service_type', v)}>
                          <SelectTrigger className="h-11 text-xs"><SelectValue placeholder="Service" /></SelectTrigger>
                          <SelectContent>{availableServiceTypes.map(st => <SelectItem key={st} value={st}>{st}</SelectItem>)}</SelectContent>
                        </Select>
                      )}
                    </div>
                    <div>
                      <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Line Item</label>
                      <LineItemWordingHover item={item}>
                        {readOnly ? <div className="h-11 flex items-center px-2 rounded border border-input bg-muted/40 text-xs truncate">{item.line_item_name || '—'}</div>
                          : item.is_custom ? <Input className="h-11 text-xs" defaultValue={item.line_item_name} key={`mob-name-${item._key || item.id}`} onBlur={e => updateRow(idx, 'line_item_name', e.target.value)} placeholder="Custom service name" />
                          : <LineItemSearch item={item} idx={idx} />}
                      </LineItemWordingHover>
                    </div>
                    <div className={`grid gap-2 ${!hidePrices ? 'grid-cols-3' : 'grid-cols-1'}`}>
                      <div>
                        <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Qty</label>
                        <Input type="number" min="1" className="h-11 text-xs text-center px-1" value={item.quantity} onChange={e => updateRow(idx, 'quantity', e.target.value === '' ? '' : (parseInt(e.target.value) || 1))} onBlur={e => updateRow(idx, 'quantity', parseInt(e.target.value) || 1)} readOnly={readOnly} disabled={readOnly} />
                      </div>
                      {!hidePrices && (
                        <div>
                          <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Unit $</label>
                          {item.is_custom && !readOnly ? <Input type="number" min="0" step="0.01" className="h-11 text-xs px-1" value={item.unit_price || 0} onChange={e => updateRow(idx, 'unit_price', parseFloat(e.target.value) || 0)} />
                            : <div className="h-11 flex items-center text-xs font-medium">${(item.unit_price || 0).toFixed(2)}</div>}
                        </div>
                      )}
                      {!hidePrices && (
                        <div>
                          <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Total</label>
                          <div className="h-11 flex items-center text-xs font-semibold">${(item.total_price || 0).toFixed(2)}</div>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1 shrink-0 mt-5">
                    <button type="button" className={`w-11 h-11 flex items-center justify-center rounded transition-colors border ${isExpanded ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted/60 border-border text-muted-foreground'}`}
                      onClick={() => setExpandedRows(prev => { const next = new Set(prev); next.has(rowKey) ? next.delete(rowKey) : next.add(rowKey); return next; })}>
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                    {!readOnly && <button type="button" className="w-11 h-11 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive transition-colors" onClick={() => setConfirmDelete(idx)}><Trash2 className="w-3.5 h-3.5" /></button>}
                  </div>
                </div>
              </div>

              {/* Expandable details */}
              {isExpanded && (
                <div className="px-2 pb-3 pt-1 bg-muted/20 border-t border-border/30 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs text-muted-foreground">Description</label>
                        {!readOnly && !item.is_custom && item.line_item_name && (
                          <button type="button" disabled={savingDefaultKey === rowKey} onClick={() => saveDescriptionAsDefault(item, rowKey)} className="text-[10px] font-medium text-primary hover:underline disabled:opacity-50" title="Save this description as your personal default for this service">
                            {savingDefaultKey === rowKey ? 'Saving…' : 'Save as my default'}
                          </button>
                        )}
                      </div>
                      <textarea
                        className="w-full min-h-[3.5rem] px-3 py-1.5 rounded-md border border-input bg-transparent text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-y"
                        value={item.description || ''}
                        key={`desc-${item._key || item.id}`}
                        onChange={e => {
                          const el = e.target;
                          const val = el.value;
                          const start = el.selectionStart;
                          const end = el.selectionEnd;
                          // Update description and sync trade-specific desc fields so scope docs reflect the edit
                          setServiceItems(prev => {
                            const updated = [...prev];
                            const item = updated[idx];
                            // Determine which trades this item belongs to
                            const assignedTrades = item.assigned_scopes?.length > 0
                              ? item.assigned_scopes
                              : Object.entries(item.scope_labour_prices || {}).filter(([, v]) => v > 0).map(([k]) => k);
                            const tradeDescUpdates = {};
                            if (assignedTrades.includes('Labour')) tradeDescUpdates.labour_description = val;
                            if (assignedTrades.includes('Plumbing')) tradeDescUpdates.plumbing_description = val;
                            if (assignedTrades.includes('Electrical')) tradeDescUpdates.electrical_description = val;
                            if (assignedTrades.includes('HVAC')) tradeDescUpdates.hvac_description = val;
                            // Clear scope_description overrides for affected trades so the edited description wins
                            let scopeDesc = {};
                            try { scopeDesc = item.scope_description ? JSON.parse(item.scope_description) : {}; } catch {}
                            assignedTrades.forEach(t => { delete scopeDesc[t]; });
                            updated[idx] = { ...item, description: val, ...tradeDescUpdates, scope_description: Object.keys(scopeDesc).length ? JSON.stringify(scopeDesc) : null };
                            return updated;
                          });
                          requestAnimationFrame(() => { if (el) { el.selectionStart = start; el.selectionEnd = end; } });
                        }}
                        placeholder="Description"
                        readOnly={readOnly} disabled={readOnly}
                      />
                    </div>
                    {item.is_custom && (
                      <div className="flex items-end gap-2 flex-wrap">
                        <ApprovalPill status={item.approval_status} />
                        {canBypassApproval && item.approval_status === 'Approved' && (
                          <Button variant="outline" size="sm" className="h-7 text-xs border-amber-300 text-amber-700 hover:bg-amber-50" onClick={() => updateRow(idx, 'approval_status', 'Pending')}>Send for Approval</Button>
                        )}
                        {canBypassApproval && item.approval_status === 'Pending' && (
                          <Button variant="outline" size="sm" className="h-7 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50" onClick={() => updateRow(idx, 'approval_status', 'Approved')}>{label('Mark as Approved')}</Button>
                        )}
                      </div>
                    )}
                  </div>
                  {!isSalesRep && !isPOOrderer && (
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block font-semibold">Scope Prices</label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {['Labour', 'Plumbing', 'Electrical', 'HVAC'].map(scope => (
                          <div key={scope}>
                            <label className="text-xs text-muted-foreground mb-0.5 block">{scope}</label>
                            <Input
                              type="number" min="0" step="0.01"
                              className="h-7 text-xs"
                              value={item.scope_labour_prices?.[scope] || 0}
                              onChange={e => {
                                const newPrices = { ...item.scope_labour_prices, [scope]: parseFloat(e.target.value) || 0 };
                                setServiceItems(prev => {
                                  const updated = [...prev];
                                  updated[idx] = { ...updated[idx], scope_labour_prices: newPrices };
                                  return updated;
                                });
                              }}
                              placeholder="0.00"
                              readOnly={readOnly} disabled={readOnly}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!readOnly && <div className="mt-4 flex gap-2 flex-wrap">
        <Button size="sm" onClick={onOpenCatalog || addRow} className="gap-2">
          <BookOpen className="w-4 h-4" /> {label('Add Services from Catalog')}
        </Button>
        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground" onClick={() => {
          setServiceItems(prev => [...prev, {
            _key: Date.now(),
            category: 'Custom',
            service_type: 'Custom',
            line_item_name: '',
            description: '',
            quantity: 1,
            unit_price: 0,
            total_price: 0,
            is_custom: true,
            is_optional: false,
            approval_status: canBypassApproval ? 'Approved' : 'Pending',
            sort_order: 4,
            quote_id: '',
            scope_labour_prices: { Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 },
          }]);
        }}>
          <Plus className="w-4 h-4" /> {label('Add Custom Item')}
        </Button>
        <Button variant="outline" size="sm" className="gap-2 text-muted-foreground border-dashed" onClick={() => setOptionalGalleryOpen(true)}>
          <BookOpen className="w-4 h-4" /> {label('Add Optional Item')}
        </Button>
        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground border-dashed" onClick={addCustomOptionalItem}>
          <Plus className="w-4 h-4" /> {label('Add Custom Optional')}
        </Button>
        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground border-dashed" onClick={() => setSuggestOpen(true)}>
          <Lightbulb className="w-4 h-4" /> {label('Suggest a Line Item')}
        </Button>
      </div>}

      {/* Optional Items Section */}
      {optionalItems.length > 0 && (
        <div className="mt-6">
          <div
            className="flex items-center gap-2 cursor-pointer mb-2"
            onClick={() => setOptionalExpanded(v => !v)}
          >
            {optionalExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
            <h4 className="text-sm font-semibold text-muted-foreground">Optional Items</h4>
            <span className="text-xs bg-amber-100 text-amber-700 rounded-full px-2 py-0.5 font-medium">Not included in total</span>
            <span className="text-xs text-muted-foreground">({optionalItems.length} item{optionalItems.length !== 1 ? 's' : ''})</span>
            {!hidePrices && (
              <span className="text-xs font-semibold text-amber-700 ml-1">
                = ${optionalItems.reduce((sum, i) => sum + (i.unit_price || 0) * (i.quantity || 1), 0).toFixed(2)}
              </span>
            )}
          </div>
          {optionalExpanded && (
          <div className="border border-dashed border-amber-300 rounded-xl bg-amber-50/40 overflow-hidden">
            <div className="divide-y divide-border/40">
            {optionalItems.map((item) => {
                const idx = serviceItems.indexOf(item);
                const isAutoAdded = item.service_type === 'Electrical' && dependencies.some(d => String(d.depends_on_service_number) === String(item.service_number));
                const itemServiceNum = item.service_number || catalog.find(c => c.line_item === item.line_item_name)?.service_number;
                const itemOwnDep = itemServiceNum ? dependencies.find(d => String(d.service_number) === String(itemServiceNum)) : null;
                const isOwnDepUnmet = itemOwnDep && !serviceItems.some(s => {
                  const sNum = s.service_number || catalog.find(c => c.line_item === s.line_item_name)?.service_number;
                  return String(sNum) === String(itemOwnDep.depends_on_service_number);
                });
                const requiredParentName = isOwnDepUnmet ? (catalog.find(c => String(c.service_number) === String(itemOwnDep.depends_on_service_number))?.line_item || `Service #${itemOwnDep.depends_on_service_number}`) : null;
                const rowKey = item._key || item.id || idx;
                const isExpanded = expandedRows.has(rowKey);

                return (
                  <div key={rowKey} className={`transition-colors ${isOwnDepUnmet ? 'bg-red-50/40' : isAutoAdded ? 'bg-blue-50/30' : ''}`}>
                    {isOwnDepUnmet && (
                      <div className="flex items-center justify-between gap-2 mx-2 mt-1.5 rounded-md bg-red-50 border border-red-200 px-2.5 py-1">
                        <div className="flex items-center gap-1.5">
                          <AlertTriangle className="w-3 h-3 text-red-500 shrink-0" />
                          <span className="text-xs text-red-700">Requires <strong>"{requiredParentName}"</strong></span>
                        </div>
                        {!readOnly && (
                          <button type="button" className="text-xs font-semibold text-white bg-red-500 hover:bg-red-600 rounded px-2 py-0.5 shrink-0"
                            onClick={(e) => {
                              e.stopPropagation();
                              const permitServiceNum = String(itemOwnDep.depends_on_service_number);
                              const permitCatalogItem = catalog.find(c => String(c.service_number) === permitServiceNum);
                              if (!permitCatalogItem) { toast.error('Could not find the required item in catalog.'); return; }
                              const permitAlreadyExists = serviceItems.some(s => String(s.service_number) === permitServiceNum || (permitCatalogItem && s.line_item_name === permitCatalogItem.line_item));
                              if (permitAlreadyExists) { toast.info('Item is already added.'); return; }
                              const permitPrice = (permitCatalogItem.unit_price ?? 0) * (1 + salesRepPriceAdjustment / 100);
                              setServiceItems(prev => [...prev, {
                                _key: Date.now(), category: permitCatalogItem.service_type, service_type: permitCatalogItem.service_type,
                                line_item_name: permitCatalogItem.line_item, description: permitCatalogItem.description || '',
                                labour_description: permitCatalogItem.labour_description || '', plumbing_description: permitCatalogItem.plumbing_description || '',
                                electrical_description: permitCatalogItem.electrical_description || '', hvac_description: permitCatalogItem.hvac_description || '',
                                quantity: 1, unit_price: permitPrice, total_price: permitPrice, is_custom: false, is_optional: true,
                                approval_status: 'N/A', sort_order: 999,
                                service_number: permitServiceNum, quote_id: '',
                                scope_labour_prices: { Labour: permitCatalogItem.labour || 0, Plumbing: permitCatalogItem.plumbing || 0, Electrical: permitCatalogItem.electrical || 0, HVAC: permitCatalogItem.hvac || 0 },
                              }]);
                              toast.success(`"${permitCatalogItem.line_item}" added.`);
                            }}
                          >{(() => { const d = catalog.find(c => String(c.service_number) === String(itemOwnDep.depends_on_service_number)); return d?.service_type === 'Electrical' ? '+ Add Permit' : '+ Add Dependant Line'; })()}</button>
                        )}
                      </div>
                    )}
                    {isAutoAdded && !isOwnDepUnmet && (
                      <div className="px-2 pt-1">
                        <span className="text-xs font-medium text-blue-600 bg-blue-100 rounded-full px-2 py-0.5">⚡ Auto-added permit</span>
                      </div>
                    )}

                    {/* Optional item — desktop */}
                    <div className="hidden sm:flex items-center gap-2 px-2 py-1.5">
                      {bulkMode && <Checkbox checked={selectedIdxs.has(idx)} onCheckedChange={() => toggleSelect(idx)} />}
                      <div className="w-28 shrink-0">
                        {(item.is_custom || readOnly) ? <div className="h-7 flex items-center px-2 rounded border border-input bg-muted/40 text-xs text-muted-foreground truncate">{item.service_type || 'Custom'}</div>
                          : <Select value={canonicalFor(item.service_type) || ''} onValueChange={v => updateRow(idx, 'service_type', v)}><SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Service" /></SelectTrigger><SelectContent>{availableServiceTypes.map(st => <SelectItem key={st} value={st}>{st}</SelectItem>)}</SelectContent></Select>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <LineItemWordingHover item={item}>
                          {readOnly ? <div className="h-7 flex items-center px-2 rounded border border-input bg-muted/40 text-xs truncate">{item.line_item_name || '—'}</div>
                            : item.is_custom ? <Input className="h-7 text-xs" defaultValue={item.line_item_name} key={`opt-name-${item._key || item.id}`} onBlur={e => updateRow(idx, 'line_item_name', e.target.value)} placeholder="Custom service name" />
                            : <LineItemSearch item={item} idx={idx} />}
                        </LineItemWordingHover>
                      </div>
                      <div className="w-12 shrink-0"><Input type="number" min="1" className="h-7 text-xs text-center px-1" value={item.quantity} onChange={e => updateRow(idx, 'quantity', e.target.value === '' ? '' : (parseInt(e.target.value) || 1))} onBlur={e => updateRow(idx, 'quantity', parseInt(e.target.value) || 1)} readOnly={readOnly} disabled={readOnly} /></div>
                      {!hidePrices && <div className="w-20 shrink-0 text-right">{item.is_custom && !readOnly ? <Input type="number" min="0" step="0.01" className="h-7 text-xs text-right px-1" value={item.unit_price || 0} onChange={e => updateRow(idx, 'unit_price', parseFloat(e.target.value) || 0)} /> : <span className="text-xs font-medium">${(item.unit_price || 0).toFixed(2)}</span>}</div>}
                      {!hidePrices && <div className="w-20 shrink-0 text-right"><span className="text-xs font-semibold">${(item.total_price || 0).toFixed(2)}</span></div>}
                      <button type="button" className={`w-7 h-7 flex items-center justify-center rounded transition-colors shrink-0 border ${isExpanded ? 'bg-primary text-primary-foreground hover:bg-primary/90 border-primary' : 'bg-muted/60 border-border text-muted-foreground hover:bg-muted hover:border-primary/40 hover:text-foreground'}`}
                        onClick={() => setExpandedRows(prev => { const next = new Set(prev); next.has(rowKey) ? next.delete(rowKey) : next.add(rowKey); return next; })}>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      </button>
                      {!readOnly && <button type="button" className="w-7 h-7 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive transition-colors shrink-0" onClick={() => setConfirmDelete(idx)}><Trash2 className="w-3.5 h-3.5" /></button>}
                    </div>

                    {/* Optional item — mobile */}
                    <div className="sm:hidden px-3 py-2.5 space-y-2">
                      <div className="flex items-start gap-2">
                        {bulkMode && <Checkbox checked={selectedIdxs.has(idx)} onCheckedChange={() => toggleSelect(idx)} className="mt-1" />}
                        <div className="flex-1 min-w-0 space-y-2">
                          <div>
                            <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Service</label>
                            {(item.is_custom || readOnly) ? <div className="h-11 flex items-center px-2 rounded border border-input bg-muted/40 text-xs text-muted-foreground truncate">{item.service_type || 'Custom'}</div>
                              : <Select value={canonicalFor(item.service_type) || ''} onValueChange={v => updateRow(idx, 'service_type', v)}><SelectTrigger className="h-11 text-xs"><SelectValue placeholder="Service" /></SelectTrigger><SelectContent>{availableServiceTypes.map(st => <SelectItem key={st} value={st}>{st}</SelectItem>)}</SelectContent></Select>}
                          </div>
                          <div>
                            <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Line Item</label>
                            <LineItemWordingHover item={item}>
                              {readOnly ? <div className="h-11 flex items-center px-2 rounded border border-input bg-muted/40 text-xs truncate">{item.line_item_name || '—'}</div>
                                : item.is_custom ? <Input className="h-11 text-xs" defaultValue={item.line_item_name} key={`mob-opt-name-${item._key || item.id}`} onBlur={e => updateRow(idx, 'line_item_name', e.target.value)} placeholder="Custom service name" />
                                : <LineItemSearch item={item} idx={idx} />}
                            </LineItemWordingHover>
                          </div>
                          <div className={`grid gap-2 ${!hidePrices ? 'grid-cols-3' : 'grid-cols-1'}`}>
                            <div>
                              <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Qty</label>
                              <Input type="number" min="1" className="h-11 text-xs text-center px-1" value={item.quantity} onChange={e => updateRow(idx, 'quantity', e.target.value === '' ? '' : (parseInt(e.target.value) || 1))} onBlur={e => updateRow(idx, 'quantity', parseInt(e.target.value) || 1)} readOnly={readOnly} disabled={readOnly} />
                            </div>
                            {!hidePrices && <div><label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Unit $</label>{item.is_custom && !readOnly ? <Input type="number" min="0" step="0.01" className="h-11 text-xs px-1" value={item.unit_price || 0} onChange={e => updateRow(idx, 'unit_price', parseFloat(e.target.value) || 0)} /> : <div className="h-11 flex items-center text-xs font-medium">${(item.unit_price || 0).toFixed(2)}</div>}</div>}
                            {!hidePrices && <div><label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Total</label><div className="h-11 flex items-center text-xs font-semibold">${(item.total_price || 0).toFixed(2)}</div></div>}
                          </div>
                        </div>
                        <div className="flex flex-col gap-1 shrink-0 mt-5">
                          <button type="button" className={`w-11 h-11 flex items-center justify-center rounded transition-colors border ${isExpanded ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted/60 border-border text-muted-foreground'}`}
                            onClick={() => setExpandedRows(prev => { const next = new Set(prev); next.has(rowKey) ? next.delete(rowKey) : next.add(rowKey); return next; })}>
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                          </button>
                          {!readOnly && <button type="button" className="w-11 h-11 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive transition-colors" onClick={() => setConfirmDelete(idx)}><Trash2 className="w-3.5 h-3.5" /></button>}
                          </div>
                          </div>
                          </div>

                          {isExpanded && (
                      <div className="px-2 pb-3 pt-1 bg-muted/20 border-t border-border/30 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-xs text-muted-foreground">Description</label>
                              {!readOnly && !item.is_custom && item.line_item_name && (
                                <button type="button" disabled={savingDefaultKey === rowKey} onClick={() => saveDescriptionAsDefault(item, rowKey)} className="text-[10px] font-medium text-primary hover:underline disabled:opacity-50" title="Save this description as your personal default for this service">
                                  {savingDefaultKey === rowKey ? 'Saving…' : 'Save as my default'}
                                </button>
                              )}
                            </div>
                            <textarea
                              className="w-full min-h-[3.5rem] px-3 py-1.5 rounded-md border border-input bg-transparent text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-y"
                              value={item.description || ''}
                              key={`opt-desc-${item._key || item.id}`}
                              onChange={e => {
                                const el = e.target; const val = el.value;
                                const start = el.selectionStart; const end = el.selectionEnd;
                                setServiceItems(prev => {
                                  const updated = [...prev];
                                  const it = updated[idx];
                                  const assignedTrades = it.assigned_scopes?.length > 0 ? it.assigned_scopes : Object.entries(it.scope_labour_prices || {}).filter(([, v]) => v > 0).map(([k]) => k);
                                  const tradeDescUpdates = {};
                                  if (assignedTrades.includes('Labour')) tradeDescUpdates.labour_description = val;
                                  if (assignedTrades.includes('Plumbing')) tradeDescUpdates.plumbing_description = val;
                                  if (assignedTrades.includes('Electrical')) tradeDescUpdates.electrical_description = val;
                                  if (assignedTrades.includes('HVAC')) tradeDescUpdates.hvac_description = val;
                                  let scopeDesc = {}; try { scopeDesc = it.scope_description ? JSON.parse(it.scope_description) : {}; } catch {}
                                  assignedTrades.forEach(t => { delete scopeDesc[t]; });
                                  updated[idx] = { ...it, description: val, ...tradeDescUpdates, scope_description: Object.keys(scopeDesc).length ? JSON.stringify(scopeDesc) : null };
                                  return updated;
                                });
                                requestAnimationFrame(() => { if (el) { el.selectionStart = start; el.selectionEnd = end; } });
                              }}
                              placeholder="Description" readOnly={readOnly} disabled={readOnly}
                            />
                          </div>
                          {item.is_custom && (
                            <div className="flex items-end gap-2 flex-wrap">
                              <ApprovalPill status={item.approval_status} />
                              {canBypassApproval && item.approval_status === 'Approved' && (
                                <Button variant="outline" size="sm" className="h-7 text-xs border-amber-300 text-amber-700 hover:bg-amber-50" onClick={() => updateRow(idx, 'approval_status', 'Pending')}>Send for Approval</Button>
                              )}
                              {canBypassApproval && item.approval_status === 'Pending' && (
                                <Button variant="outline" size="sm" className="h-7 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50" onClick={() => updateRow(idx, 'approval_status', 'Approved')}>{label('Mark as Approved')}</Button>
                              )}
                            </div>
                          )}
                        </div>
                        {!isSalesRep && !isPOOrderer && (
                          <div>
                            <label className="text-xs text-muted-foreground mb-1 block font-semibold">Scope Prices</label>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {['Labour', 'Plumbing', 'Electrical', 'HVAC'].map(scope => (
                                <div key={scope}>
                                  <label className="text-xs text-muted-foreground mb-0.5 block">{scope}</label>
                                  <Input type="number" min="0" step="0.01" className="h-7 text-xs"
                                    value={item.scope_labour_prices?.[scope] || 0}
                                    onChange={e => {
                                      const newPrices = { ...item.scope_labour_prices, [scope]: parseFloat(e.target.value) || 0 };
                                      setServiceItems(prev => { const updated = [...prev]; updated[idx] = { ...updated[idx], scope_labour_prices: newPrices }; return updated; });
                                    }}
                                    placeholder="0.00" readOnly={readOnly} disabled={readOnly}
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {!readOnly && (
              <div className="p-2 border-t border-amber-200 flex gap-2">
                <Button variant="outline" size="sm" className="gap-2 text-xs flex-1 border-dashed border-amber-300 text-amber-700 hover:bg-amber-50" onClick={() => setOptionalGalleryOpen(true)}>
                  <Plus className="w-3.5 h-3.5" /> Add Another Optional Item
                </Button>
                <Button variant="ghost" size="sm" className="gap-2 text-xs flex-1 border-dashed border-amber-300 text-amber-700 hover:bg-amber-50" onClick={addCustomOptionalItem}>
                  <Plus className="w-3.5 h-3.5" /> {label('Add Custom Optional')}
                </Button>
              </div>
            )}
          </div>
          )}
        </div>
      )}

      <ConfirmDeleteDialog
        open={confirmDelete !== null}
        onConfirm={() => { removeRow(confirmDelete); setConfirmDelete(null); }}
        onCancel={() => setConfirmDelete(null)}
        itemName="this line item"
      />

      <SuggestLineItemDialog
        open={suggestOpen}
        onOpenChange={setSuggestOpen}
        renovationType={renovationType}
        region={region}
        quoteId={quoteId}
        quoteNumber={quoteNumber}
      />

      {/* Optional Items Gallery Dialog */}
      <Dialog open={optionalGalleryOpen} onOpenChange={setOptionalGalleryOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-primary" /> {label('Optional Items Gallery')}
            </DialogTitle>
            <p className="text-xs text-muted-foreground">These items will be shown separately and <strong>not included in the quote total</strong>.</p>
          </DialogHeader>
          <div className="flex gap-2 flex-wrap">
            <Input
              placeholder="Search items..."
              value={optionalSearch}
              onChange={e => setOptionalSearch(e.target.value)}
              className="h-8 text-sm flex-1 min-w-40"
            />
            <select
              className="text-xs border border-input rounded-md px-2 py-1 bg-transparent focus:outline-none h-8"
              value={optionalServiceType}
              onChange={e => setOptionalServiceType(e.target.value)}
            >
              <option value="">All services</option>
              {availableServiceTypes.filter(t => t !== 'Custom').map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="overflow-y-auto flex-1 space-y-1 mt-1 pr-1">
            {galleryCatalog.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">No items found</div>
            ) : (
              galleryCatalog.map(c => {
                const alreadyAdded = optionalItems.some(i => i.line_item_name === c.line_item);
                return (
                  <div
                    key={c.id}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border text-sm transition-colors ${alreadyAdded ? 'bg-amber-50 border-amber-200' : 'bg-white border-border hover:bg-muted/30 cursor-pointer'}`}
                    onClick={() => { if (!alreadyAdded) { addOptionalFromCatalog(c); } }}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{c.line_item}</div>
                      <div className="text-xs text-muted-foreground">{c.service_type}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      {!hidePrices && c.unit_price > 0 && <span className="text-xs font-semibold text-foreground">${c.unit_price.toFixed(2)}</span>}
                      {alreadyAdded ? (
                        <span className="text-xs text-amber-600 font-medium">Added</span>
                      ) : (
                        <Plus className="w-4 h-4 text-primary" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

ServiceLines.defaultProps = {
  serviceItems: [],
  setServiceItems: () => {},
  renovationType: '',
  region: '',
};

// Memoized so this heavy editor only re-renders when its own inputs change —
// typing in the quote details / customer / notes fields no longer re-renders
// the whole service editor on every keystroke. Every prop is a primitive or a
// stable reference (setServiceItems is a useCallback, descriptionPreferences is
// memoized in its hook).
export default React.memo(ServiceLines);