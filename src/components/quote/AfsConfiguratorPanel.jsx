import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Loader2, X, GitBranch, ArrowRight, MinusCircle, Plus, Search, ChevronDown, ChevronRight, Lock, ArrowUpLeft, RotateCcw, HelpCircle } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import AfsLineRow from '@/components/quote/AfsLineRow';
import AfsServiceRow from '@/components/quote/AfsServiceRow';
import CatalogPanel from '@/components/quote/catalog/CatalogPanel';
import { useAfsDraft } from '@/lib/useAfsDraft';
import AfsContingencyControl from '@/components/quote/AfsContingencyControl';
import AfsConsultantGuide from '@/components/quote/AfsConsultantGuide';
import {
  AfsContractNotesPreview,
  AfsRemovedItemsBlock,
  AfsClearConfirmCard,
  AfsClearAllCard,
} from '@/components/quote/afs/AfsConfiguratorBlocks';
import { useAfsLabels } from '@/lib/i18n/afsFr';
import { usePersonalMaterials } from '@/lib/usePersonalMaterials';
import { useMaterialCatalog } from '@/lib/useMaterialCatalog';

// Design contract palette (enterprise AFS configurator)
const C = {
  slate: '#0f172a',
  white: '#ffffff',
  subtle: '#f8fafc',
  border: '#e2e8f0',
  inputBorder: '#cbd5e1',
  emerald: '#10b981',
  emeraldHover: '#059669',
  amber: '#f59e0b',
  amberBadgeBg: '#fef3c7',
  amberBadgeText: '#92400e',
  textPrimary: '#0f172a',
  textSecondary: '#64748b',
};

const num = (v) => parseFloat(v) || 0;

// Whether a parent row's material name, SKU, or description was edited away
// from the sold parent contract's original values. Used to include name/SKU/
// description adjustments in the AFS contract even when the price is unchanged.
const hasFieldChange = (r) => {
  if (!r) return false;
  const om = r._orig_material, os = r._orig_sku, od = r._orig_description, oq = r._orig_quantity;
  // A blank quantity (e.g. the replace-form's initial empty field) is treated
  // as "no change" so opening the editor without entering a qty doesn't read
  // as a quantity adjustment against the original.
  const qtyChanged = oq != null && String(r.quantity ?? '').trim() !== '' && Math.abs(num(oq) - num(r.quantity)) > 0.0001;
  return (om && String(om) !== String(r.material || ''))
    || (String(os || '') !== String(r.sku || ''))
    || (od && String(od) !== String(r.description || ''))
    || qtyChanged;
};

// A parent row whose SKU or material name changed is a *replacement* — the
// original material is credited back in full and the new SKU is charged in
// full, even when the AFS sold price is unchanged (diff == 0). Mirrors the
// backend isReplacement() so the preview matches the recorded contract notes.
const isReplacement = (r) => {
  if (!r || r._origin === 'added') return false;
  return (String(r._orig_sku || '') !== String(r.sku || ''))
    || !!(r._orig_material && String(r._orig_material) !== String(r.material || ''));
};

// `retail` and `total_allowance` are the ORIGINAL line totals (the sold
// contract's baseline), captured at clone time. They must NOT be recalculated
// from the live, editable quantity — otherwise a pure quantity change with the
// AFS sold unit price equal to the original price produces a $0 cost difference
// (the baseline scales with the edited qty and cancels the AFS total). The AFS
// "Cost difference" compares the new AFS total (price_per_unit_sold × live qty)
// against this frozen baseline, so recompute is a passthrough here.
const recompute = (row) => row;

const rowDiff = (row) => {
  // A parent (original) material with no AFS sold price entered yet is not an
  // adjustment — unless it is a replacement (SKU or material-name change), in
  // which case the original is credited in full and the new SKU gets a $0
  // charge, so the net adjustment is the negative original value. Genuine
  // credits for removed rows are tracked in removedRows.
  if (row._origin !== 'added' && num(row.price_per_unit_sold) <= 0 && !isReplacement(row)) return 0;
  const originalVal = num(row.retail) > 0 ? num(row.retail) : num(row.total_allowance);
  const afsTotal = num(row.price_per_unit_sold) * (num(row.quantity) || 1);
  return afsTotal - originalVal;
};

// Services no longer carry an AFS sold-unit price. Added services contribute
// their full catalog unit price as a scope addition; parent services have no
// adjustment (they can only be removed → credit).
const serviceRowDiff = (row) => {
  if (row._origin === 'added') return num(row.unit_price) * (num(row.quantity) || 1);
  // An approved custom parent service can be repriced via AFS — the adjustment
  // is the new AFS total minus the original approved total.
  if (row.is_custom && num(row.price_per_unit_sold) > 0) {
    const originalVal = num(row.total_price) > 0 ? num(row.total_price) : num(row.unit_price) * (num(row.quantity) || 1);
    const afsTotal = num(row.price_per_unit_sold) * (num(row.quantity) || 1);
    return afsTotal - originalVal;
  }
  return 0;
};

const removedServiceDiff = (r) => {
  const originalVal = num(r.total_price) > 0 ? num(r.total_price) : num(r.unit_price) * (num(r.quantity) || 1);
  return -originalVal;
};

// Reconstruct the configurator's service rows from an existing AFS add-on's
// ServiceLineItems so added/custom/removed services round-trip across reopens.
// Without this, reopening an add-on in update mode loads only the parent's
// services — the add-on's own service adjustments vanish from the UI, and
// re-saving wipes them from the add-on (so custom line items never persist /
// never reach the Approvals page). Material-derived 'AFS Adjustment' lines are
// skipped — they're driven by the material archive, not service rows.
const ADD_SVC_PREFIX = 'Added service — ';
const RM_SVC_PREFIX = 'Removed service — ';
const SVC_ADJUST_PREFIX = 'Service adjustment — ';
const reconstructAddonServiceRows = (addonLines) => {
  const added = [];
  const removed = [];
  (addonLines || []).forEach((l, i) => {
    if (!l) return;
    const cat = l.category || '';
    const st = l.service_type || '';
    const name = l.line_item_name || '';
    if (cat === 'Custom' && st === 'Custom') {
      // A parent custom service adjustment is prefixed 'Service adjustment — '
      // so it can be told apart from a brand-new added custom service and
      // reconstructed with _origin: 'parent' + the original approved price.
      const isParentAdjust = name.startsWith(SVC_ADJUST_PREFIX);
      if (isParentAdjust) {
        const qty = num(l.quantity) || 1;
        const afsTotal = num(l.approved_unit_price) || 0;
        const diff = num(l.unit_price) || 0;
        const originalVal = afsTotal - diff;
        const pricePerUnit = qty > 0 ? afsTotal / qty : 0;
        const originalUnitPrice = qty > 0 ? originalVal / qty : 0;
        added.push({
          _key: l.id || `afs-svc-${i}-${Date.now()}`,
          _origin: 'parent',
          is_custom: true,
          line_item_name: name.slice(SVC_ADJUST_PREFIX.length),
          service_number: '',
          category: 'Custom',
          renovation_type: l.renovation_type || '',
          description: l.description || '',
          quantity: qty,
          unit_price: originalUnitPrice,
          total_price: originalVal,
          price_per_unit_sold: pricePerUnit,
          approval_status: l.approval_status || 'Pending',
          approved_unit_price: afsTotal,
        });
      } else {
        added.push({
          _key: l.id || `afs-svc-${i}-${Date.now()}`,
          _origin: 'added',
          is_custom: true,
          line_item_name: name,
          service_number: '',
          category: 'Custom',
          renovation_type: l.renovation_type || '',
          description: l.description || '',
          quantity: num(l.quantity) || 1,
          unit_price: num(l.unit_price) || 0,
          total_price: num(l.total_price) || num(l.unit_price) || 0,
          price_per_unit_sold: num(l.unit_price) || 0,
          approval_status: l.approval_status || 'Pending',
          approved_unit_price: num(l.approved_unit_price) || 0,
        });
      }
    } else if (cat === 'AFS Service Adjustment' || st === 'AFS Service Adjustment') {
      if (name.startsWith(ADD_SVC_PREFIX) || name.startsWith(SVC_ADJUST_PREFIX)) {
        const stripAt = name.startsWith(ADD_SVC_PREFIX) ? ADD_SVC_PREFIX.length : SVC_ADJUST_PREFIX.length;
        added.push({
          _key: l.id || `afs-svc-${i}-${Date.now()}`,
          _origin: 'added',
          is_custom: false,
          line_item_name: name.slice(stripAt),
          service_number: '',
          category: '',
          renovation_type: l.renovation_type || '',
          description: l.description || '',
          quantity: num(l.quantity) || 1,
          unit_price: num(l.unit_price) || 0,
          total_price: num(l.total_price) || num(l.unit_price) || 0,
          price_per_unit_sold: num(l.unit_price) || 0,
        });
      } else if (name.startsWith(RM_SVC_PREFIX)) {
        // Removed-service lines store the credit as a negative diff; the
        // configurator's removed rows hold the positive original value.
        const origTotal = Math.abs(num(l.total_price) || num(l.unit_price) || 0);
        removed.push({
          _key: l.id || `afs-rmsvc-${i}-${Date.now()}`,
          _origin: 'parent',
          line_item_name: name.slice(RM_SVC_PREFIX.length),
          service_number: '',
          category: '',
          renovation_type: l.renovation_type || '',
          description: '',
          quantity: num(l.quantity) || 1,
          unit_price: Math.abs(num(l.unit_price) || 0),
          total_price: origTotal,
          price_per_unit_sold: 0,
        });
      }
    }
  });
  return { added, removed };
};

