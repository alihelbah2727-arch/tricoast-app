import React, { useState, useMemo, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Search, Download, Package, DollarSign, ShoppingBag, ChevronLeft, ChevronRight, Pencil, Trash2, CreditCard, Calendar, Loader2 } from "lucide-react";
import { format, startOfMonth, endOfMonth, addMonths, subMonths, getDaysInMonth } from "date-fns";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";

import MetricCard from '@/components/giftcards/MetricCard';
import InventoryTable from '@/components/inventory/InventoryTable';
import InventoryEntry from '@/components/inventory/InventoryEntry';
import MultiItemEntry from '@/components/inventory/MultiItemEntry';
import PartialQuantityDialog from '@/components/inventory/PartialQuantityDialog';
import FlagsNotificationCenter from '@/components/inventory/FlagsNotificationCenter';
import FlagModal from '@/components/inventory/FlagModal';
import GiftCardSidebar from '@/components/inventory/GiftCardSidebar';
import CanceledNonRefundedDialog from '@/components/inventory/CanceledNonRefundedDialog';
import PrepCenterExportButton from '@/components/inventory/PrepCenterExportButton';
import QuickOrderLog from '@/components/inventory/QuickOrderLog';
import CogsExportModal from '@/components/inventory/CogsExportModal';
import { collectAllPages } from '@/lib/kpiPaging';
import { useInventoryMutations } from '@/hooks/useInventoryMutations';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Status' },
  { value: 'order_placed', label: 'Order Placed' },
  { value: 'partially_shipped', label: 'Partially Shipped' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'action_required', label: 'Action Required' },
];