const cloneServiceRows = (items, origin = 'parent') =>
  (items || []).map((it, i) => ({
    _key: it._key || it.id || `afs-svc-${i}-${Date.now()}`,
    _origin: it._origin || origin,
    line_item_name: it.line_item_name || '',
    service_number: it.service_number || '',
    category: it.category || '',
    renovation_type: it.renovation_type || '',
    description: it.description || '',
    quantity: num(it.quantity) || 1,
    unit_price: num(it.unit_price) || 0,
    total_price: num(it.total_price) > 0 ? num(it.total_price) : num(it.unit_price) * (num(it.quantity) || 1),
    price_per_unit_sold: num(it.price_per_unit_sold) || 0,
    is_custom: !!it.is_custom,
    approval_status: it.approval_status || 'N/A',
    approved_unit_price: num(it.approved_unit_price) || 0,
  }));

const cloneRows = (items, origin = 'parent', parentNames = null) =>
  (items || []).map((it, i) => {
    // An AFS Archive row does not carry its origin. A row with no recorded
    // original (no orig name and no orig SKU) is a material the rep ADDED to
    // this change order — never a parent line. Reading it as a parent row made
    // a re-save credit back an item the sold job never had, inflating the
    // credit (and the customer's refund) on every reopen-and-save.
    // Older archives were written before the orig_* fields existed, so their
    // parent lines have no recorded original either: a row that still carries a
    // parent material's name is a parent line, not a new item, and must keep
    // charging only its price difference.
    const isArchiveRow = it.source === 'AFS Archive';
    const legacyParentRow = isArchiveRow
      && !it.orig_material && !it.orig_sku
      && parentNames && parentNames.has(String(it.material || '').trim().toLowerCase());
    const rowOrigin = it._origin || it.afs_origin
      || ((it.source === 'AFS Archive' && !it.orig_material && !it.orig_sku && !legacyParentRow) ? 'added' : origin);
    const isParent = rowOrigin === 'parent';
    // Snapshot the original name/SKU/description from the sold parent contract
    // so the AFS contract can show material-name, SKU, and description
    // adjustments. For parent rows (create mode) the original is the loaded
    // value; for AFS Archive rows (update mode) it round-trips from the
    // persisted orig_* fields; added rows have no original.
    const om = it.orig_material != null ? it.orig_material : (isParent ? (it.material || '') : '');
    const os = it.orig_sku != null ? it.orig_sku : (isParent ? (it.sku || '') : '');
    const od = it.orig_description != null ? it.orig_description : (isParent ? (it.description || '') : '');
    // Snapshot the original line total (baseline) from the source row. If the
    // source didn't store a retail/allowance total, derive it from the source
    // qty × effective unit price so the baseline is correct even on parent
    // lines that never persisted a retail value. This baseline is frozen — it
    // is NOT recalculated when the user edits the live quantity.
    const srcQty = num(it.quantity) || 1;
    // Original quantity from the sold parent contract (for qty-only change
    // detection). For AFS Archive rows it round-trips from orig_quantity; for
    // parent rows (create mode) the parent's current qty is the original; for
    // added rows there is no original (null).
    const oq = (it.orig_quantity != null && num(it.orig_quantity) > 0) ? num(it.orig_quantity) : (isParent ? srcQty : null);
    const effUnit = num(it.unit_price) > 0 ? num(it.unit_price) : num(it.material_allowance);
    const baseRetail = num(it.retail) > 0 ? num(it.retail) : (effUnit > 0 ? srcQty * effUnit : 0);
    const baseAllowance = num(it.total_allowance) > 0 ? num(it.total_allowance) : srcQty * num(it.material_allowance);
    // A parent line that already carries a price-after-signing was repriced by an
    // earlier AFS change order, so that agreed price — not the pre-AFS retail — is
    // what the customer is contracted to today, and it is this change order's
    // baseline. Without advancing the baseline, a brand-new add-on cloned the old
    // AFS price against the original retail and re-billed the previous (already
    // sold) change order's deltas as fresh charges. The AFS price itself is left
    // as-is, so a freshly opened change order starts at zero difference until the
    // rep edits a price. Archive rows keep their own frozen baseline.
    const priorAfsTotal = (!isArchiveRow && isParent) ? num(it.price_per_unit_sold) * srcQty : 0;
    const baselineRetail = priorAfsTotal > 0 ? priorAfsTotal : baseRetail;
    const baselineAllowance = priorAfsTotal > 0 ? priorAfsTotal : baseAllowance;
    const base = {
      _key: it._key || it.id || `afs-${i}-${Date.now()}`,
      _origin: rowOrigin,
      material: it.material || '',
      sku: it.sku || '',
      description: it.description || '',
      _orig_material: om,
      _orig_sku: os,
      _orig_description: od,
      _orig_quantity: oq,
      quantity: srcQty,
      qty_unit: it.qty_unit || 'Each',
      material_allowance: num(it.material_allowance) || 0,
      unit_price: num(it.unit_price) || 0,
      retail: baselineRetail,
      total_allowance: baselineAllowance,
      price_per_unit_sold: num(it.price_per_unit_sold) || 0,
      store: it.store || '',
    };
    return recompute(base);
  });

// Merge rows that describe the same product at the same price (e.g. a repriced
// parent line plus an added line for the same SKU) so the add-on carries one
// adjustment per product instead of near-identical duplicates. Quantities are
// summed so the net AFS delta is unchanged. Rows with differing unit costs or
// AFS prices stay separate — their math isn't additive.
const mergeDuplicateRows = (items) => {
  const groups = new Map();
  items.forEach((r) => {
    const key = [
      String(r.material || '').trim().toLowerCase(),
      String(r.sku || '').trim().toLowerCase(),
      num(r.unit_price),
      num(r.material_allowance),
      num(r.price_per_unit_sold),
    ].join('|');
    const prev = groups.get(key);
    if (!prev) { groups.set(key, { ...r }); return; }
    prev.quantity = num(prev.quantity) + num(r.quantity);
    // Sum the frozen baselines too so a merged row's cost difference stays
    // correct (each constituent's original total contributes to the baseline).
    prev.retail = num(prev.retail) + num(r.retail);
    prev.total_allowance = num(prev.total_allowance) + num(r.total_allowance);
    if (prev._orig_quantity != null && num(prev._orig_quantity) > 0 && r._orig_quantity != null && num(r._orig_quantity) > 0) {
      prev._orig_quantity = num(prev._orig_quantity) + num(r._orig_quantity);
    }
    if (r._origin === 'added') prev._origin = 'added';
    if (!prev.description && r.description) prev.description = r.description;
    if (!prev.store && r.store) prev.store = r.store;
  });
  return Array.from(groups.values()).map(recompute);
};

export default function AfsConfiguratorPanel({
  open,
  onClose,
  quoteId,
  parentQuote,
  mode = 'create',
  existingAfsAddOn,
  sourceMaterialItems,
  onSaved,
  onRequestMaterialAddon,
  onCreateNewAfs,
  inline = false,
}) {
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const navigate = useNavigate();
  const tx = useAfsLabels();
  const [rows, setRows] = useState([]);
  const [serviceRows, setServiceRows] = useState([]);
  const [removedServiceRows, setRemovedServiceRows] = useState([]);
  const [removedRows, setRemovedRows] = useState([]);
  const { status: draftStatus, loadedDraft, saveState: saveDraft, clearDraft, skipNextSave } = useAfsDraft(quoteId, existingAfsAddOn?.id);
  const [pricingVisible, setPricingVisible] = useState(true);
  // Internal-only contingency: saved on the add-on but never shown on the AFS
  // quote/contract nor included in its totals.
  const [contingencyEnabled, setContingencyEnabled] = useState(false);
  const [contingencyAmount, setContingencyAmount] = useState('');
  const [servicesExpanded, setServicesExpanded] = useState(false);
  const [materialsExpanded, setMaterialsExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [filter, setFilter] = useState('');
  const [clearAllOpen, setClearAllOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  // Bumping this re-runs the open/load effect so the configurator resets to the
  // parent baseline (parent materials/services, no AFS prices, no added/removed
  // rows) — used by the Clear All action to "start over" in place.
  const [reloadKey, setReloadKey] = useState(0);
  const initialSnapshotRef = useRef('');
  const handleCreateRef = useRef(null);
  // Tracks whether the pointer-down that produced a drawer-backdrop click
  // started inside the panel (text-selection drag) — prevents the drag from
  // dismissing the configurator. Declared with the other hooks so it is not
  // called after the mobile/inline early return.
  const pressInsideRef = useRef(false);

  // Material catalog for the Material Title dropdown picker (mirrors the
  // Quote Builder's MaterialLines: Finished materials, filtered by the
  // parent quote's renovation type so Tile Install quotes only surface their
  // own master-pricing rows).
  const renovationType = parentQuote?.renovation_type || '';
  const region = parentQuote?.region || '';
  // General material catalog (pre-rep baseline) plus this rep's own entries,
  // already filtered by the parent quote's renovation type.
  const catalogMaterials = useMaterialCatalog(renovationType);
  // The user's own saved materials lead the list (badged "Mine" in the picker).
  const { personalMaterials, savePersonalMaterial } = usePersonalMaterials();
  const materials = useMemo(
    () => [...(personalMaterials || []), ...catalogMaterials],
    [catalogMaterials, personalMaterials]
  );

  // Initialize the working copy whenever the panel opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        // Parent's current material lines — baseline for the create-mode pre-fill
        // AND the update-mode removal diff (anything absent from the archive was
        // credited back). Drop incomplete / zero-value noise (e.g. customer-
        // supplied $0 rows) so the configurator starts clean.
        const parentMaterials = (sourceMaterialItems || []).filter((it) => {
          const name = String(it.material || '').trim();
          // Keep all named material lines — even $0 rows (e.g. customer-supplied
          // items) so they remain visible and editable in the configurator.
          return name;
        });

        let loadedRows = [];
        let deducedRemovedRows = [];
        if (mode === 'update' && existingAfsAddOn?.id) {
          try {
            const archived = await base44.entities.MaterialLineItem.filter({ quote_id: existingAfsAddOn.id });
            if (!cancelled && archived && archived.length > 0) {
              loadedRows = cloneRows(archived, 'parent', new Set(parentMaterials.map((p) => String(p.material || '').trim().toLowerCase())));
              // Removed materials = parent lines absent from the archive (they were
              // credited back at a prior save). Reconstructed from the parent's
              // original price fields so the credit value stays accurate.
              // A parent line is "represented" by an archive row if it matches
              // EITHER the archive row's current material/SKU (an unchanged or
              // qty/price-only edit) OR the archive row's orig_material/orig_sku
              // (the original was replaced with a different product). Without the
              // orig_* check, a replaced material's original line isn't found in
              // the archive's current names and gets deduced as a removal —
              // producing a duplicate credit on top of the replacement's credit.
              const archiveKeys = new Set();
              loadedRows.forEach((r) => {
                archiveKeys.add(`${String(r.material || '').trim().toLowerCase()}|${String(r.sku || '').trim().toLowerCase()}`);
                if (r._orig_material) {
                  archiveKeys.add(`${String(r._orig_material).trim().toLowerCase()}|${String(r._orig_sku || '').trim().toLowerCase()}`);
                }
              });
              deducedRemovedRows = cloneRows(parentMaterials.filter((p) =>
                !archiveKeys.has(`${String(p.material || '').trim().toLowerCase()}|${String(p.sku || '').trim().toLowerCase()}`)
              ));
            }
          } catch (e) { /* fall through to parent lines */ }
        }
        if (loadedRows.length === 0 && deducedRemovedRows.length === 0) {
          loadedRows = cloneRows(parentMaterials);
        }

        // Services pre-fill from the parent quote's current service line items,
        // PLUS (in update mode) the add-on's own added/custom/removed service
        // adjustments so they round-trip across reopens. Without reloading the
        // add-on's service lines, re-saving wipes them — and custom line items
        // never persist, so they never reach the Approvals page.
        let loadedServiceRows = [];
        let deducedRemovedServiceRows = [];
        let addonServiceRows = [];
        let addonRemovedServiceRows = [];
        try {
          if (mode === 'update' && existingAfsAddOn?.id) {
            const addonSvc = await base44.entities.ServiceLineItem.filter({ quote_id: existingAfsAddOn.id });
            if (!cancelled && addonSvc && addonSvc.length > 0) {
              const recon = reconstructAddonServiceRows(addonSvc);
              addonServiceRows = recon.added;
              addonRemovedServiceRows = recon.removed;
            }
          }
        } catch (e) { /* add-on service archive optional */ }
        try {
          const parentSvc = await base44.entities.ServiceLineItem.filter({ quote_id: quoteId });
          if (!cancelled) {
            // Parent services already credited back on the add-on are held in
            // removedServiceRows (with a Restore option) — don't also show them
            // as active parent rows, or re-saving would double-count them.
            const removedNames = new Set(addonRemovedServiceRows.map((r) =>
              String(r.line_item_name || '').trim().toLowerCase()
            ));
            const svcFiltered = (parentSvc || []).filter((s) =>
              !s.is_optional &&
              s.service_type !== 'AFS Service Adjustment' &&
              s.category !== 'AFS Adjustment' &&
              s.service_type !== 'AFS Adjustment' &&
              !removedNames.has(String(s.line_item_name || '').trim().toLowerCase())
            );
            loadedServiceRows = [...addonServiceRows, ...cloneServiceRows(svcFiltered)];
            deducedRemovedServiceRows = addonRemovedServiceRows;
          }
        } catch (e) { /* services optional */ }

        if (!cancelled) {
          setRows(loadedRows);
          setServiceRows(loadedServiceRows);
          setRemovedRows(deducedRemovedRows);
          setRemovedServiceRows(deducedRemovedServiceRows);
          setPricingVisible(existingAfsAddOn?.afs_pricing_visible !== false);
          const loadedContEnabled = !!existingAfsAddOn?.afs_contingency_enabled;
          const loadedContAmount = loadedContEnabled && num(existingAfsAddOn?.afs_contingency_amount) > 0 ? String(existingAfsAddOn.afs_contingency_amount) : '';
          setContingencyEnabled(loadedContEnabled);
          setContingencyAmount(loadedContAmount);
          initialSnapshotRef.current = JSON.stringify({ rows: loadedRows, svc: loadedServiceRows, removed: deducedRemovedRows, removedSvc: deducedRemovedServiceRows, pricingVisible: existingAfsAddOn?.afs_pricing_visible !== false, contingencyEnabled: loadedContEnabled, contingencyAmount: loadedContAmount });
          // Restore any server-saved personal draft so unsaved edits survive a
          // page refresh, device switch, or leaving/reopening the configurator.
          // The committed snapshot stays as the isDirty baseline, so the
          // "Unsaved changes" indicator still reflects uncommitted work.
          if (loadedDraft) {
            const draft = loadedDraft;
            // Only restore a draft that actually carries work (added/removed
            // lines). An all-empty draft would clobber the freshly loaded
            // parent materials/services and make the sections show "(0)".
            const hasDraftWork =
              (Array.isArray(draft.rows) && draft.rows.length > 0) ||
              (Array.isArray(draft.svc) && draft.svc.length > 0) ||
              (Array.isArray(draft.removed) && draft.removed.length > 0) ||
              (Array.isArray(draft.removedSvc) && draft.removedSvc.length > 0);
            const currentAddonId = existingAfsAddOn?.id || null;
            if (hasDraftWork && Array.isArray(draft.rows) && draft.addonId === currentAddonId) {
              skipNextSave();
              // Only override arrays the draft actually captured. A draft saved
              // during a failed service load would have an empty svc array —
              // restoring it would wipe the freshly loaded parent services
              // (including approved custom lines). Keep the freshly loaded rows
              // when the draft has no content for that array.
              if (Array.isArray(draft.rows) && draft.rows.length > 0) setRows(draft.rows.map(recompute));
              if (Array.isArray(draft.svc) && draft.svc.length > 0) setServiceRows(draft.svc);
              if (Array.isArray(draft.removed) && draft.removed.length > 0) setRemovedRows(draft.removed);
              if (Array.isArray(draft.removedSvc) && draft.removedSvc.length > 0) setRemovedServiceRows(draft.removedSvc);
              if (typeof draft.pricingVisible === 'boolean') setPricingVisible(draft.pricingVisible);
              if (typeof draft.contingencyEnabled === 'boolean') setContingencyEnabled(draft.contingencyEnabled);
              if (draft.contingencyAmount != null) setContingencyAmount(String(draft.contingencyAmount));
            }
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, existingAfsAddOn?.id, reloadKey, loadedDraft]);

  // Autosave the working state to the user's personal draft on the server so
  // unsaved edits survive a page refresh, device switch, or leaving/reopening
  // the configurator. The draft is cleared on a successful commit to the
  // backend.
  useEffect(() => {
  if (!open || !quoteId || quoteId === 'new' || loading) return;
  // Don't persist an all-empty draft — it would clobber freshly loaded
  // parent materials/services on the next reopen and show "(0)".
  const allEmpty =
    (!rows || rows.length === 0) &&
    (!serviceRows || serviceRows.length === 0) &&
    (!removedRows || removedRows.length === 0) &&
    (!removedServiceRows || removedServiceRows.length === 0);
  if (allEmpty) return;
  saveDraft({ rows, svc: serviceRows, removed: removedRows, removedSvc: removedServiceRows, pricingVisible, contingencyEnabled, contingencyAmount });
  }, [open, quoteId, loading, rows, serviceRows, removedRows, removedServiceRows, pricingVisible, contingencyEnabled, contingencyAmount, saveDraft]);

  const updateRow = (idx, field, value) => {
    setRows(prev => {
      const next = [...prev];
      next[idx] = recompute({ ...next[idx], [field]: value });
      return next;
    });
  };

  // Replace a full row object (used by AfsLineRow for live edits + cancel-restore).
  const setRow = (idx, fullRow) => {
    setRows(prev => {
      const next = [...prev];
      next[idx] = recompute(fullRow);
      return next;
    });
  };

  const [newKey, setNewKey] = useState(null);

  const addAddonRow = () => {
    const key = `afs-addon-${Date.now()}`;
    setNewKey(key);
    setRows(prev => [...prev, recompute({
      _key: key,
      _origin: 'added',
      material: '', sku: '', description: '',
      _orig_material: '', _orig_sku: '', _orig_description: '',
      quantity: 1, qty_unit: 'Each',
      material_allowance: 0, unit_price: 0, retail: 0,
      total_allowance: 0, price_per_unit_sold: 0, store: '',
    })]);
  };

  const deleteRow = (idx) => {
    setRows(prev => {
      const row = prev[idx];
      if (row && row._origin === 'parent') {
        // Removing an original material line → record it as a credit (removed).
        setRemovedRows(r => [...r, { ...row }]);
      }
      return prev.filter((_, i) => i !== idx);
    });
  };

  const restoreRemoved = (idx) => {
    setRemovedRows(prev => {
      const row = prev[idx];
      if (row) setRows(r => [...r, recompute({ ...row, _origin: 'parent' })]);
      return prev.filter((_, i) => i !== idx);
    });
  };

  // ---- Service row handlers ----
  const setServiceRow = (idx, fullRow) => {
    setServiceRows(prev => {
      const next = [...prev];
      next[idx] = fullRow;
      return next;
    });
  };

  const deleteServiceRow = (idx) => {
    setServiceRows(prev => {
      const row = prev[idx];
      if (row && row._origin === 'parent') {
        setRemovedServiceRows(r => [...r, { ...row }]);
      }
      return prev.filter((_, i) => i !== idx);
    });
  };

  const restoreRemovedService = (idx) => {
    setRemovedServiceRows(prev => {
      const row = prev[idx];
      if (row) setServiceRows(r => [...r, { ...row, _origin: 'parent' }]);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const [newSvcKey, setNewSvcKey] = useState(null);
  const [catalogOpen, setCatalogOpen] = useState(false);

  // Added services come straight from the service catalog: each picked item
  // becomes an "added" AFS row carrying the catalog price. Picking a service
  // already on the quote raises its quantity instead of duplicating the line.
  const handleCatalogAdd = ({ newLines = [], increments = [] } = {}) => {
    setServiceRows(prev => {
      const incrementsByKey = new Map(increments.map((i) => [String(i.key), i.quantity]));
      let next = prev.map((r) => {
        const add = incrementsByKey.get(String(r._key));
        if (!add || r._origin !== 'added') return r;
        const quantity = num(r.quantity) + add;
        return { ...r, quantity, total_price: num(r.unit_price) * quantity };
      });
      if (newLines.length) {
        const stamp = Date.now();
        next = [...next, ...newLines.map((line, i) => ({
          _key: `afs-cat-${stamp}-${i}`,
          _origin: 'added',
          line_item_name: line.line_item_name || '',
          service_number: line.service_number || '',
          category: line.service_type || '',
          renovation_type: renovationType,
          description: line.description || '',
          quantity: line.quantity || 1,
          unit_price: num(line.unit_price),
          total_price: num(line.unit_price) * (line.quantity || 1),
          price_per_unit_sold: 0,
        }))];
      }
      return next;
    });
  };

  // A line item that isn't in the catalog is added by hand and priced by the
  // user (it goes through custom-line approval like the builder's custom items).
  const addCustomServiceRow = () => {
    const key = `afs-svc-${Date.now()}`;
    setNewSvcKey(key);
    setServiceRows(prev => [...prev, {
      _key: key,
      _origin: 'added',
      is_custom: true,
      line_item_name: '', service_number: '', category: '', renovation_type: renovationType, description: '',
      quantity: 1, unit_price: 0, total_price: 0, price_per_unit_sold: 0,
    }]);
  };



  const [pendingClear, setPendingClear] = useState(null);

  const removedDiff = (r) => {
    const originalVal = num(r.retail) > 0 ? num(r.retail) : num(r.total_allowance);
    return -originalVal; // full credit back to the customer
  };

  const totals = useMemo(() => {
    const rate = num(parentQuote?.tax_rate) || 13;
    const rowSubtotal = rows.reduce((sum, r) => sum + rowDiff(r), 0);
    const removedSubtotal = removedRows.reduce((sum, r) => sum + removedDiff(r), 0);
    const svcSubtotal = serviceRows.reduce((sum, r) => sum + serviceRowDiff(r), 0);
    const removedSvcSubtotal = removedServiceRows.reduce((sum, r) => sum + removedServiceDiff(r), 0);
    const contingencyValue = contingencyEnabled && num(contingencyAmount) > 0 ? num(contingencyAmount) : 0;
    const subtotal = rowSubtotal + removedSubtotal + svcSubtotal + removedSvcSubtotal + contingencyValue;
    const tax = subtotal * (rate / 100);
    const total = subtotal + tax;
    return { rate, subtotal, tax, total };
  }, [rows, removedRows, serviceRows, removedServiceRows, parentQuote?.tax_rate, contingencyEnabled, contingencyAmount]);

  const originalTotal = useMemo(
    () => (sourceMaterialItems || []).reduce((s, r) => s + (num(r.retail) > 0 ? num(r.retail) : num(r.total_allowance)), 0),
    [sourceMaterialItems]
  );
  const originalServiceTotal = useMemo(
    () => serviceRows.reduce((s, r) => {
      if (r._origin === 'added') return s;
      return s + (num(r.total_price) > 0 ? num(r.total_price) : num(r.unit_price) * (num(r.quantity) || 1));
    }, 0),
    [serviceRows]
  );

  // Search-filtered view of rows (totals always computed from the full set).
  const visibleRows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      String(r.material || '').toLowerCase().includes(q) ||
      String(r.sku || '').toLowerCase().includes(q) ||
      String(r.description || '').toLowerCase().includes(q)
    );
  }, [rows, filter]);

  const visibleServiceRows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return serviceRows;
    return serviceRows.filter((r) =>
      String(r.line_item_name || '').toLowerCase().includes(q) ||
      String(r.service_number || '').toLowerCase().includes(q) ||
      String(r.description || '').toLowerCase().includes(q)
    );
  }, [serviceRows, filter]);

  // Unsaved-change signal: rows have diverged from the snapshot captured at load.
  const isDirty = useMemo(
    () => JSON.stringify({ rows, svc: serviceRows, removed: removedRows, removedSvc: removedServiceRows, pricingVisible, contingencyEnabled, contingencyAmount }) !== initialSnapshotRef.current,
    [rows, serviceRows, removedRows, removedServiceRows, pricingVisible, contingencyEnabled, contingencyAmount]
  );

  // Ctrl/Cmd+S anywhere in the panel triggers the primary save action.
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!savingRef.current) handleCreateRef.current && handleCreateRef.current();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    // Keep the latest handleCreate available to the Ctrl/Cmd+S handler without
    // rebinding the listener every render (avoids stale-closure drift).
    useEffect(() => { handleCreateRef.current = handleCreate; });

  const buildPayload = () => {
    // Pre-flight: every row with an AFS sold price needs valid qty + material name + positive price
    const errors = [];
    rows.forEach((r, i) => {
      const afs = num(r.price_per_unit_sold);
      if (afs <= 0) return; // rows without an AFS price are not adjustments
      const missing = [];
      if (!String(r.material || '').trim()) missing.push(tx('material name'));
      if (!Number.isFinite(num(r.quantity)) || num(r.quantity) <= 0) missing.push(tx('quantity'));
      if (!Number.isFinite(afs) || afs <= 0) missing.push(tx('AFS sold unit price'));
      if (missing.length) errors.push(`${r.material || tx('Row {n}', { n: i + 1 })}: ${missing.join(', ')}`);
    });
    serviceRows.forEach((r, i) => {
      const afs = num(r.price_per_unit_sold);
      if (afs <= 0) return;
      const missing = [];
      if (!String(r.line_item_name || '').trim()) missing.push(tx('service name'));
      if (!Number.isFinite(num(r.quantity)) || num(r.quantity) <= 0) missing.push(tx('quantity'));
      if (missing.length) errors.push(`${tx('Service {name}', { name: r.line_item_name || tx('Row {n}', { n: i + 1 }) })}: ${missing.join(', ')}`);
    });
    // Custom line items require a name and a positive price before they can be
    // submitted for approval (price_per_unit_sold is 0 on added service rows,
    // so they are not caught by the block above).
    serviceRows.forEach((r, i) => {
      if (!r.is_custom) return;
      const missing = [];
      if (!String(r.line_item_name || '').trim()) missing.push(tx('line item name'));
      if (!Number.isFinite(num(r.unit_price)) || num(r.unit_price) <= 0) missing.push(tx('unit price'));
      if (missing.length) errors.push(`${tx('Custom item {name}', { name: r.line_item_name || tx('Row {n}', { n: i + 1 }) })}: ${missing.join(', ')}`);
    });

    // Collapse rows that are the same product at the same price (e.g. a
    // repriced parent line plus an added line for the same SKU) into one row
    // so the add-on records a single adjustment instead of duplicates.
    const mergedRows = mergeDuplicateRows(rows);
    const mergedRemovedRows = mergeDuplicateRows(removedRows);

    // Include a parent row when it has a price change OR a material-name/SKU/
    // description edit, so name/SKU/description adjustments reach the contract
    // even when the AFS price is unchanged.
    const afsItems = mergedRows
      .filter(r => {
        if (r._origin === 'added') return num(r.price_per_unit_sold) > 0;
        const hasPriceChange = num(r.price_per_unit_sold) > 0 && Math.abs(rowDiff(r)) > 0;
        return hasPriceChange || hasFieldChange(r);
      })
      .map(r => ({
        material: r.material, sku: r.sku, description: r.description,
        quantity: num(r.quantity),
        retail: num(r.retail), total_allowance: num(r.total_allowance),
        price_per_unit_sold: num(r.price_per_unit_sold),
        origin: r._origin || 'parent',
        orig_material: r._orig_material || '',
        orig_sku: r._orig_sku || '',
        orig_description: r._orig_description || '',
        orig_quantity: r._orig_quantity != null ? num(r._orig_quantity) : 0,
      }));

    const removedItems = mergedRemovedRows.map(r => ({
      material: r.material, sku: r.sku, quantity: num(r.quantity),
      retail: num(r.retail), total_allowance: num(r.total_allowance),
    }));

    // Archived material-line copy (all rows) — tagged 'AFS Archive' on the
    // add-on so the Quote Builder hides them from its Materials tab while the
    // configurator can still round-trip prior AFS prices on reopen. The orig_*
    // fields persist the sold parent contract's original name/SKU/description
    // so adjustments round-trip across reopens.
    const materialLines = mergedRows.map(r => ({
      material: r.material, sku: r.sku, description: r.description,
      orig_material: r._orig_material || '',
      orig_sku: r._orig_sku || '',
      orig_description: r._orig_description || '',
      orig_quantity: r._orig_quantity != null ? num(r._orig_quantity) : 0,
      quantity: num(r.quantity), qty_unit: r.qty_unit,
      material_allowance: num(r.material_allowance), unit_price: num(r.unit_price),
      retail: num(r.retail), price_per_unit_sold: num(r.price_per_unit_sold),
      total_allowance: num(r.total_allowance), store: r.store || '',
    }));

    // Service AFS items: only added services (scope additions). Parent services
    // have no AFS price field, so they never produce a price adjustment — only
    // removals (handled separately as credits).
    const serviceAfsItems = serviceRows
      .filter(r => {
        if (r._origin === 'added') return num(r.unit_price) > 0;
        // An approved custom parent service can be repriced in AFS — include
        // it when the admin has set a new AFS sold unit price.
        if (r.is_custom && num(r.price_per_unit_sold) > 0) return true;
        return false;
      })
      .map(r => ({
        line_item_name: r.line_item_name, service_number: r.service_number,
        category: r.category, renovation_type: r.renovation_type, description: r.description,
        quantity: num(r.quantity), unit_price: num(r.unit_price),
        total_price: num(r.total_price),
        price_per_unit_sold: r._origin === 'added' ? num(r.unit_price) : num(r.price_per_unit_sold),
        is_custom: !!r.is_custom,
        origin: r._origin || 'parent',
      }));

    const removedServiceItems = removedServiceRows.map(r => ({
      line_item_name: r.line_item_name, service_number: r.service_number,
      quantity: num(r.quantity), unit_price: num(r.unit_price),
      total_price: num(r.total_price),
    }));

    return { errors, afsItems, materialLines, removedItems, serviceAfsItems, removedServiceItems };
  };

  const runSave = async (afsItems, materialLines, removedItems = [], serviceAfsItems = [], removedServiceItems = []) => {
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await base44.functions.invoke('createAfsAddon', {
        quoteId,
        taxRate: parentQuote.tax_rate || 13,
        mode,
        pricingVisible,
        contingencyEnabled,
        contingencyAmount: num(contingencyAmount),
        addonId: mode === 'update' ? existingAfsAddOn?.id : undefined,
        afsItems,
        materialLines,
        removedItems,
        serviceAfsItems,
        removedServiceItems,
        parentQuote: {
          customer_id: parentQuote.customer_id, customer_name: parentQuote.customer_name,
          customer_email: parentQuote.customer_email, customer_phone: parentQuote.customer_phone,
          customer_address: parentQuote.customer_address, store_number: parentQuote.store_number,
          store_name: parentQuote.store_name, district: parentQuote.district, region: parentQuote.region,
        },
      });
      const data = result?.data || result;
      if (!data || data.error) throw new Error(data?.error || tx('Failed'));

      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['childAddOnQuotes', quoteId] });
      // Remove (not just invalidate) the add-on quote cache so the contract
      // preview rebuilds from the latest saved afs_pricing_visible value with no
      // stale-then-fresh window where an old contract could be rendered.
      queryClient.removeQueries({ queryKey: ['quote', data.addonId] });
      queryClient.invalidateQueries({ queryKey: ['serviceLines', data.addonId] });
      queryClient.invalidateQueries({ queryKey: ['materialLines', data.addonId] });

      // Prime the add-on's own quote cache (and the parent's child-add-on list)
      // so the QuotePreview loads instantly after navigation. Without this, the
      // preview's `Quote.filter({ id })` query can race the backend write and
      // resolve with an empty array, which caches as success-with-no-data and
      // leaves the preview stuck on its loading spinner permanently.
      if (data.addonId) {
        try {
          const freshAddon = await base44.entities.Quote.get(data.addonId);
          queryClient.setQueryData(['quote', data.addonId], [freshAddon]);
          if (data.action === 'created') {
            queryClient.setQueryData(['childAddOnQuotes', quoteId], (old = []) => {
              const list = Array.isArray(old) ? old : [];
              return list.some(q => q.id === freshAddon.id) ? list : [freshAddon, ...list];
            });
          }
        } catch (e) { /* refetch will still reconcile */ }
      }

      onSaved?.(data);
      await clearDraft();
      // Take the user straight to the AFS add-on's preview after a create or
      // update, instead of leaving them in the parent quote's Quote Builder.
      if ((data.action === 'created' || data.action === 'updated') && data.addonId) {
        navigate(`/quote-preview/${data.addonId}`);
        return;
      }
      onClose?.();
    } catch (e) {
      // Prefer the reason the backend sent over axios's generic "status code 500"
      // so a temporarily busy app reads as such instead of looking like a crash.
      const detail = e?.response?.data?.error || e?.message || tx('Unknown error');
      toast.error(tx('Failed to create AFS add-on: ') + detail);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleCreate = async () => {
    if (isLocked) {
      toast.error(tx('AFS contract is sold and locked — admins can still edit'));
      return;
    }
    if (!parentQuote || !quoteId || quoteId === 'new') return;
    if (savingRef.current) return;

    const { errors, afsItems, materialLines, removedItems, serviceAfsItems, removedServiceItems } = buildPayload();
    if (errors.length) {
      toast.error(tx('Cannot create AFS add-on — missing fields'), { description: errors.join(' · '), duration: 8000 });
      return;
    }

    const hasServiceDiffs = serviceAfsItems.length > 0 || removedServiceItems.length > 0;
    // An AFS add-on may be created with all AFS unit prices left blank — the
    // configurator still archives the material/service lines (net $0). Only
    // block a truly empty save (no rows, no removals, nothing to archive).
    if (afsItems.length === 0 && removedItems.length === 0 && !hasServiceDiffs && rows.length === 0 && serviceRows.length === 0) {
      toast.info(tx('Nothing to save — add a line or set an AFS sold unit price.'));
      return;
    }

    // Clearing every adjustment on an existing add-on wipes it — confirm first.
    if (afsItems.length === 0 && removedItems.length === 0 && !hasServiceDiffs && existingAfsAddOn) {
      setPendingClear({ afsItems, materialLines });
      return;
    }

    await runSave(afsItems, materialLines, removedItems, serviceAfsItems, removedServiceItems);
  };

  const confirmClear = async () => {
    const p = pendingClear;
    setPendingClear(null);
    if (!p) return;
    await runSave(p.afsItems, p.materialLines, [], [], []);
  };

  // Explicit "Clear All" from the top toolbar: wipe every AFS adjustment
  // (including saved ones on an existing add-on) and reset the configurator to
  // the parent baseline so the user can start over. A confirmation prompt
  // guards the destructive removal.
  const handleClearAllConfirm = async () => {
    setClearAllOpen(false);
    if (savingRef.current || clearing) return;
    // Clear saved adjustments on the backend (update mode only — in create mode
    // there is no add-on to clear yet, so we only reset the local draft).
    if (existingAfsAddOn?.id) {
      setClearing(true);
      try {
        const result = await base44.functions.invoke('createAfsAddon', {
          quoteId,
          taxRate: parentQuote.tax_rate || 13,
          mode: 'update',
          addonId: existingAfsAddOn.id,
          pricingVisible,
          contingencyEnabled: false,
          contingencyAmount: 0,
          afsItems: [],
          materialLines: [],
          removedItems: [],
          serviceAfsItems: [],
          removedServiceItems: [],
          parentQuote: {
            customer_id: parentQuote.customer_id, customer_name: parentQuote.customer_name,
            customer_email: parentQuote.customer_email, customer_phone: parentQuote.customer_phone,
            customer_address: parentQuote.customer_address, store_number: parentQuote.store_number,
            store_name: parentQuote.store_name, district: parentQuote.district, region: parentQuote.region,
          },
        });
        const data = result?.data || result;
        if (!data || data.error) throw new Error(data?.error || tx('Failed'));
        queryClient.invalidateQueries({ queryKey: ['quotes'] });
        queryClient.invalidateQueries({ queryKey: ['childAddOnQuotes', quoteId] });
        queryClient.removeQueries({ queryKey: ['quote', existingAfsAddOn.id] });
        queryClient.invalidateQueries({ queryKey: ['serviceLines', existingAfsAddOn.id] });
        queryClient.invalidateQueries({ queryKey: ['materialLines', existingAfsAddOn.id] });
        toast.success(tx('All AFS adjustments cleared.'));
      } catch (e) {
        toast.error(tx('Failed to clear AFS adjustments: ') + (e?.message || tx('Unknown error')));
      } finally {
        setClearing(false);
      }
    } else {
      toast.success(tx('All AFS adjustments cleared.'));
    }
    // Reset the configurator to the parent baseline IN PLACE (do NOT call
    // onSaved — that closes the panel, which would prevent the user from
    // immediately entering new changes after a Clear All). Drop the saved
    // draft first so the reload doesn't re-hydrate it, then bump reloadKey to
    // re-run the load effect with a fresh parent baseline.
    await clearDraft();
    skipNextSave();
    setReloadKey((k) => k + 1);
    // Clear All also removes the saved contingency (the reload would otherwise
    // re-read the stale value from the prop).
    setContingencyEnabled(false);
    setContingencyAmount('');
  };

  // Structured preview of what the AFS add-on captures: price changes, additions,
  // and removals. Mirrors the backend notes so the rep sees the exact output.
  const preview = useMemo(() => {
    // Show parent rows with a price adjustment, a replacement, or a field-only
    // edit (name/SKU/description/qty) so saved detail changes are visible even
    // when no AFS sold price is entered.
    const changes = rows
      .filter((r) => r._origin !== 'added' && (isReplacement(r) || hasFieldChange(r) || (num(r.price_per_unit_sold) > 0 && Math.abs(rowDiff(r)) > 0)))
      .map((r) => {
        const originalVal = num(r.retail) > 0 ? num(r.retail) : num(r.total_allowance);
        const afsTotal = num(r.price_per_unit_sold) * (num(r.quantity) || 1);
        const diff = afsTotal - originalVal;
        const sign = diff >= 0 ? '+' : '-';
        const adj = [];
        if (r._orig_material && String(r._orig_material) !== String(r.material || '')) adj.push(tx('Name: "{from}"→"{to}"', { from: r._orig_material, to: r.material || '' }));
        if (r._orig_sku && String(r._orig_sku) !== String(r.sku || '')) adj.push(tx('SKU: "{from}"→"{to}"', { from: r._orig_sku, to: r.sku || '' }));
        if (r._orig_description && String(r._orig_description) !== String(r.description || '')) adj.push(tx('Description changed'));
        if (r._orig_quantity != null && String(r.quantity ?? '').trim() !== '' && Math.abs(num(r._orig_quantity) - num(r.quantity)) > 0.0001) adj.push(tx('Qty: {from} → {to}', { from: num(r._orig_quantity), to: num(r.quantity) }));
        // A replacement shows the credit + charge even with a blank AFS price
        // (the charge is then $0); a non-replacement only shows it when priced.
        const showPricing = num(r.price_per_unit_sold) > 0 || isReplacement(r);
        const priceDetail = showPricing
          ? tx('Credit -${credit} → Charge +${charge} (net {net})', {
              credit: originalVal.toFixed(2),
              charge: afsTotal.toFixed(2),
              net: `${sign}$${Math.abs(diff).toFixed(2)}`,
            })
          : '';
        const detail = [priceDetail, ...adj].filter(Boolean).join(' · ');
        return { label: `${r.material || '—'} (${r.sku || 'N/A'})`, detail, net: showPricing ? `${sign}$${Math.abs(diff).toFixed(2)}` : '—', diff: showPricing ? diff : 0 };
      });
    const additions = rows
      .filter((r) => r._origin === 'added' && num(r.price_per_unit_sold) > 0)
      .map((r) => {
        const afsTotal = num(r.price_per_unit_sold) * (num(r.quantity) || 1);
        return { label: `${r.material || '—'} (${r.sku || 'N/A'})`, detail: tx('Added · Qty {qty} @ ${price}', { qty: num(r.quantity).toFixed(2), price: num(r.price_per_unit_sold).toFixed(2) }), net: `+$${afsTotal.toFixed(2)}`, diff: afsTotal };
      });
    const removals = removedRows.map((r) => {
      const originalVal = num(r.retail) > 0 ? num(r.retail) : num(r.total_allowance);
      return { label: `${r.material || '—'} (${r.sku || 'N/A'})`, detail: tx('Removed · credit back'), net: `-$${originalVal.toFixed(2)}`, diff: -originalVal };
    });
    const svcChanges = serviceRows
      .filter((r) => r._origin !== 'added' && r.is_custom && num(r.price_per_unit_sold) > 0)
      .map((r) => {
        const originalVal = num(r.total_price) > 0 ? num(r.total_price) : num(r.unit_price) * (num(r.quantity) || 1);
        const afsTotal = num(r.price_per_unit_sold) * (num(r.quantity) || 1);
        const diff = afsTotal - originalVal;
        const sign = diff >= 0 ? '+' : '-';
        return { label: `${r.line_item_name || '—'}`, detail: tx('Adjusted · Original ${orig} → AFS ${afs}', { orig: originalVal.toFixed(2), afs: afsTotal.toFixed(2) }), net: `${sign}$${Math.abs(diff).toFixed(2)}`, diff };
      });
    const svcAdditions = serviceRows
      .filter((r) => r._origin === 'added' && num(r.unit_price) > 0)
      .map((r) => {
        const addTotal = num(r.unit_price) * (num(r.quantity) || 1);
        return { label: `${r.line_item_name || '—'}`, detail: tx('Added service · Qty {qty} @ ${price}', { qty: num(r.quantity).toFixed(2), price: num(r.unit_price).toFixed(2) }), net: `+$${addTotal.toFixed(2)}`, diff: addTotal };
      });
    const svcRemovals = removedServiceRows.map((r) => {
      const originalVal = num(r.total_price) > 0 ? num(r.total_price) : num(r.unit_price) * (num(r.quantity) || 1);
      return { label: `${r.line_item_name || '—'}`, detail: tx('Removed service · credit back'), net: `-$${originalVal.toFixed(2)}`, diff: -originalVal };
    });
    return { changes, additions, removals, svcChanges, svcAdditions, svcRemovals };
  }, [rows, removedRows, serviceRows, removedServiceRows, tx]);

  const previewCount = preview.changes.length + preview.additions.length + preview.removals.length + preview.svcChanges.length + preview.svcAdditions.length + preview.svcRemovals.length;

  // Sold-lock: an AFS add-on that is Sold or Sold Paid in Full can no longer be
  // updated. Admins may still override and edit. Create mode is never locked.
  // `isSold` gates the locked notice + "Create New AFS" button (shown to everyone
  // so admins can see the sold state too); `isLocked` gates the save action
  // (disabled for non-admins, enabled for admins).
  const isSold = mode === 'update'
    && !!existingAfsAddOn
    && ['Sold', 'Sold Paid in Full'].includes(existingAfsAddOn.status);
  const isLocked = isSold && user?.role !== 'admin';

  if (!open) return null;

  const hasAfsDiffs = rows.some(r => num(r.price_per_unit_sold) > 0 && Math.abs(rowDiff(r)) > 0) || removedRows.length > 0 || serviceRows.some(r => r._origin === 'added' && num(r.unit_price) > 0) || removedServiceRows.length > 0;

  const contingencyControl = (compact) => (
    <AfsContingencyControl
      compact={compact}
      enabled={contingencyEnabled}
      amount={contingencyAmount}
      disabled={isLocked}
      onEnabledChange={setContingencyEnabled}
      onAmountChange={setContingencyAmount}
    />
  );
  const actionLabel = saving
    ? tx(mode === 'update' ? 'Updating AFS Add-on...' : 'Creating AFS Add-on...')
    : tx(mode === 'update' ? 'Update AFS Add-on' : 'Create AFS Add-on');

  const servicesCatalogDialog = (
    <CatalogPanel
      open={catalogOpen}
      onOpenChange={setCatalogOpen}
      renovationType={renovationType}
      region={region}
      quoteId={quoteId}
      existingLines={serviceRows}
      readOnly={isLocked}
      onAdd={handleCatalogAdd}
    />
  );

  // Collapsible Services + Material sections — shared by both mobile/inline and desktop layouts.
  const servicesSection = (
    <div className="rounded-md border" style={{ borderColor: C.border, background: C.white }}>
      <button
        type="button"
        onClick={() => setServicesExpanded(v => !v)}
        className="w-full flex items-center justify-between px-3 py-2.5"
      >
        <div className="flex items-center gap-2 min-w-0">
          {servicesExpanded ? <ChevronDown className="w-4 h-4 shrink-0" style={{ color: C.textSecondary }} /> : <ChevronRight className="w-4 h-4 shrink-0" style={{ color: C.textSecondary }} />}
          <span className="text-xs uppercase tracking-wide font-semibold" style={{ color: C.textPrimary }}>{tx('Services')}</span>
          <span className="text-xs" style={{ color: C.textSecondary }}>({serviceRows.length})</span>
          <span className="text-xs font-semibold truncate" style={{ color: C.emerald }}>${originalServiceTotal.toFixed(2)}</span>
        </div>
        <span className="text-[10px] shrink-0" style={{ color: C.textSecondary }}>{servicesExpanded ? tx('Collapse') : tx('Expand')}</span>
      </button>
      {servicesExpanded && (
        <div className="px-3 pb-3 space-y-2.5 border-t" style={{ borderColor: C.border }}>
          {serviceRows.length === 0 ? (
            <p className="text-xs py-4 text-center" style={{ color: C.textSecondary }}>{tx('No services on this quote — add one below.')}</p>
          ) : visibleServiceRows.length === 0 ? (
            <p className="text-xs text-center py-6" style={{ color: C.textSecondary }}>{tx('No services match "{q}".', { q: filter })}</p>
          ) : visibleServiceRows.map((r) => (
            <AfsServiceRow key={r._key} row={r} index={serviceRows.indexOf(r)} onUpdate={setServiceRow} onDelete={deleteServiceRow} isMobile={isMobile || inline} initiallyEditing={r._key === newSvcKey} />
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              disabled={isLocked}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold rounded-md border transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ borderColor: '#f35f20', color: '#ffffff', background: '#f35f20' }}
            >
              <Plus className="w-3.5 h-3.5" /> {tx('Add from Catalog')}
            </button>
            <button
              type="button"
              onClick={addCustomServiceRow}
              disabled={isLocked}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-md border border-dashed transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ borderColor: C.inputBorder, color: C.textSecondary }}
            >
              <Plus className="w-3.5 h-3.5" /> {tx('Custom line')}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const materialsSection = (
    <div className="rounded-md border" style={{ borderColor: C.border, background: C.white }}>
      <button
        type="button"
        onClick={() => setMaterialsExpanded(v => !v)}
        className="w-full flex items-center justify-between px-3 py-2.5"
      >
        <div className="flex items-center gap-2 min-w-0">
          {materialsExpanded ? <ChevronDown className="w-4 h-4 shrink-0" style={{ color: C.textSecondary }} /> : <ChevronRight className="w-4 h-4 shrink-0" style={{ color: C.textSecondary }} />}
          <span className="text-xs uppercase tracking-wide font-semibold" style={{ color: C.textPrimary }}>{tx('Material')}</span>
          <span className="text-xs" style={{ color: C.textSecondary }}>({rows.length})</span>
          <span className="text-xs font-semibold truncate" style={{ color: C.emerald }}>${originalTotal.toFixed(2)}</span>
        </div>
        <span className="text-[10px] shrink-0" style={{ color: C.textSecondary }}>{materialsExpanded ? tx('Collapse') : tx('Expand')}</span>
      </button>
      {materialsExpanded && (
        <div className="px-3 pb-3 space-y-2.5 border-t" style={{ borderColor: C.border }}>
          {rows.length === 0 ? (
            <p className="text-xs py-4 text-center" style={{ color: C.textSecondary }}>{tx('No material lines on this quote — add one below.')}</p>
          ) : visibleRows.length === 0 ? (
            <p className="text-xs text-center py-6" style={{ color: C.textSecondary }}>{tx('No lines match "{q}".', { q: filter })}</p>
          ) : visibleRows.map((r) => (
            <AfsLineRow key={r._key} row={r} index={rows.indexOf(r)} onUpdate={setRow} onDelete={deleteRow} isMobile={isMobile || inline} materials={materials} onCreateMaterial={savePersonalMaterial} initiallyEditing={r._key === newKey} />
          ))}
          <button
            type="button"
            onClick={addAddonRow}
            className="w-full flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold rounded-md border-2 border-dashed transition-colors"
            style={{ borderColor: C.emerald, color: C.emerald, background: '#ecfdf5' }}
          >
            <Plus className="w-3.5 h-3.5" /> {tx('Add Add-on Item')}
          </button>
        </div>
      )}
    </div>
  );

  // ---- Mobile: full-viewport modal with stacked edit cards (also used inline) ----
  if (isMobile || inline) {
    return (
      <div className={inline ? "flex flex-col h-full" : `fixed inset-0 ${catalogOpen ? 'z-[40]' : 'z-[60]'} flex flex-col`} style={{ background: C.white }}>
        {servicesCatalogDialog}
        {/* sticky delta banner */}
        <div className="sticky top-0 z-10 px-4 pt-3 pb-3 border-b" style={{ background: C.slate, borderColor: C.slate }}>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-[0.05em] font-semibold" style={{ color: '#94a3b8' }}>{tx('AFS Add-on')}</div>
              <div className="text-base font-semibold" style={{ color: C.white, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>
                {parentQuote?.customer_name || '—'}{parentQuote?.quote_number ? <span className="font-mono"> · {parentQuote.quote_number}</span> : null}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md text-xs font-semibold transition-colors"
                style={{ color: '#e2e8f0', background: 'rgba(148,163,184,0.15)', border: '1px solid rgba(148,163,184,0.35)' }}
                title={tx('How to use the AFS configurator')}
              >
                <HelpCircle className="w-3.5 h-3.5" /> {tx('Help')}
              </button>
              <button
                type="button"
                onClick={() => setClearAllOpen(true)}
                disabled={isLocked || clearing || saving || loading}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ color: '#fecaca', background: 'rgba(220,38,38,0.12)', border: '1px solid rgba(220,38,38,0.3)' }}
                title={tx('Remove all AFS adjustments and start over')}
              >
                <RotateCcw className="w-3.5 h-3.5" /> {tx('Clear All')}
              </button>
              <button onClick={onClose} className="w-9 h-9 flex items-center justify-center rounded-md" style={{ color: '#cbd5e1' }}>
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs">
            <span className="px-2 py-0.5 rounded-full" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
              {tx('Δ Subtotal')} ${(totals.subtotal || 0).toFixed(2)}
            </span>
            <button
              type="button"
              onClick={() => setPricingVisible(v => !v)}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors"
              style={{
                background: pricingVisible ? '#ecfdf5' : '#f1f5f9',
                color: pricingVisible ? C.emerald : C.textSecondary,
                border: `1px solid ${pricingVisible ? C.emerald : C.border}`,
              }}
              title={tx('Show or hide service pricing on the AFS contract (material pricing always shows)')}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: pricingVisible ? C.emerald : '#94a3b8' }} />
              {pricingVisible ? tx('Service pricing shown') : tx('Service pricing hidden')}
            </button>
            {contingencyControl(true)}
            {isDirty && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full" style={{ background: C.amberBadgeBg }}>
                <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: C.amber }} />
                <span className="text-[10px] font-semibold" style={{ color: C.amberBadgeText }}>{tx('Unsaved')}</span>
              </span>
            )}
            {draftStatus === 'saving' && (
              <span className="inline-flex items-center gap-1 text-[10px]" style={{ color: C.textSecondary }}>
                <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: C.textSecondary }} /> {tx('Saving draft…')}
              </span>
            )}
            {draftStatus === 'saved' && (
              <span className="inline-flex items-center gap-1 text-[10px]" style={{ color: C.emerald }}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: C.emerald }} /> {tx('Draft saved')}
              </span>
            )}
            <span className="ml-auto font-semibold" style={{ color: C.emerald }}>
              {tx('Total')} ${(totals.subtotal || 0).toFixed(2)}
            </span>
          </div>
        </div>

        {/* scrollable cards */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3" style={{ background: C.subtle }}>
          {loading ? (
            <div className="flex items-center justify-center py-10"><Loader2 className="w-6 h-6 animate-spin" style={{ color: C.textSecondary }} /></div>
          ) : (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: C.textSecondary }} />
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder={tx('Filter services & materials')}
                  className="w-full h-8 pl-8 pr-8 text-xs rounded-md border bg-white"
                  style={{ borderColor: C.inputBorder, color: C.textPrimary }}
                />
                {filter && (
                  <button
                    onClick={() => setFilter('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2"
                    style={{ color: C.textSecondary }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {materialsSection}
              {servicesSection}
            </>
          )}
          {!loading && removedRows.length > 0 && (
            <div className="mt-2"><AfsRemovedItemsBlock rows={removedRows} isLocked={isLocked} onRestore={restoreRemoved} /></div>
          )}
          {!loading && removedServiceRows.length > 0 && (
            <div className="mt-2"><AfsRemovedItemsBlock kind="service" rows={removedServiceRows} isLocked={isLocked} onRestore={restoreRemovedService} /></div>
          )}
          {!loading && <div className="mt-2"><AfsContractNotesPreview preview={preview} previewCount={previewCount} /></div>}
        </div>

        {/* sticky action bar */}
        <div className="sticky bottom-0 px-4 py-3 border-t" style={{ background: C.white, borderColor: C.border }}>
          {isSold && (
            <div className="mb-2 space-y-2">
              <div className="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px]" style={{ borderColor: '#fecaca', background: '#fef2f2', color: '#b91c1c' }}>
                <Lock className="w-3 h-3 shrink-0" />
                {tx('AFS contract is sold and locked — admins can still edit.')}
              </div>
              {onCreateNewAfs && (
                <Button onClick={onCreateNewAfs} className="w-full h-9 text-xs font-semibold gap-1.5" style={{ background: C.emerald, color: C.white, borderRadius: 6 }}>
                  <Plus className="w-3.5 h-3.5" /> {tx('Create New AFS Add-on')}
                </Button>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <Button
              onClick={handleCreate}
              disabled={isLocked || saving || loading}
              className="flex-1 h-11 text-sm font-semibold gap-2"
              style={{ background: C.emerald, color: C.white, borderRadius: 6 }}
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitBranch className="w-4 h-4" />}
              {actionLabel}
            </Button>
            {onRequestMaterialAddon && (
              <Button
                variant="outline"
                onClick={onRequestMaterialAddon}
                className="h-11 px-3 text-sm font-semibold gap-1.5 border-amber-300 text-amber-700 hover:bg-amber-50"
              >
                <MinusCircle className="w-4 h-4" /> {tx('Add-on / Credit')}
              </Button>
            )}
          </div>
        </div>
        <AfsClearConfirmCard open={!!pendingClear} onCancel={() => setPendingClear(null)} onConfirm={confirmClear} />
        <AfsClearAllCard
          open={clearAllOpen}
          onCancel={() => setClearAllOpen(false)}
          onConfirm={handleClearAllConfirm}
          hasSavedAddon={!!existingAfsAddOn}
          clearing={clearing}
        />
        <AfsConsultantGuide open={helpOpen} onClose={() => setHelpOpen(false)} />
      </div>
    );
  }

  // ---- Desktop: 640px enterprise drawer ----
  // Only close when the press that produced the click started on the backdrop
  // itself. A text-selection drag that begins inside the panel and releases on
  // the backdrop still fires a click on the backdrop — without this guard it
  // would dismiss the configurator mid-edit.
  return (
    <div
      className={`fixed inset-0 ${catalogOpen ? 'z-[40]' : 'z-[60]'} flex justify-end`}
      style={{ background: 'rgba(15,23,42,0.45)' }}
      onMouseDown={() => { pressInsideRef.current = false; }}
      onClick={() => { if (!pressInsideRef.current) onClose(); }}
    >
      {servicesCatalogDialog}
      <div
        className="h-full flex flex-col shadow-2xl w-[94vw] md:w-[50vw] md:min-w-[880px] max-w-[94vw]"
        style={{ background: C.white, borderLeft: `1px solid ${C.border}` }}
        onMouseDown={() => { pressInsideRef.current = true; }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header: original vs add-on comparison */}
        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: C.border, background: C.slate }}>
          <div>
            <div className="text-[11px] uppercase tracking-[0.05em] font-semibold" style={{ color: '#94a3b8' }}>{tx('AFS Add-on Configurator')}</div>
            <div className="text-base font-semibold" style={{ color: C.white, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>
              {parentQuote?.customer_name || '—'} · <span className="font-mono">{parentQuote?.quote_number || ''}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold transition-colors"
              style={{ color: '#e2e8f0', background: 'rgba(148,163,184,0.15)', border: '1px solid rgba(148,163,184,0.35)' }}
              title={tx('How to use the AFS configurator')}
              >
              <HelpCircle className="w-3.5 h-3.5" /> {tx('Help')}
              </button>
            <button
              type="button"
              onClick={() => setClearAllOpen(true)}
              disabled={isLocked || clearing || saving || loading}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ color: '#fecaca', background: 'rgba(220,38,38,0.12)', border: '1px solid rgba(220,38,38,0.3)' }}
              title={tx('Remove all AFS adjustments and start over')}
            >
              <RotateCcw className="w-3.5 h-3.5" /> {tx('Clear All')}
            </button>
            <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-md" style={{ color: '#cbd5e1' }}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sticky comparison banner */}
        <div className="flex items-center gap-3 px-5 py-3 border-b" style={{ borderColor: C.border, background: C.subtle }}>
          <div className="flex-1">
            <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>{tx('Original Total')}</div>
            <div className="text-lg font-semibold" style={{ color: C.textPrimary, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>${((originalTotal || 0) + (originalServiceTotal || 0)).toFixed(2)}</div>
          </div>
          <ArrowRight className="w-4 h-4" style={{ color: C.textSecondary }} />
          <div className="flex-1">
            <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>{tx('Cost Difference')}</div>
            <div className="inline-flex items-center gap-1.5">
              <div className="text-lg font-semibold" style={{ color: C.emerald, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>
                {totals.subtotal >= 0 ? '+' : '-'}${Math.abs(totals.subtotal).toFixed(2)}
              </div>
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
                {tx('pre-tax')}
              </span>
            </div>
          </div>
        </div>

        {/* Editable data table */}
        <div className="flex-1 overflow-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 animate-spin" style={{ color: C.textSecondary }} /></div>
          ) : (
            <>
              <div className="px-5 pt-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: C.textSecondary }} />
                  <input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder={tx('Filter services & materials')}
                    className="w-full h-8 pl-8 pr-8 text-xs rounded-md border bg-white"
                    style={{ borderColor: C.inputBorder, color: C.textPrimary }}
                  />
                  {filter && (
                    <button
                      onClick={() => setFilter('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      style={{ color: C.textSecondary }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="px-5 py-3 space-y-2.5">
                {materialsSection}
                {servicesSection}
                {!loading && removedRows.length > 0 && (
                  <div className="mt-2"><AfsRemovedItemsBlock rows={removedRows} isLocked={isLocked} onRestore={restoreRemoved} /></div>
                )}
                {!loading && removedServiceRows.length > 0 && (
                  <div className="mt-2"><AfsRemovedItemsBlock kind="service" rows={removedServiceRows} isLocked={isLocked} onRestore={restoreRemovedService} /></div>
                )}
              </div>
            </>
          )}
          {!loading && (
            <div className="mx-5 mb-3"><AfsContractNotesPreview preview={preview} previewCount={previewCount} /></div>
          )}
        </div>

        {/* Sticky summary footer */}
        <div className="px-5 py-3 border-t flex items-center gap-4" style={{ borderColor: C.border, background: C.subtle }}>
          <div className="flex-1 flex items-center gap-5 text-xs">
            <div>
              <div className="flex items-center gap-1.5">
                <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>{tx('Final Add-on Total')}</div>
                <span className="text-[9px] font-medium px-1 py-0.5 rounded" style={{ background: '#e2e8f0', color: C.textSecondary }}>{tx('pre-tax')}</span>
              </div>
              <div className="text-base font-semibold" style={{ color: C.emerald, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif' }}>
                {totals.subtotal >= 0 ? '+' : '-'}${Math.abs(totals.subtotal).toFixed(2)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPricingVisible(v => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold transition-colors"
              style={{
                background: pricingVisible ? '#ecfdf5' : '#f1f5f9',
                color: pricingVisible ? C.emerald : C.textSecondary,
                border: `1px solid ${pricingVisible ? C.emerald : C.border}`,
              }}
              title={tx('Show or hide service pricing on the AFS contract (material pricing always shows)')}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: pricingVisible ? C.emerald : '#94a3b8' }} />
              {pricingVisible ? tx('Service pricing shown') : tx('Service pricing hidden')}
            </button>
            {contingencyControl(false)}
            {isDirty && (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-full" style={{ background: C.amberBadgeBg }}>
                <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: C.amber }} />
                <span className="text-[10px] font-semibold" style={{ color: C.amberBadgeText }}>{tx('Unsaved changes')}</span>
              </div>
            )}
            {draftStatus === 'saving' && (
              <span className="inline-flex items-center gap-1 text-[10px]" style={{ color: C.textSecondary }}>
                <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: C.textSecondary }} /> {tx('Saving draft…')}
              </span>
            )}
            {draftStatus === 'saved' && (
              <span className="inline-flex items-center gap-1 text-[10px]" style={{ color: C.emerald }}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: C.emerald }} /> {tx('Draft saved')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isSold && (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px]" style={{ borderColor: '#fecaca', background: '#fef2f2', color: '#b91c1c' }}>
                  <Lock className="w-3 h-3 shrink-0" />
                  {tx('AFS contract is sold and locked — admins can still edit.')}
                </div>
                {onCreateNewAfs && (
                  <Button onClick={onCreateNewAfs} className="h-10 px-4 text-sm font-semibold gap-1.5" style={{ background: C.emerald, color: C.white, borderRadius: 6 }}>
                    <Plus className="w-3.5 h-3.5" /> {tx('Create New AFS Add-on')}
                  </Button>
                )}
              </div>
            )}
            <Button
              onClick={handleCreate}
              disabled={isLocked || saving || loading}
              className="h-10 px-5 text-sm font-semibold gap-2"
              style={{ background: C.emerald, color: C.white, borderRadius: 6 }}
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitBranch className="w-4 h-4" />}
              {actionLabel}
            </Button>
            {onRequestMaterialAddon && (
              <Button
                variant="outline"
                onClick={onRequestMaterialAddon}
                className="h-10 px-4 text-sm font-semibold gap-1.5 border-amber-300 text-amber-700 hover:bg-amber-50"
              >
                <MinusCircle className="w-4 h-4" /> {tx('Create Add-on / Credit')}
              </Button>
            )}
          </div>
        </div>
        <AfsClearConfirmCard open={!!pendingClear} onCancel={() => setPendingClear(null)} onConfirm={confirmClear} />
        <AfsClearAllCard
          open={clearAllOpen}
          onCancel={() => setClearAllOpen(false)}
          onConfirm={handleClearAllConfirm}
          hasSavedAddon={!!existingAfsAddOn}
          clearing={clearing}
        />
        <AfsConsultantGuide open={helpOpen} onClose={() => setHelpOpen(false)} />
      </div>
    </div>
  );
}