export default function InventoryPage() {
  const { createMutation, updateMutation, createFlagMutation, deleteMutation, queryClient } = useInventoryMutations();
  
  const [currentMonths, setCurrentMonths] = useState([new Date()]);
  const [multiMonthMode, setMultiMonthMode] = useState(false);
  const [monthRange, setMonthRange] = useState({ start: new Date(), end: new Date() });
  const [searchQuery, setSearchQuery] = useState('');
  const [addressFilters, setAddressFilters] = useState(['all']);
  const [statusFilters, setStatusFilters] = useState(['all']);
  const [showDrafts, setShowDrafts] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [partialDialog, setPartialDialog] = useState({ open: false, item: null, type: null });
  const [selectedItems, setSelectedItems] = useState([]);
  const [showGiftCardSidebar, setShowGiftCardSidebar] = useState(false);
  const [refundWarning, setRefundWarning] = useState(null);
  const [partialCanceledWarning, setPartialCanceledWarning] = useState(null);
  const [canceledNonRefundedDialog, setCanceledNonRefundedDialog] = useState(null);
  const [isProcessingCanceledNonRefunded, setIsProcessingCanceledNonRefunded] = useState(false);
  const [showFlagModal, setShowFlagModal] = useState(false);
  const [selectedItemForFlag, setSelectedItemForFlag] = useState(null);
  const [highlightedItemId, setHighlightedItemId] = useState(null);
  const [flags, setFlags] = useState([]);
  const [isLoadingFlags, setIsLoadingFlags] = useState(false);
  const [columnFilters, setColumnFilters] = useState({});
  const [columnSort, setColumnSort] = useState(null);
  const [showMultiItemEntry, setShowMultiItemEntry] = useState(false);
  const [showCogsCalc, setShowCogsCalc] = useState(false);
  const [highlightedOrderNumber, setHighlightedOrderNumber] = useState(null);
  const [showBulkCogsCalc, setShowBulkCogsCalc] = useState(false);
  const [showCogsExport, setShowCogsExport] = useState(false);
  const [cogsApplyProgress, setCogsApplyProgress] = useState(null); // null | { current, total }
  const ilFileInputRef = useRef(null);

  const handleILExport = (e) => {
    const file = e.target.files[0];
    if (!ilFileInputRef.current) return;
    ilFileInputRef.current.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target.result;
      const lines = text.split(/\r?\n/);
      if (lines.length < 2) { toast.error('CSV appears to be empty.'); return; }

      // Parse header
      const headers = lines[0].split(';').map(h => h.trim().replace(/^"|"$/g, ''));
      const idx = (name) => headers.findIndex(h => h.toLowerCase() === name.toLowerCase());

      const iSKU = idx('SKU');
      const iCost = idx('Cost');
      const iHide = idx('Hide');
      const iMarketplace = idx('Marketplace');
      const iPeriodStart = idx('CostPeriodStartDate');
      const iLabels = idx('Labels');

      if (iSKU === -1 || iCost === -1) {
        toast.error('Could not find required columns (SKU, Cost) in the CSV.');
        return;
      }

      const fbaRows = [];
      const fbmRows = [];
      let filteredOut = 0;

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        // Split semicolon-delimited, respecting quoted fields
        const cols = [];
        let cur = '', inQuote = false;
        for (let c = 0; c < line.length; c++) {
          const ch = line[c];
          if (ch === '"') { inQuote = !inQuote; }
          else if (ch === ';' && !inQuote) { cols.push(cur.trim()); cur = ''; }
          else { cur += ch; }
        }
        cols.push(cur.trim());

        const get = (colIdx) => (cols[colIdx] ?? '').replace(/^"|"$/g, '').trim();

        const sku = get(iSKU);
        const cost = get(iCost);
        const hide = iHide !== -1 ? get(iHide).toUpperCase() : '';
        const marketplace = iMarketplace !== -1 ? get(iMarketplace) : '';
        const periodStart = iPeriodStart !== -1 ? get(iPeriodStart) : '';
        const labels = iLabels !== -1 ? get(iLabels) : '';

        // Filter rules
        if (!cost || cost === '') { filteredOut++; continue; }
        if (hide === 'YES') { filteredOut++; continue; }
        if (!sku || sku.length < 4 || sku.includes(' ')) { filteredOut++; continue; }
        if (iMarketplace !== -1 && !marketplace) { filteredOut++; continue; }

        // Cost/Unit = cost + 1.40
        const costNum = parseFloat(cost.replace(/[^0-9.-]/g, ''));
        if (isNaN(costNum)) { filteredOut++; continue; }
        const costUnit = (costNum + 1.40).toFixed(2);

        // Purchased Date: reformat DD/MM/YYYY → MM/DD/YYYY, blank if 01/01/1970
        let purchasedDate = '';
        if (periodStart && periodStart !== '01/01/1970') {
          const parts = periodStart.split('/');
          if (parts.length === 3) {
            purchasedDate = `${parts[1]}/${parts[0]}/${parts[2]}`;
          }
        }

        const row = [sku, purchasedDate, costUnit];

        // Split by Labels column
        if (labels.includes('#FBA')) {
          fbaRows.push(row);
        } else if (labels.includes('#FBM')) {
          fbmRows.push(row);
        } else {
          // No matching label — put in both or skip; treat as filtered
          filteredOut++;
        }
      }

      if (fbaRows.length === 0 && fbmRows.length === 0) {
        toast.error('No valid rows found after filtering.');
        return;
      }

      const CHUNK_SIZE = 1900;
      const escapeCSV = (val) => {
        const str = String(val ?? '');
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };

      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const csvHeaders = ['MSKU', 'Purchased Date', 'Cost/Unit'];

      const downloadCSV = (rows, filename) => {
        const csvContent = [csvHeaders, ...rows].map(row => row.map(escapeCSV).join(',')).join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        window.URL.revokeObjectURL(url);
      };

      const downloadChunked = (rows, prefix) => {
        if (rows.length === 0) return 0;
        if (rows.length <= CHUNK_SIZE) {
          downloadCSV(rows, `${prefix}_${today}.csv`);
          return 1;
        }
        let chunkNum = 1;
        for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
          downloadCSV(rows.slice(i, i + CHUNK_SIZE), `${prefix}_${chunkNum}_${today}.csv`);
          chunkNum++;
        }
        return chunkNum - 1;
      };

      const fbaFiles = downloadChunked(fbaRows, 'IL_COGS_FBA');
      const fbmFiles = downloadChunked(fbmRows, 'IL_COGS_FBM');

      const fbaSummary = fbaRows.length > 0 ? `FBA: ${fbaRows.length} rows (${fbaFiles} file${fbaFiles > 1 ? 's' : ''})` : 'FBA: 0 rows';
      const fbmSummary = fbmRows.length > 0 ? `FBM: ${fbmRows.length} rows (${fbmFiles} file${fbmFiles > 1 ? 's' : ''})` : 'FBM: 0 rows';
      toast.success(`${fbaSummary} | ${fbmSummary} | Filtered out: ${filteredOut}`);
    };
    reader.readAsText(file);
  };
  const [currentPage, setCurrentPage] = useState(0);
  const PAGE_SIZE = 50;
  
  // Setup multi-item entry handler
  useEffect(() => {
    window.openMultiItemEntry = () => {
      setShowEntryModal(false);
      setShowMultiItemEntry(true);
    };
    return () => {
      delete window.openMultiItemEntry;
    };
  }, []);

  // Check URL for search parameter (from alerts)
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const searchParam = urlParams.get('search');
    if (searchParam) {
      setSearchQuery(searchParam);
      setHighlightedOrderNumber(searchParam);
      setTimeout(() => setHighlightedOrderNumber(null), 5000);
    }
  }, []);





  // Build months array for filtering — also used as fetch key
  const monthsParam = useMemo(() => {
    return currentMonths.map(m => ({
      start: format(startOfMonth(m), 'yyyy-MM-dd'),
      end: format(endOfMonth(m), 'yyyy-MM-dd'),
    }));
  }, [currentMonths]);

  // Derived fetch range: min start → max end across all selected months
  const fetchRange = useMemo(() => {
    if (monthsParam.length === 0) return null;
    const starts = monthsParam.map(m => m.start).sort();
    const ends = monthsParam.map(m => m.end).sort();
    return { start: starts[0], end: ends[ends.length - 1] };
  }, [monthsParam]);

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(0);
  }, [searchQuery, addressFilters, statusFilters, showDrafts, monthsParam, columnFilters]);

  // Fetch flags — every open flag is listed in the notification center, so the
  // read is walked page by page with the cursor.
  const { data: flagsData = [] } = useQuery({
    queryKey: ['flags'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Flag.list({
      sort: '-created_date',
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  // Fetch draft count for Quick Order Log badge (shared cache with QuickOrderLog)
  const { data: draftEntries = [] } = useQuery({
    queryKey: ['inventory', 'quick-order-log'],
    queryFn: () => base44.entities.Inventory.filter({ is_draft: true }, '-created_date', 500),
  });
  const draftCount = draftEntries.length;

  const excludedStatuses = ['canceled_refunded', 'canceled_non_refunded', 'partially_canceled_non_refunded'];

  // Fetch gift cards for payment method search (card number → unique_id lookup)
  const { data: allGiftCards = [] } = useQuery({
    queryKey: ['giftcards-for-search'],
    queryFn: () => base44.entities.GiftCard.list('-created_date', 10000),
  });

  // Build lookup: card_number (lowercase) → set of unique_ids
  const gcCardNumberToUniqueIds = useMemo(() => {
    const map = new Map();
    for (const gc of allGiftCards) {
      if (gc.card_number && gc.unique_id) {
        const key = gc.card_number.toLowerCase();
        if (!map.has(key)) map.set(key, new Set());
        map.get(key).add(gc.unique_id.toLowerCase());
      }
    }
    return map;
  }, [allGiftCards]);

  // Fetch inventory scoped to the selected month range — avoids 10,000-record cap
  const { data: allItems = [], isLoading } = useQuery({
    queryKey: ['inventory', showDrafts, fetchRange],
    queryFn: async () => {
      if (!fetchRange) return [];
      const query = showDrafts
        ? { is_draft: true, export_date: { $gte: fetchRange.start, $lte: fetchRange.end } }
        : { is_draft: false, export_date: { $gte: fetchRange.start, $lte: fetchRange.end } };
      const items = await base44.entities.Inventory.filter(query, '-export_date', 10000);
      return items
        .filter(item => excludedStatuses.every(s => item.status !== s))
        .map(item => ({ ...item, total_cost: (item.cost_price || 0) * (item.quantity || 0) }));
    },
    keepPreviousData: true,
  });

  // Client-side filtering (instant, no network call)
    const filteredItems = useMemo(() => {
      let result = allItems;

      // Status filter
      if (!statusFilters.includes('all') && statusFilters.length > 0) {
        result = result.filter(item => statusFilters.includes(item.status));
      }

      // Column filters — applied to the FULL dataset before pagination
      const hasColumnFilters = Object.entries(columnFilters).some(([, v]) => v && v.length > 0);
      if (hasColumnFilters) {
        Object.entries(columnFilters).forEach(([col, values]) => {
          if (values && values.length > 0) {
            result = result.filter(item => {
              const rawVal = item[col];
              const val = rawVal === null || rawVal === undefined ? '' : String(rawVal);
              return values.includes(val);
            });
          }
        });
      }

      // Month filter — data is already server-scoped to the fetch range.
      // Apply in-memory refinement only when multiple months are selected (to exclude months
      // between start and end that weren't individually picked in multi-month mode).
      if (multiMonthMode && monthsParam && monthsParam.length > 0) {
        result = result.filter(item => {
          if (!item.export_date) return false;
          const itemDate = new Date(item.export_date + 'T00:00:00');
          return monthsParam.some(m => {
            const start = new Date(m.start + 'T00:00:00');
            const end = new Date(m.end + 'T00:00:00');
            return itemDate >= start && itemDate <= end;
          });
        });
      }

      // Search filter
      if (searchQuery && searchQuery.trim() !== '') {
        const query = searchQuery.toLowerCase();
        // Resolve gift card numbers → unique_ids that match the query
        const matchingUniqueIds = new Set();
        for (const [cardNum, uniqueIds] of gcCardNumberToUniqueIds.entries()) {
          if (cardNum.includes(query)) uniqueIds.forEach(id => matchingUniqueIds.add(id));
        }
        result = result.filter(item => {
          const gcUniqueIdMatch = item.giftcard_id?.toLowerCase().includes(query) ||
            item.all_gift_cards?.some(gc => gc.giftcard_id?.toLowerCase().includes(query));
          const gcCardNumberMatch = matchingUniqueIds.size > 0 && (
            (item.giftcard_id && matchingUniqueIds.has(item.giftcard_id.toLowerCase())) ||
            item.all_gift_cards?.some(gc => gc.giftcard_id && matchingUniqueIds.has(gc.giftcard_id.toLowerCase()))
          );
          const ccMatch = item.all_credit_cards?.some(cc => cc.card?.toLowerCase().includes(query)) ||
            item.credit_card_used?.toLowerCase().includes(query);
          return (
            item.product_name?.toLowerCase().includes(query) ||
            item.supplier?.toLowerCase().includes(query) ||
            item.asin?.toLowerCase().includes(query) ||
            item.sku?.toLowerCase().includes(query) ||
            item.order_number?.toLowerCase().includes(query) ||
            item.tracking_number?.toLowerCase().includes(query) ||
            item.sourcing_submission_id?.toLowerCase().includes(query) ||
            gcUniqueIdMatch || gcCardNumberMatch || ccMatch
          );
        });
      }

    // Address filter
    if (!addressFilters.includes('all') && addressFilters.length > 0) {
      result = result.filter(item => addressFilters.includes(item.address));
    }

    // Sort: date desc, multi-item orders first, then by order number
    const orderCountMap = {};
    result.forEach(item => {
      if (!item.order_number || !item.export_date) return;
      const key = `${item.export_date}__${item.order_number.trim()}`;
      orderCountMap[key] = (orderCountMap[key] || 0) + 1;
    });

    const RECENT_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
    const now = Date.now();

    result = [...result].sort((a, b) => {
      // Brand-new entries (created within 5 minutes) always sort to the top
      const createdA = a.created_date ? new Date(a.created_date).getTime() : 0;
      const createdB = b.created_date ? new Date(b.created_date).getTime() : 0;
      const isNewA = now - createdA < RECENT_THRESHOLD_MS;
      const isNewB = now - createdB < RECENT_THRESHOLD_MS;
      if (isNewA && !isNewB) return -1;
      if (!isNewA && isNewB) return 1;
      if (isNewA && isNewB) return createdB - createdA; // Both new: newest first

      const dateA = a.export_date ? new Date(a.export_date + 'T00:00:00') : new Date(0);
      const dateB = b.export_date ? new Date(b.export_date + 'T00:00:00') : new Date(0);
      if (dateB - dateA !== 0) return dateB - dateA;

      const orderA = a.order_number?.trim() || '';
      const orderB = b.order_number?.trim() || '';
      const keyA = `${a.export_date}__${orderA}`;
      const keyB = `${b.export_date}__${orderB}`;
      const isMultiA = (orderCountMap[keyA] || 1) > 1;
      const isMultiB = (orderCountMap[keyB] || 1) > 1;

      if (isMultiA && !isMultiB) return -1;
      if (!isMultiA && isMultiB) return 1;
      if (orderA !== orderB) {
        if (!orderA) return 1;
        if (!orderB) return -1;
        return orderA.localeCompare(orderB);
      }
      return createdB - createdA;
    });

    return result;
  }, [allItems, searchQuery, statusFilters, addressFilters, monthsParam, multiMonthMode, columnFilters]);

  const uniqueAddresses = useMemo(() =>
    [...new Set(allItems.map(i => i.address).filter(Boolean))].sort(),
    [allItems]
  );

  const totalItems = filteredItems.length;
  const totalPages = Math.ceil(totalItems / PAGE_SIZE);

  const metrics = useMemo(() => {
    const totalUnits = filteredItems.reduce((sum, item) => sum + (item.quantity || 0), 0);
    const totalSpend = filteredItems.reduce((sum, item) => sum + (item.total_cost || 0), 0);
    const uniqueASINs = new Set(filteredItems.map(item => item.asin).filter(Boolean)).size;
    const averageCostPerUnit = totalUnits > 0 ? totalSpend / totalUnits : 0;
    return { totalUnits, totalSpend, uniqueASINs, averageCostPerUnit };
  }, [filteredItems]);

  const paginatedItems = useMemo(() =>
    filteredItems.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE),
    [filteredItems, currentPage]
  );
  
  const handleSave = async (itemData, bulkEditIds = null) => {
    // Handle bulk creation
    if (Array.isArray(itemData)) {
      for (const item of itemData) {
        await createMutation.mutateAsync(item);
      }
      return;
    }
    
    // Handle bulk edit
    if (bulkEditIds && bulkEditIds.length > 0) {
      for (const id of bulkEditIds) {
        const existingItem = allItems.find(item => item.id === id);
        if (existingItem) {
          // Merge the bulk edit changes with existing item data
          const updatedData = { ...existingItem, ...itemData };
          delete updatedData.isBulkEdit;
          delete updatedData.selectedIds;
          await updateMutation.mutateAsync({ id, data: updatedData, oldStatus: existingItem.status });
        }
      }
      setSelectedItems([]);
      return;
    }
    
    // Handle single item
    if (itemData.id) {
      await updateMutation.mutateAsync({ id: itemData.id, data: itemData });
    } else {
      await createMutation.mutateAsync(itemData);
    }
  };
  
  const handleExport = () => {
    const escapeCSV = (val) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      'Status', 'Export Date', 'Supplier', 'Product Name', 'Amazon URL', 
      'ASIN', 'SKU', 'Cost Price', 'Quantity', 'Total Cost', 'Order #', 
      'Tracking #', 'Payment', 'Email', 'Address', 'Cashback Used?', 
      'Cashback Service', 'Cashback Status'
    ];
    
    const rows = filteredItems.map(item => [
      item.status || '',
      item.export_date || '',
      item.supplier || '',
      item.product_name || '',
      item.amazon_url || '',
      item.asin || '',
      item.sku || '',
      item.cost_price || '',
      item.quantity || '',
      item.total_cost || '',
      item.order_number || '',
      item.tracking_number || '',
      item.payment || '',
      item.email || '',
      item.address || '',
      item.cashback_used ? 'Yes' : 'No',
      item.cashback_service || '',
      item.cashback_status || ''
    ]);
    
    const csv = [headers, ...rows].map(row => row.map(escapeCSV).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const getCogsWeekPeriod = () => {
    const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
    const day = today.getDate();
    const month = today.getMonth();
    const year = today.getFullYear();
    if (day >= 24) {
      return { start: new Date(year, month, 16), end: new Date(year, month, 23) };
    } else if (day >= 16) {
      return { start: new Date(year, month, 8), end: new Date(year, month, 15) };
    } else if (day >= 8) {
      return { start: new Date(year, month, 1), end: new Date(year, month, 7) };
    } else {
      const prev = subMonths(today, 1);
      const prevYear = prev.getFullYear();
      const prevMonthIdx = prev.getMonth();
      const lastDay = getDaysInMonth(prev);
      return { start: new Date(prevYear, prevMonthIdx, 24), end: new Date(prevYear, prevMonthIdx, lastDay) };
    }
  };

  const handleApplyCogsStatus = async () => {
    const period = getCogsWeekPeriod();
    const weekPeriod = `${format(period.start, 'yyyy-MM-dd')}_to_${format(period.end, 'yyyy-MM-dd')}`;

    // Fetch this week's actionable COGSExportStatus records
    const actionable = await base44.entities.COGSExportStatus.filter({
      week_period: weekPeriod,
      status: { $in: ['updated', 'flagged'] },
    });

    if (actionable.length === 0) {
      toast.info('No Updated or Flagged COGS entries found for the current week period.');
      return;
    }

    // Build flat list of inventory writes
    const writes = [];
    for (const record of actionable) {
      const skuStatus = record.status === 'Updated' ? 'updated' : 'needs_attention';
      const matching = allItems.filter(i =>
        (i.sku || '').trim() === (record.sku || '').trim() &&
        i.export_date &&
        new Date(i.export_date + 'T00:00:00') >= period.start &&
        new Date(i.export_date + 'T00:00:00') <= period.end
      );
      for (const item of matching) {
        writes.push({ item, sku_status: skuStatus });
      }
    }

    const BATCH_SIZE = 5;
    const total = actionable.length;
    let skusDone = 0;
    let greenCount = 0;
    let yellowCount = 0;

    setCogsApplyProgress({ current: 0, total });

    for (let i = 0; i < actionable.length; i += BATCH_SIZE) {
      const batch = actionable.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (record) => {
          const skuStatus = record.status === 'updated' ? 'updated' : 'needs_attention';
          const matching = allItems.filter(inv =>
            (inv.sku || '').trim() === (record.sku || '').trim() &&
            inv.export_date &&
            new Date(inv.export_date + 'T00:00:00') >= period.start &&
            new Date(inv.export_date + 'T00:00:00') <= period.end
          );
          for (const item of matching) {
            try {
              await base44.entities.Inventory.update(item.id, { sku_status: skuStatus });
              if (skuStatus === 'updated') greenCount++;
              else yellowCount++;
            } catch (err) {
              console.error(`[ApplyCogsStatus] Failed to update item ${item.id}:`, err);
            }
          }
          skusDone++;
          setCogsApplyProgress({ current: skusDone, total });
        })
      );
      if (i + BATCH_SIZE < actionable.length) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    await queryClient.refetchQueries({ queryKey: ['inventory'] });
    setCogsApplyProgress(null);
    toast.success(`Done — ${greenCount} entries marked green, ${yellowCount} entries marked yellow.`);
  };

  const handleExportPrepCenter = async () => {
    const todayET = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const todayItems = allItems.filter(item => item.export_date === todayET);

    const escapeCSV = (val) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const formatDate = (dateStr) => {
      if (!dateStr) return '';
      const [y, m, d] = dateStr.split('-');
      return `${m}/${d}/${y}`;
    };
    const headers = ['fulfillment_type', 'date', 'retailer', 'order_number', 'item_name', 'color', 'brand_sku', 'size', 'quantity', 'asin', 'amazon_sku', 'unit_cost', 'list_price', 'client_notes', 'trackings', 'sold_as', 'units_per_pack'];

    const normSupplier = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const supplierSimilarity = (a, b) => {
      const na = normSupplier(a), nb = normSupplier(b);
      if (na === nb) return 1;
      const m = na.length, n = nb.length;
      if (m === 0 || n === 0) return 0;
      const dp = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => i === 0 ? j : j === 0 ? i : 0));
      for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) dp[i][j] = na[i-1] === nb[j-1] ? dp[i-1][j-1] : 1 + Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1]);
      return 1 - dp[m][n] / Math.max(m, n);
    };
    const dedupeSuppliers = (names) => {
      const result = [];
      for (const name of names) {
        if (!result.some(r => supplierSimilarity(r, name) >= 0.8)) result.push(name);
      }
      return result;
    };

    const bundleItems = todayItems.filter(item => item.sold_as === 'bundle');
    const nonBundleItems = todayItems.filter(item => item.sold_as !== 'bundle');

    const groupMap = new Map();
    for (const item of nonBundleItems) {
      const key = `${item.export_date}||${item.asin || ''}||${item.sku || ''}||${item.fulfillment_type || ''}`;
      if (!groupMap.has(key)) groupMap.set(key, []);
      groupMap.get(key).push(item);
    }

    const consolidatedNonBundles = [];
    for (const [, group] of groupMap) {
      const first = group[0];
      const totalQty = group.reduce((s, i) => s + (parseFloat(i.quantity) || 0), 0);
      const totalPCQty = group.reduce((s, i) => s + (parseFloat(i.prep_center_quantity) || 0), 0);
      const totalCost = group.reduce((s, i) => s + (parseFloat(i.total_cost) || 0), 0);
      const unitCost = totalPCQty > 0 ? Math.round((totalCost / totalPCQty) * 100) / 100 : '';
      const orderNums = [...new Set(group.map(i => i.order_number).filter(Boolean))].join(', ');
      const trackings = [...new Set(group.map(i => i.tracking_number).filter(Boolean))];
      const trackingsStr = trackings.length > 0 ? trackings.join(', ') : 'n/a';
      const uniqueSuppliers = dedupeSuppliers(group.map(i => i.supplier).filter(Boolean));
      const supplierStr = uniqueSuppliers.join(', ');
      consolidatedNonBundles.push({ ...first, quantity: totalQty, prep_center_quantity: totalPCQty, total_cost: totalCost, prep_center_unit_cost: unitCost, order_number: orderNums, _trackingsStr: trackingsStr, _supplierStr: supplierStr });
    }

    const rows = [];
    for (const item of consolidatedNonBundles) {
      rows.push([item.fulfillment_type || '', formatDate(item.export_date), item._supplierStr || '', item.order_number || '', item.product_name || '', '', '', '', item.prep_center_quantity ?? '', item.asin || '', item.sku || '', item.prep_center_unit_cost ?? '', item.list_price || '', item.notes || '', item._trackingsStr, item.sold_as || '', item.sold_as === 'individual' ? '' : (item.units_per_pack ?? '')]);
    }
    for (const item of bundleItems) {
      rows.push([item.fulfillment_type || '', formatDate(item.export_date), '', '', item.product_name || '', '', '', '', item.prep_center_quantity ?? '', item.asin || '', item.sku || '', '', item.list_price || '', '', 'n/a', 'bundle', item.units_per_pack ?? '']);
      for (const child of (item.bundle_items || [])) {
        rows.push(['', '', child.supplier || '', child.order_number || '', child.product_name || '', '', '', '', child.quantity ?? '', '', '', '', '', '', (child.trackings || []).length > 0 ? (child.trackings || []).join(':') : 'n/a', 'bundle_child', '']);
      }
    }

    const csv = [headers, ...rows].map(row => row.map(escapeCSV).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const [fy, fm, fd] = todayET.split('-');
    a.download = `prep_center_inbound_${fm}-${fd}-${fy}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handleExportPrepCenterTest = () => {
    const TEST_ASINS = ['B09966LKGD', 'B0FSZ2LHCZ', 'B09HBKJHBV'];
    const todayET = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const todayItems = allItems.filter(item => item.export_date === todayET && TEST_ASINS.includes(item.asin));

    const escapeCSV = (val) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const formatDate = (dateStr) => {
      if (!dateStr) return '';
      const [y, m, d] = dateStr.split('-');
      return `${m}/${d}/${y}`;
    };
    const headers = ['fulfillment_type', 'date', 'retailer', 'order_number', 'item_name', 'color', 'brand_sku', 'size', 'quantity', 'asin', 'amazon_sku', 'unit_cost', 'list_price', 'client_notes', 'trackings', 'sold_as', 'units_per_pack'];

    const normSupplier = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const supplierSimilarity = (a, b) => {
      const na = normSupplier(a), nb = normSupplier(b);
      if (na === nb) return 1;
      const m = na.length, n = nb.length;
      if (m === 0 || n === 0) return 0;
      const dp = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => i === 0 ? j : j === 0 ? i : 0));
      for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) dp[i][j] = na[i-1] === nb[j-1] ? dp[i-1][j-1] : 1 + Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1]);
      return 1 - dp[m][n] / Math.max(m, n);
    };
    const dedupeSuppliers = (names) => {
      const result = [];
      for (const name of names) {
        if (!result.some(r => supplierSimilarity(r, name) >= 0.8)) result.push(name);
      }
      return result;
    };

    const bundleItems = todayItems.filter(item => item.sold_as === 'bundle');
    const nonBundleItems = todayItems.filter(item => item.sold_as !== 'bundle');

    const groupMap = new Map();
    for (const item of nonBundleItems) {
      const key = `${item.export_date}||${item.asin || ''}||${item.sku || ''}||${item.fulfillment_type || ''}`;
      if (!groupMap.has(key)) groupMap.set(key, []);
      groupMap.get(key).push(item);
    }

    const consolidatedNonBundles = [];
    for (const [, group] of groupMap) {
      const first = group[0];
      const totalQty = group.reduce((s, i) => s + (parseFloat(i.quantity) || 0), 0);
      const totalPCQty = group.reduce((s, i) => s + (parseFloat(i.prep_center_quantity) || 0), 0);
      const totalCost = group.reduce((s, i) => s + (parseFloat(i.total_cost) || 0), 0);
      const unitCost = totalPCQty > 0 ? Math.round((totalCost / totalPCQty) * 100) / 100 : '';
      const orderNums = [...new Set(group.map(i => i.order_number).filter(Boolean))].join('\n');
      const trackings = [...new Set(group.map(i => i.tracking_number).filter(Boolean))];
      const trackingsStr = trackings.length > 0 ? trackings.join('\n') : 'n/a';
      const uniqueSuppliers = dedupeSuppliers(group.map(i => i.supplier).filter(Boolean));
      const supplierStr = uniqueSuppliers.join('\n');
      consolidatedNonBundles.push({ ...first, quantity: totalQty, prep_center_quantity: totalPCQty, total_cost: totalCost, prep_center_unit_cost: unitCost, order_number: orderNums, _trackingsStr: trackingsStr, _supplierStr: supplierStr });
    }

    const rows = [];
    for (const item of consolidatedNonBundles) {
      rows.push([item.fulfillment_type || '', formatDate(item.export_date), item._supplierStr || '', item.order_number || '', item.product_name || '', '', '', '', item.prep_center_quantity ?? '', item.asin || '', item.sku || '', item.prep_center_unit_cost ?? '', item.list_price || '', item.notes || '', item._trackingsStr, item.sold_as || '', item.sold_as === 'individual' ? '' : (item.units_per_pack ?? '')]);
    }
    for (const item of bundleItems) {
      rows.push([item.fulfillment_type || '', formatDate(item.export_date), '', '', item.product_name || '', '', '', '', item.prep_center_quantity ?? '', item.asin || '', item.sku || '', '', item.list_price || '', '', 'n/a', 'bundle', item.units_per_pack ?? '']);
      for (const child of (item.bundle_items || [])) {
        rows.push(['', '', child.supplier || '', child.order_number || '', child.product_name || '', '', '', '', child.quantity ?? '', '', '', '', '', '', (child.trackings || []).length > 0 ? (child.trackings || []).join(':') : 'n/a', 'bundle_child', '']);
      }
    }

    const csv = [headers, ...rows].map(row => row.map(escapeCSV).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const [fy, fm, fd] = todayET.split('-');
    a.download = `prep_center_test_${fm}-${fd}-${fy}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Inventory</h1>
            <p className="text-slate-500 mt-1">Manage your product inventory</p>
          </div>
          <div className="flex gap-3">
            <Button 
              variant={showDrafts ? "default" : "outline"} 
              onClick={() => setShowDrafts(!showDrafts)}
              className="relative"
            >
              {showDrafts ? 'Back to Inventory' : 'Quick Order Log'}
              {!showDrafts && draftCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 h-5 min-w-5 px-1 bg-[#FF4E45] text-white text-xs font-semibold rounded-full flex items-center justify-center">
                  {draftCount}
                </span>
              )}
            </Button>
            <Button variant="outline" onClick={() => setShowGiftCardSidebar(!showGiftCardSidebar)}>
              <CreditCard className="w-4 h-4 mr-2" />
              Gift Cards
            </Button>
            <Button variant="outline" onClick={handleExport}>
              <Download className="w-4 h-4 mr-2" />
              Export
            </Button>
            <Button variant="outline" onClick={() => setShowCogsExport(true)}>
              <DollarSign className="w-4 h-4 mr-2" />
              COGS Export
            </Button>
            <Button variant="outline" onClick={() => ilFileInputRef.current?.click()}>
              <Download className="w-4 h-4 mr-2" />
              Export for IL
            </Button>
            <input
              ref={ilFileInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={handleILExport}
            />


            <Button variant="outline" size="sm" onClick={async () => { try { const res = await base44.entities.PrepCenterExport.filter({ export_date: '2026-07-08' }, '-generated_at', 1); if (!res.length || !res[0].csv_data_velocity) { toast.error('No velocity CSV for 7/8/2026'); return; } const blob = new Blob([res[0].csv_data_velocity], { type: 'text/csv' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'velocity_2026-07-08.csv'; a.click(); URL.revokeObjectURL(url); toast.success('Downloaded'); } catch (e) { toast.error('Failed: ' + e.message); } }}><Download className="w-4 h-4" />7/8 Velocity CSV</Button>
<PrepCenterExportButton />
            <Button 
              onClick={() => { setSelectedItem(null); setShowEntryModal(true); }}
              className="hover:opacity-90"
              style={{ backgroundColor: '#FF4E45' }}
            >
              <Plus className="w-4 h-4 mr-2" />
              Add Item
            </Button>
          </div>
          </div>

          {showDrafts ? (
            <QuickOrderLog
              onCreate={handleSave}
              onEdit={(item) => { setSelectedItem(item); setShowEntryModal(true); }}
              onDelete={(item) => setDeleteConfirm(item)}
              onOpenGiftCardSidebar={() => setShowGiftCardSidebar(true)}
            />
          ) : (
          <>
          {/* Flags Notification Center */}
          <div className="mb-6">
            <FlagsNotificationCenter
              flags={flagsData}
              onResolveFlag={(flagId) => {
                queryClient.invalidateQueries({ queryKey: ['flags'] });
              }}
              onFixThis={(itemId) => {
                setTimeout(() => {
                  const element = document.getElementById(`table-row-${itemId}`);
                  if (element) {
                    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }
                }, 0);
              }}
            />
          </div>

        {/* Bulk Actions */}
        {selectedItems.length > 0 && (
          <div className="rounded-xl p-4 mb-6 flex items-center justify-between" style={{ backgroundColor: '#ffe4e1', borderColor: '#FF4E45' }}>
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium" style={{ color: '#CC3D35' }}>
                {selectedItems.length} item{selectedItems.length > 1 ? 's' : ''} selected
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowBulkCogsCalc(!showBulkCogsCalc)}
                className="bg-white"
              >
                <DollarSign className="w-4 h-4 mr-2" />
                {showBulkCogsCalc ? 'Hide' : 'Show'} Average COGS
              </Button>
            </div>
            <div className="flex gap-3">
               {selectedItems.some(id => {
                 const item = allItems.find(i => i.id === id);
                 return !item?.is_draft;
               }) && (
                 <Button
                   variant="outline"
                   onClick={async () => {
                     const inventoryIds = selectedItems.filter(id => {
                       const item = allItems.find(i => i.id === id);
                       return !item?.is_draft;
                     });
                     for (const id of inventoryIds) {
                       const existingItem = allItems.find(item => item.id === id);
                       if (existingItem) {
                         await updateMutation.mutateAsync({ 
                           id, 
                           data: { ...existingItem, is_draft: true },
                           oldStatus: existingItem.status 
                         });
                       }
                     }
                     setSelectedItems([]);
                   }}
                   className="bg-white"
                 >
                   Move to Drafts
                 </Button>
               )}
               {selectedItems.some(id => {
                 const item = allItems.find(i => i.id === id);
                 return item?.is_draft;
               }) && (
                 <Button
                   variant="outline"
                   onClick={async () => {
                     const draftIds = selectedItems.filter(id => {
                       const item = allItems.find(i => i.id === id);
                       return item?.is_draft;
                     });
                     for (const id of draftIds) {
                       const existingItem = allItems.find(item => item.id === id);
                       if (existingItem) {
                         await updateMutation.mutateAsync({ 
                           id, 
                           data: { ...existingItem, is_draft: false },
                           oldStatus: existingItem.status 
                         });
                       }
                     }
                     setSelectedItems([]);
                   }}
                   className="bg-white"
                 >
                   Move to Inventory
                 </Button>
               )}
              <Button
                variant="outline"
                onClick={() => {
                  const areDrafts = selectedItems.some(id => {
                    const item = allItems.find(i => i.id === id);
                    return item?.is_draft;
                  });
                  setSelectedItem({ isBulkEdit: true, selectedIds: selectedItems, bulkEditDrafts: areDrafts });
                  setShowEntryModal(true);
                }}
                className="bg-white"
              >
                <Pencil className="w-4 h-4 mr-2" />
                Edit Selected
              </Button>
              <Button
                variant="outline"
                onClick={() => setDeleteConfirm({ isBulk: true, items: selectedItems })}
                className="bg-white text-red-600 hover:text-red-700"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Delete Selected
              </Button>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 mb-6">
          <div className="flex flex-col md:flex-row gap-4 items-center">
            {/* Search */}
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by product, supplier, ASIN, SKU, order #, credit card, gift card ID or card number..."
                className="pl-10"
              />
            </div>
            
            {/* Right side filters */}
            <div className="flex gap-3">
              {/* Address Filter Dropdown */}
              <Select>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="Address" />
                </SelectTrigger>
                <SelectContent className="max-h-80">
                  <div className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-100 cursor-pointer" onClick={(e) => {
                    e.stopPropagation();
                    setAddressFilters(addressFilters.includes('all') ? [] : ['all']);
                  }}>
                    <input
                      type="checkbox"
                      checked={addressFilters.includes('all')}
                      readOnly
                      className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                    />
                    <span className="text-sm font-medium">All Addresses</span>
                  </div>
                  {uniqueAddresses.map(address => (
                    <div key={address} className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-100 cursor-pointer" onClick={(e) => {
                      e.stopPropagation();
                      let newFilters = addressFilters.filter(f => f !== 'all');
                      if (addressFilters.includes(address)) {
                        newFilters = newFilters.filter(f => f !== address);
                      } else {
                        newFilters = [...newFilters, address];
                      }
                      setAddressFilters(newFilters.length === 0 ? ['all'] : newFilters);
                    }}>
                      <input
                        type="checkbox"
                        checked={addressFilters.includes(address)}
                        readOnly
                        className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                      />
                      <span className="text-sm truncate max-w-xs">{address}</span>
                    </div>
                  ))}
                </SelectContent>
              </Select>
              
              {/* Status Filter Dropdown */}
              <Select>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent className="max-h-80">
                  {STATUS_OPTIONS.map(opt => (
                    <div key={opt.value} className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-100 cursor-pointer" onClick={(e) => {
                      e.stopPropagation();
                      if (opt.value === 'all') {
                        setStatusFilters(statusFilters.includes('all') ? [] : ['all']);
                      } else {
                        let newFilters = statusFilters.filter(f => f !== 'all');
                        if (statusFilters.includes(opt.value)) {
                          newFilters = newFilters.filter(f => f !== opt.value);
                        } else {
                          newFilters = [...newFilters, opt.value];
                        }
                        setStatusFilters(newFilters.length === 0 ? ['all'] : newFilters);
                      }
                    }}>
                      <input
                        type="checkbox"
                        checked={statusFilters.includes(opt.value)}
                        readOnly
                        className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                      />
                      <span className="text-sm">{opt.label}</span>
                    </div>
                  ))}
                </SelectContent>
              </Select>
              
              {/* Period Filter */}
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="w-auto whitespace-nowrap">
                    <Calendar className="w-4 h-4 mr-2" />
                    {multiMonthMode ? `${format(monthRange.start, 'MMM yyyy')} - ${format(monthRange.end, 'MMM yyyy')}` : format(currentMonths[0], 'MMM yyyy')}
                  </Button>
                </PopoverTrigger>
              <PopoverContent className="w-80" align="start">
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="multi-month"
                      checked={multiMonthMode}
                      onCheckedChange={setMultiMonthMode}
                    />
                    <label htmlFor="multi-month" className="text-sm font-medium cursor-pointer">
                      Select multiple months/years
                    </label>
                  </div>

                  {!multiMonthMode ? (
                    <div>
                      <label className="text-xs font-medium text-slate-600 block mb-2">Select Month</label>
                      <input
                        type="month"
                        value={format(currentMonths[0], 'yyyy-MM')}
                        onChange={(e) => {
                          const [year, month] = e.target.value.split('-');
                          setCurrentMonths([new Date(parseInt(year), parseInt(month) - 1)]);
                        }}
                        className="px-3 py-2 border border-slate-200 rounded-lg text-sm w-full focus:outline-none focus:ring-2"
                        style={{ '--tw-ring-color': '#FF4E45' }}
                      />
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label className="text-xs font-medium text-slate-600 block mb-2">Start Month</label>
                        <input
                          type="month"
                          value={format(monthRange.start, 'yyyy-MM')}
                          onChange={(e) => {
                            const [year, month] = e.target.value.split('-');
                            const newStart = new Date(parseInt(year), parseInt(month) - 1);
                            setMonthRange(prev => ({
                              start: newStart,
                              end: newStart > prev.end ? newStart : prev.end
                            }));
                          }}
                          className="px-3 py-2 border border-slate-200 rounded-lg text-sm w-full focus:outline-none focus:ring-2"
                        style={{ '--tw-ring-color': '#FF4E45' }}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-600 block mb-2">End Month</label>
                        <input
                          type="month"
                          value={format(monthRange.end, 'yyyy-MM')}
                          onChange={(e) => {
                            const [year, month] = e.target.value.split('-');
                            const newEnd = new Date(parseInt(year), parseInt(month) - 1);
                            setMonthRange(prev => ({
                              start: newEnd < prev.start ? newEnd : prev.start,
                              end: newEnd
                            }));
                          }}
                          className="px-3 py-2 border border-slate-200 rounded-lg text-sm w-full focus:outline-none focus:ring-2"
                        style={{ '--tw-ring-color': '#FF4E45' }}
                        />
                      </div>
                      <Button
                        size="sm"
                        onClick={() => {
                          const months = [];
                          const startYear = monthRange.start.getFullYear();
                          const startMonth = monthRange.start.getMonth();
                          const endYear = monthRange.end.getFullYear();
                          const endMonth = monthRange.end.getMonth();
                          let y = startYear;
                          let m = startMonth;
                          while (y < endYear || (y === endYear && m <= endMonth)) {
                            months.push(new Date(y, m, 1));
                            m++;
                            if (m > 11) { m = 0; y++; }
                          }
                          setCurrentMonths(months);
                        }}
                        className="w-full hover:opacity-90"
                        style={{ backgroundColor: '#FF4E45' }}
                      >
                        Apply Range
                      </Button>
                    </div>
                  )}
                </div>
              </PopoverContent>
              </Popover>
            </div>
          </div>
          
          {searchQuery && (
            <div className="mt-3 flex items-center gap-2">
              <span className="text-sm text-slate-500">
                Showing {filteredItems.length} results for "{searchQuery}"
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSearchQuery('')}
                className="text-xs"
              >
                Clear
              </Button>
              
              {/* Average COGS Calculator results for selected items */}
              {selectedItems.length > 0 && showBulkCogsCalc && (() => {
                const selectedData = allItems.filter(item => selectedItems.includes(item.id));
                const totalQty = selectedData.reduce((sum, item) => sum + (item.quantity || 0), 0);
                const totalCost = selectedData.reduce((sum, item) => sum + (item.total_cost || 0), 0);
                const avgCogs = totalQty > 0 ? (totalCost / totalQty).toFixed(2) : '0.00';
                
                return (
                  <div className="flex items-center gap-4 px-4 py-2 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="text-sm">
                      <span className="text-slate-500">Total Qty:</span>
                      <span className="ml-2 font-semibold text-slate-900">{totalQty}</span>
                    </div>
                    <div className="text-sm">
                      <span className="text-slate-500">Total Cost:</span>
                      <span className="ml-2 font-semibold text-slate-900">${totalCost.toFixed(2)}</span>
                    </div>
                    <div className="text-sm">
                      <span className="text-slate-500">Avg COGS:</span>
                      <span className="ml-2 font-semibold text-emerald-600">${avgCogs}</span>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Average COGS Calculator */}
          {(columnFilters.product_name?.length > 0 || columnFilters.asin?.length > 0 || columnFilters.sku?.length > 0) && (
            <div className="mt-3 flex items-center gap-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowCogsCalc(!showCogsCalc)}
                className="bg-white"
              >
                <DollarSign className="w-4 h-4 mr-2" />
                {showCogsCalc ? 'Hide' : 'Calculate'} Average COGS
              </Button>
              
              {showCogsCalc && (
                <div className="flex items-center gap-6 px-4 py-2 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-sm">
                    <span className="text-slate-500">Total Qty:</span>
                    <span className="ml-2 font-semibold text-slate-900">
                      {filteredItems.reduce((sum, item) => sum + (item.quantity || 0), 0)}
                    </span>
                  </div>
                  <div className="text-sm">
                    <span className="text-slate-500">Total Cost:</span>
                    <span className="ml-2 font-semibold text-slate-900">
                      ${filteredItems.reduce((sum, item) => sum + (item.total_cost || 0), 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="text-sm">
                    <span className="text-slate-500">Avg COGS:</span>
                    <span className="ml-2 font-semibold text-emerald-600">
                      ${(() => {
                        const totalQty = filteredItems.reduce((sum, item) => sum + (item.quantity || 0), 0);
                        const totalCost = filteredItems.reduce((sum, item) => sum + (item.total_cost || 0), 0);
                        return totalQty > 0 ? (totalCost / totalQty).toFixed(2) : '0.00';
                      })()}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        
        {/* Inventory Table */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <InventoryTable
                items={paginatedItems}
                allFilteredItems={filteredItems}
                isLoading={isLoading}
              selectedItems={selectedItems}
              onSelectionChange={setSelectedItems}
              onEdit={(item) => { setSelectedItem(item); setShowEntryModal(true); }}
              onDelete={(item) => setDeleteConfirm(item)}
              onFlag={(item) => { setSelectedItemForFlag(item); setShowFlagModal(true); }}
              flags={flagsData}
              highlightedOrderNumber={highlightedOrderNumber}
              columnFilters={columnFilters}
              onColumnFilterChange={(column, values) => {
                setColumnFilters(prev => ({
                  ...prev,
                  [column]: values
                }));
              }}
              columnSort={columnSort}
              onColumnSortChange={setColumnSort}
              onStatusChange={(item, newStatus) => {
              // Show dialog for canceled_non_refunded status
              if (newStatus === 'canceled_non_refunded') {
                setCanceledNonRefundedDialog({ item, newStatus });
              }
              // Show warning for partially_canceled_non_refunded -> canceled_refunded transition
              else if (item.status === 'partially_canceled_non_refunded' && newStatus === 'canceled_refunded') {
                setRefundWarning({ item, newStatus });
              }
              // Show warning when changing to partially_canceled_non_refunded
              else if (newStatus === 'partially_canceled_non_refunded') {
                setPartialCanceledWarning({ item, newStatus });
              }
              // Handle partially_shipped
              else if (newStatus === 'partially_shipped') {
                setPartialDialog({ 
                  open: true, 
                  item: item, 
                  type: 'shipped' 
                });
              } else {
                // Update directly without confirmation
                updateMutation.mutate({
                  id: item.id,
                  data: { ...item, status: newStatus },
                  oldStatus: item.status
                });
              }
            }}
            onSKUStatusChange={(itemId, status) => {
              const item = allItems.find(i => i.id === itemId);
              if (item) {
                updateMutation.mutate({
                  id: itemId,
                  data: { ...item, sku_status: status },
                  oldStatus: item.status
                });
              }
            }}
          />
        </motion.div>

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-6 px-2">
            <span className="text-sm text-slate-500">
              Showing {currentPage * PAGE_SIZE + 1}–{Math.min((currentPage + 1) * PAGE_SIZE, totalItems)} of {totalItems} items
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.max(0, p - 1))}
                disabled={currentPage === 0}
              >
                <ChevronLeft className="w-4 h-4 mr-1" />
                Previous
              </Button>
              <span className="text-sm text-slate-600 px-2">
                Page {currentPage + 1} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.min(totalPages - 1, p + 1))}
                disabled={currentPage >= totalPages - 1}
              >
                Next
                <ChevronRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          </div>
        )}
        </>
        )}
        </div>

        {/* Modals */}
      <InventoryEntry
        open={showEntryModal}
        onOpenChange={setShowEntryModal}
        item={selectedItem}
        onSave={handleSave}
      />
      
      <MultiItemEntry
        open={showMultiItemEntry}
        onOpenChange={setShowMultiItemEntry}
        onSave={handleSave}
      />
      
      <PartialQuantityDialog
        open={partialDialog.open}
        onOpenChange={(open) => setPartialDialog({ open, item: null, type: null })}
        item={partialDialog.item}
        type={partialDialog.type}
        allInventoryItems={allItems}
        onConfirm={async (quantity, paymentAdjustments, notes, adjustedOrderNumber, relatedItemsAdjustments = []) => {
          if (partialDialog.type === 'canceled' && paymentAdjustments) {
            const canceledQty = quantity;
            
            // Calculate canceled amounts
            const canceledCreditCards = paymentAdjustments.creditCards.map(cc => ({
              card: cc.card,
              amount: cc.adjusted
            }));
            
            const canceledGiftCards = paymentAdjustments.giftCards.map(gc => ({
              giftcard_id: gc.giftcard_id,
              amount: gc.adjusted,
              discount: partialDialog.item.all_gift_cards?.find(c => c.giftcard_id === gc.giftcard_id)?.discount || 0
            }));
            
            // Calculate canceled total cost (with discount applied to gift cards)
            const canceledCCTotal = canceledCreditCards.reduce((sum, cc) => sum + cc.amount, 0);
            const canceledGCTotal = canceledGiftCards.reduce((sum, gc) => {
              const discount = gc.discount || 0;
              return sum + (gc.amount * (1 - discount / 100));
            }, 0);
            const canceledTotalCost = canceledCCTotal + canceledGCTotal;
            const canceledCostPrice = canceledQty > 0 ? canceledTotalCost / canceledQty : 0;

            // BEFORE updating the inventory item, handle gift card usage history
            // For each gift card, reduce the "spent" entry and create a new "canceled_non_refunded" entry
            for (const gcEntry of canceledGiftCards) {
              if (!gcEntry.giftcard_id) continue;

              try {
                const giftcards = await base44.entities.GiftCard.filter({ unique_id: gcEntry.giftcard_id });
                if (giftcards && giftcards.length > 0) {
                  const card = giftcards[0];

                  // Find the "spent" entry for the original order number
                  const spentEntry = (card.usage_history || []).find(
                    entry => entry.order_description === partialDialog.item.order_number && entry.status === 'spent'
                  );

                  if (spentEntry) {
                    // Reduce the spent entry amount by the canceled amount
                    const remainingSpentAmount = (parseFloat(spentEntry.amount) || 0) - (parseFloat(gcEntry.amount) || 0);

                    // Check if there's already a canceled_non_refunded entry with this adjusted order number
                    const existingCanceledEntry = (card.usage_history || []).find(
                      entry => entry.order_description === adjustedOrderNumber && entry.status === 'canceled_non_refunded'
                    );

                    // Update the history: modify spent entry amount only (keep original order number)
                    let updatedHistory = (card.usage_history || []).map(entry => {
                      if (entry.id === spentEntry.id) {
                        return { ...entry, amount: remainingSpentAmount };
                      }
                      // If there's an existing canceled entry, merge amounts
                      if (existingCanceledEntry && entry.id === existingCanceledEntry.id) {
                        return {
                          ...entry,
                          amount: (parseFloat(entry.amount) || 0) + (parseFloat(gcEntry.amount) || 0)
                        };
                      }
                      return entry;
                    });

                    // Only add a new canceled entry if one doesn't exist
                    if (!existingCanceledEntry) {
                      const newCanceledEntry = {
                        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
                        amount: gcEntry.amount,
                        order_description: adjustedOrderNumber,
                        date: new Date().toISOString().split('T')[0],
                        status: 'canceled_non_refunded'
                      };
                      updatedHistory.push(newCanceledEntry);
                    }

                    // Recalculate balances
                    const spentAmount = updatedHistory
                      .filter(e => e.status === 'spent')
                      .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);

                    const canceledNonRefundedAmount = updatedHistory
                      .filter(e => e.status === 'canceled_non_refunded')
                      .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);

                    const refundedAmount = updatedHistory
                      .filter(e => e.status === 'canceled_refunded')
                      .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);

                    const cashUsed = spentAmount + canceledNonRefundedAmount - refundedAmount;
                    const cashRemaining = card.face_value - cashUsed;

                    let cardStatus = 'unused';
                    if (cashRemaining <= 0) {
                      cardStatus = 'used';
                    } else if (spentAmount > 0 || canceledNonRefundedAmount > 0) {
                      cardStatus = 'partially_used';
                    }

                    // Update gift card
                    await base44.entities.GiftCard.update(card.id, {
                      usage_history: updatedHistory,
                      cash_used: cashUsed,
                      cash_remaining: cashRemaining,
                      status: cardStatus
                    });
                  }
                }
              } catch (error) {
                console.error('Error updating gift card usage history:', error);
              }
            }
            
            // Update original entry to partially_canceled_non_refunded with canceled quantity
            const updatedData = {
              ...partialDialog.item,
              status: 'partially_canceled_non_refunded',
              quantity: canceledQty,
              cost_price: canceledCostPrice,
              total_cost: canceledTotalCost,
              canceled_quantity: canceledQty,
              all_credit_cards: canceledCreditCards,
              all_gift_cards: canceledGiftCards,
              credit_card_used: canceledCreditCards[0]?.card || '',
              credit_card_amount: canceledCreditCards[0]?.amount || 0,
              giftcard_id: canceledGiftCards[0]?.giftcard_id || '',
              giftcard_amount: canceledGiftCards[0]?.amount || 0,
              order_number: adjustedOrderNumber,
              notes: notes || partialDialog.item.notes || ''
            };
            
            await updateMutation.mutateAsync({
              id: partialDialog.item.id,
              data: updatedData,
              oldStatus: partialDialog.item.status
            });
            
            // Update related items with adjusted payment methods
            for (const relItem of relatedItemsAdjustments) {
              const originalItem = allItems.find(i => i.id === relItem.itemId);
              if (originalItem) {
                // Calculate new cost price and total cost from adjusted payments
                const newCreditCards = relItem.creditCards.map(cc => ({
                  card: cc.card,
                  amount: cc.adjusted
                }));
                
                const newGiftCards = relItem.giftCards.map(gc => ({
                  giftcard_id: gc.giftcard_id,
                  amount: gc.adjusted,
                  discount: originalItem.all_gift_cards?.find(c => c.giftcard_id === gc.giftcard_id)?.discount || 0
                }));
                
                const ccTotal = newCreditCards.reduce((sum, cc) => sum + cc.amount, 0);
                const gcTotal = newGiftCards.reduce((sum, gc) => {
                  const discount = gc.discount || 0;
                  return sum + (gc.amount * (1 - discount / 100));
                }, 0);
                const newTotalCost = ccTotal + gcTotal;
                
                // Check if this item should be deleted (all payments adjusted to 0)
                const shouldDelete = newTotalCost === 0;
                
                if (shouldDelete) {
                  // Delete the item and clean up gift card usage
                  await deleteMutation.mutateAsync(originalItem);
                } else {
                  // Update gift card usage history for this item
                  for (const gc of relItem.giftCards) {
                    if (!gc.giftcard_id) continue;
                    
                    try {
                      const giftcards = await base44.entities.GiftCard.filter({ unique_id: gc.giftcard_id });
                      if (giftcards && giftcards.length > 0) {
                        const card = giftcards[0];
                        
                        // Find the usage history entry for this order with status "spent"
                        const updatedHistory = (card.usage_history || []).map(entry => {
                          if (entry.order_description === originalItem.order_number && entry.status === 'spent') {
                            return { ...entry, amount: gc.adjusted };
                          }
                          return entry;
                        });
                        
                        // Recalculate balances
                        const spentAmount = updatedHistory
                          .filter(e => e.status === 'spent')
                          .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
                        
                        const canceledNonRefundedAmount = updatedHistory
                          .filter(e => e.status === 'canceled_non_refunded')
                          .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
                        
                        const refundedAmount = updatedHistory
                          .filter(e => e.status === 'canceled_refunded')
                          .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
                        
                        const cashUsed = spentAmount + canceledNonRefundedAmount - refundedAmount;
                        const cashRemaining = card.face_value - cashUsed;
                        
                        let cardStatus = 'unused';
                        if (cashRemaining <= 0) {
                          cardStatus = 'used';
                        } else if (spentAmount > 0 || canceledNonRefundedAmount > 0) {
                          cardStatus = 'partially_used';
                        }
                        
                        // Update gift card
                        await base44.entities.GiftCard.update(card.id, {
                          usage_history: updatedHistory,
                          cash_used: cashUsed,
                          cash_remaining: cashRemaining,
                          status: cardStatus
                        });
                      }
                    } catch (error) {
                      console.error('Error updating gift card usage history for related item:', error);
                    }
                  }
                  
                  const newQty = relItem.adjustedQty ?? originalItem.quantity;
                  const newCostPrice = newQty > 0 ? newTotalCost / newQty : 0;

                  // Update the inventory item
                  const updatedRelatedData = {
                    ...originalItem,
                    all_credit_cards: newCreditCards,
                    all_gift_cards: newGiftCards,
                    credit_card_used: newCreditCards[0]?.card || '',
                    credit_card_amount: newCreditCards[0]?.amount || 0,
                    giftcard_id: newGiftCards[0]?.giftcard_id || '',
                    giftcard_amount: newGiftCards[0]?.amount || 0,
                    quantity: newQty,
                    cost_price: newCostPrice,
                    total_cost: newTotalCost
                  };

                  await updateMutation.mutateAsync({
                    id: relItem.itemId,
                    data: updatedRelatedData,
                    oldStatus: originalItem.status
                  });
                }
              }
            }
          } else {
            // Handle partially_shipped
            const updatedData = { 
              ...partialDialog.item,
              status: 'partially_shipped',
              shipped_quantity: quantity
            };
            updateMutation.mutate({
              id: partialDialog.item.id,
              data: updatedData
            });
          }
        }}
      />
      
      <AlertDialog open={!!deleteConfirm} onOpenChange={() => setDeleteConfirm(null)}>
         <AlertDialogContent>
           <AlertDialogHeader>
             <AlertDialogTitle>
               {deleteConfirm?.isBulk ? 'Delete Multiple Items' : 'Delete Inventory Item'}
             </AlertDialogTitle>
             <AlertDialogDescription>
               {deleteConfirm?.isBulk 
                 ? `Are you sure you want to permanently delete ${deleteConfirm.items.length} inventory items? This action cannot be undone.`
                 : 'Are you sure you want to permanently delete this inventory item? This action cannot be undone.'
               }
             </AlertDialogDescription>
           </AlertDialogHeader>
           <AlertDialogFooter>
             <AlertDialogCancel>Cancel</AlertDialogCancel>
             <AlertDialogAction
               onClick={async () => {
                 if (deleteConfirm?.isBulk) {
                   for (const itemId of deleteConfirm.items) {
                     const item = allItems.find(i => i.id === itemId);
                     if (item) {
                       await deleteMutation.mutateAsync(item);
                     }
                   }
                   setSelectedItems([]);
                 } else {
                   deleteMutation.mutate(deleteConfirm);
                 }
                 setDeleteConfirm(null);
               }}
               className="bg-red-600 hover:bg-red-700"
             >
               Delete
             </AlertDialogAction>
           </AlertDialogFooter>
         </AlertDialogContent>
       </AlertDialog>

       <AlertDialog open={!!refundWarning} onOpenChange={() => setRefundWarning(null)}>
         <AlertDialogContent>
           <AlertDialogHeader>
             <AlertDialogTitle>Heads up!</AlertDialogTitle>
             <AlertDialogDescription>
               Make sure that you manually save this update by clicking on the entry row and in the edit inventory menu, clicking the update button at the bottom. This ensures the refund has been tracked in the giftcard usage history.
             </AlertDialogDescription>
           </AlertDialogHeader>
           <AlertDialogFooter>
             <AlertDialogAction
               onClick={() => {
                 if (refundWarning) {
                   updateMutation.mutate({
                     id: refundWarning.item.id,
                     data: { ...refundWarning.item, status: refundWarning.newStatus },
                     oldStatus: refundWarning.item.status
                   });
                 }
                 setRefundWarning(null);
               }}
             >
               OK
             </AlertDialogAction>
           </AlertDialogFooter>
         </AlertDialogContent>
       </AlertDialog>

       <AlertDialog open={!!partialCanceledWarning} onOpenChange={() => setPartialCanceledWarning(null)}>
         <AlertDialogContent>
           <AlertDialogHeader>
             <AlertDialogTitle>Heads up!</AlertDialogTitle>
             <AlertDialogDescription className="space-y-3">
               <p>Before you fill in the information for this partially canceled order, copy all the information for this order using the "copy all" button at the top of the edit menu.</p>

               <p>Once you have copied all the information, go ahead and create a new entry and use the "paste all" button to paste all the info. This created duplicate entry will be the one you use to log your partially canceled order.</p>

               <p>When you are met with the partially canceled (non-refunded) screen, follow the instructions to correctly adjust any payment & QTY adjustments if needed.</p>
             </AlertDialogDescription>
           </AlertDialogHeader>
           <AlertDialogFooter>
             <AlertDialogAction
               onClick={() => {
                 if (partialCanceledWarning) {
                   setPartialDialog({ 
                     open: true, 
                     item: partialCanceledWarning.item, 
                     type: 'canceled' 
                   });
                 }
                 setPartialCanceledWarning(null);
               }}
             >
               OK
             </AlertDialogAction>
           </AlertDialogFooter>
         </AlertDialogContent>
       </AlertDialog>

      {/* Flag Modal */}
      <FlagModal
        open={showFlagModal}
        onOpenChange={setShowFlagModal}
        onSubmit={(reason) => {
          createFlagMutation.mutate({
            inventory_item_id: selectedItemForFlag?.id,
            reason: reason,
            page: 'inventory',
            asin: selectedItemForFlag?.asin,
            sku: selectedItemForFlag?.sku,
            date: selectedItemForFlag?.export_date
          });
          setShowFlagModal(false);
        }}
        isSubmitting={createFlagMutation.isPending}
      />

      {/* COGS Export Modal */}
      {showCogsExport && (
        <CogsExportModal onClose={() => setShowCogsExport(false)} allItems={allItems} />
      )}





      {/* Gift Card Sidebar */}
      <GiftCardSidebar 
        isOpen={showGiftCardSidebar}
        onClose={() => setShowGiftCardSidebar(false)}
        onSelectGiftCard={(uniqueId) => {
          if (window.quickOrderSelectGiftCard) {
            window.quickOrderSelectGiftCard(uniqueId);
          } else if (window.inventoryEntrySelectGiftCard) {
            window.inventoryEntrySelectGiftCard(uniqueId);
          }
        }}
      />

      {/* Canceled Non-Refunded Dialog */}
      <CanceledNonRefundedDialog
        open={!!canceledNonRefundedDialog}
        item={canceledNonRefundedDialog?.item}
        onOpenChange={() => setCanceledNonRefundedDialog(null)}
        isLoading={isProcessingCanceledNonRefunded}
        onConfirm={async (adjustedOrderNumber) => {
          if (canceledNonRefundedDialog) {
            setIsProcessingCanceledNonRefunded(true);
            try {
              await updateMutation.mutateAsync({
                id: canceledNonRefundedDialog.item.id,
                data: { ...canceledNonRefundedDialog.item, status: canceledNonRefundedDialog.newStatus, order_number: adjustedOrderNumber },
                oldStatus: canceledNonRefundedDialog.item.status
              });
              setCanceledNonRefundedDialog(null);
            } finally {
              setIsProcessingCanceledNonRefunded(false);
            }
          }
        }}
      />

      </div>
      );
      }