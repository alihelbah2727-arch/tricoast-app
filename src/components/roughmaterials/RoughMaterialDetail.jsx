import React, { useState, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { ArrowLeft, Download, Calendar, FileText, Printer, Mail, Plus, Trash2, Sparkles } from 'lucide-react';
import SendRoughMaterialsEmailDialog from './SendRoughMaterialsEmailDialog';
import RoughMaterialSummary from './RoughMaterialSummary';
import RoughMaterialNamePicker from './RoughMaterialNamePicker';

const EDITABLE_FIELDS = ['description', 'sku', 'store_qty', 'shop_qty', 'colour', 'unit', 'unit_price', 'notes'];
const NUMBER_FIELDS = ['store_qty', 'shop_qty', 'unit_price'];

const CONF_STYLES = {
  high: { cls: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500', label: 'High' },
  medium: { cls: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500', label: 'Med' },
  low: { cls: 'bg-red-100 text-red-700', dot: 'bg-red-500', label: 'Low' },
};

function deriveConfidence(item) {
  const price = Number(item.unit_price) || 0;
  const sku = String(item.sku || '').trim();
  const qty = (Number(item.store_qty) || 0) + (Number(item.shop_qty) || 0);
  const notes = String(item.notes || '').toUpperCase();
  const guessed = /GUESS|INFERRED|PHOTO|ASSUMED|ESTIMAT|UNVERIFIED|SKU REQUIRED|PRICE NOT FOUND/.test(notes);
  if (guessed || !sku) return 'low';
  if (price <= 0 || qty <= 0) return 'medium';
  return 'high';
}

function ConfidenceBadge({ item }) {
  const conf = deriveConfidence(item);
  const s = CONF_STYLES[conf] || CONF_STYLES.medium;
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${s.cls}`}
      title={item.confidence_reason || `${s.label} confidence`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

function EditableCell({ value, field, onSave, align = 'left' }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const startEdit = () => {
    setDraft(value ?? '');
    setEditing(true);
  };

  const commit = async () => {
    setEditing(false);
    const parsed = NUMBER_FIELDS.includes(field) ? (parseFloat(draft) || 0) : draft;
    if (parsed !== value) await onSave(field, parsed);
  };

  if (editing) {
    return (
      <td className={`px-1 py-1 ${align === 'right' ? 'text-right' : ''}`}>
        <input
          autoFocus
          className="w-full border border-primary rounded px-1.5 py-0.5 text-xs focus:outline-none"
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }}
        />
      </td>
    );
  }

  const display = field === 'unit_price'
    ? (value ? `$${Number(value).toFixed(2)}` : '—')
    : (value !== undefined && value !== null && value !== '' ? value : '—');

  return (
    <td
      className={`px-3 py-2 text-xs cursor-pointer hover:bg-orange-50 group ${align === 'right' ? 'text-right' : ''} ${field === 'description' ? 'font-medium' : 'text-muted-foreground'}`}
      onClick={startEdit}
      title="Click to edit"
    >
      <span className="group-hover:underline decoration-dashed decoration-orange-400">{display}</span>
    </td>
  );
}

export default function RoughMaterialDetail({ listId, onBack }) {
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const canApprove = ['admin', 'po_orderer', 'project_manager'].includes(user?.role);
  const canDelete = ['admin', 'project_manager'].includes(user?.role);
  const [deleting, setDeleting] = useState(false);

  const handleDeleteList = async () => {
    if (!list?.id) return;
    const ok = window.confirm(
      `Delete this rough materials list for ${list.customer_name || 'this customer'}?\n\nThis permanently removes the list, its ${items.length} item(s), and the mirrored rough line items on the job's material order. This cannot be undone.`
    );
    if (!ok) return;
    setDeleting(true);
    try {
      await base44.functions.invoke('deleteRoughMaterialList', { list_id: list.id });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists'] });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialList', listId] });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', listId] });
      toast({ title: 'Rough materials list deleted', description: 'The list and its mirrored line items were removed.' });
      onBack();
    } catch (e) {
      toast({ variant: 'destructive', title: 'Failed to delete list', description: e.message });
    } finally {
      setDeleting(false);
    }
  };

  const { data: list, isLoading: loadingList } = useQuery({
    queryKey: ['roughMaterialList', listId],
    queryFn: async () => {
      const results = await base44.entities.RoughMaterialList.filter({ id: listId });
      return results[0] || null;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { data: items = [], isLoading: loadingItems } = useQuery({
    queryKey: ['roughMaterialItems', listId],
    queryFn: () => base44.entities.RoughMaterialItem.filter({ list_id: listId }, 'sort_order', 200),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { data: validation } = useQuery({
    queryKey: ['roughMaterialValidation', listId],
    queryFn: () => base44.functions.invoke('validateRoughMaterials', { list_id: listId }).catch(() => null),
    enabled: !!listId && items.length > 0,
  });

  const { data: priceChanges } = useQuery({
    queryKey: ['roughMaterialPriceChanges', listId],
    queryFn: () => base44.functions.invoke('checkRoughMaterialPriceChanges', { list_id: listId }).catch(() => null),
    enabled: !!listId && items.length > 0,
    staleTime: 5 * 60 * 1000,
  });

  const saveField = useCallback(async (itemId, field, value) => {
    await base44.entities.RoughMaterialItem.update(itemId, { [field]: value });
    queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', listId] });
  }, [listId, queryClient]);

  const addRow = async () => {
    const maxOrder = items.reduce((m, i) => Math.max(m, i.sort_order || 0), 0);
    await base44.entities.RoughMaterialItem.create({
      list_id: listId,
      description: 'New item',
      sort_order: maxOrder + 1,
      store_qty: 0,
      shop_qty: 0,
    });
    queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', listId] });
  };

  const deleteRow = async (itemId) => {
    await base44.entities.RoughMaterialItem.delete(itemId);
    queryClient.invalidateQueries({ queryKey: ['roughMaterialItems', listId] });
  };

  // Approve the list (if not already) and diff the PM's edits against the advisor's
  // original output, writing the corrections to the advisor's learning notes.
  const approveAndCapture = async () => {
    setCapturing(true);
    try {
      // PM approval gate: warn (and require confirmation) if any item is low-confidence
      // or any validation rule is failing, so nothing silently slips into the PO.
      const lowCount = validation?.lowConfidenceCount || 0;
      const failedRules = (validation?.rules || []).filter(r => r.status === 'fail').length;
      if ((lowCount > 0 || failedRules > 0) && list.status !== 'approved') {
        const ok = window.confirm(
          `This list has ${lowCount} low-confidence item(s) and ${failedRules} failing validation rule(s). Approve anyway?`
        );
        if (!ok) {
          setCapturing(false);
          return;
        }
      }
      const r = await base44.functions.invoke('captureRoughMaterialLearnings', {
        list_id: list.id,
        approve: list.status !== 'approved',
      });
      const res = r?.data || r;
      queryClient.invalidateQueries({ queryKey: ['roughMaterialList', listId] });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists'] });
      if (res?.learnings_disabled) {
        toast({
          title: 'Approved',
          description: 'Learnings are turned off, so nothing new was saved to the advisor.',
        });
      } else if (res?.note) {
        toast({
          title: 'Learnings captured',
          description: `${res.changes} correction(s) saved to the advisor's memory.`,
        });
      } else {
        toast({
          title: 'No changes to learn from',
          description: res?.reason || 'The edited list matches the advisor’s original output.',
        });
      }
    } catch (e) {
      toast({ variant: 'destructive', title: 'Failed to approve', description: e?.response?.data?.error || e?.response?.data?.details || e.message });
    } finally {
      setCapturing(false);
    }
  };

  const handlePrint = () => {
    const tableRows = items.map((item, idx) => `
      <tr style="border-bottom:1px solid #eee;">
        <td style="padding:6px 8px;color:#888;">${idx + 1}</td>
        <td style="padding:6px 8px;font-weight:500;">${item.description || ''}</td>
        <td style="padding:6px 8px;font-family:monospace;font-size:11px;">${item.sku || '—'}</td>
        <td style="padding:6px 8px;text-align:right;">${item.store_qty || 0}</td>
        <td style="padding:6px 8px;text-align:right;">${item.shop_qty || 0}</td>
        <td style="padding:6px 8px;">${item.colour || '—'}</td>
        <td style="padding:6px 8px;">${item.unit || '—'}</td>
        <td style="padding:6px 8px;text-align:right;">${item.unit_price ? `$${Number(item.unit_price).toFixed(2)}` : '—'}</td>
        <td style="padding:6px 8px;color:#aaa;font-size:11px;">${item.notes || ''}</td>
      </tr>`).join('');

    const html = `<!DOCTYPE html><html><head><title>Rough Materials — ${list?.customer_name || ''}</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 0; padding: 0; color: #111; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th { background: #f97316; color: #fff; padding: 8px; text-align: left; font-weight: 600; }
        th:nth-child(4), th:nth-child(5), th:nth-child(8) { text-align: right; }
        @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
      </style></head><body>
      <div style="padding:28px 32px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px;">
          <div>
            <div style="font-size:20px;font-weight:700;letter-spacing:0.3px;">TRI COAST HOME SERVICES</div>
          </div>
          <div style="text-align:right;font-size:12px;color:#555;">
            <div style="font-size:14px;font-weight:600;color:#111;">Rough Materials List</div>
            ${list?.date_created ? `<div>Date: ${list.date_created}</div>` : ''}
          </div>
        </div>
        <div style="height:3px;background:#f97316;margin-bottom:12px;"></div>
        <div style="display:flex;gap:32px;font-size:12px;margin-bottom:20px;">
          <div><div style="font-size:10px;text-transform:uppercase;color:#aaa;font-weight:600;">Customer</div><div style="font-weight:600;">${list?.customer_name || ''}</div></div>
          ${list?.quote_number ? `<div><div style="font-size:10px;text-transform:uppercase;color:#aaa;font-weight:600;">Quote #</div><div style="font-weight:600;">${list.quote_number}</div></div>` : ''}
          <div><div style="font-size:10px;text-transform:uppercase;color:#aaa;font-weight:600;">Total Items</div><div style="font-weight:600;">${items.length}</div></div>
        </div>
        <table><thead><tr>
          <th style="width:30px;">#</th>
          <th>Description</th><th>SKU</th>
          <th style="text-align:right;">Store</th><th style="text-align:right;">Shop</th>
          <th>Colour</th><th>Unit</th><th style="text-align:right;">Price</th><th>Notes</th>
        </tr></thead><tbody>${tableRows}</tbody></table>
        <div style="margin-top:32px;padding-top:12px;border-top:2px solid #f97316;display:flex;justify-content:space-between;font-size:10px;color:#aaa;">
          <span>Tri Coast Home Services — Confidential</span>
          <span>Generated ${new Date().toLocaleDateString('en-CA')}</span>
        </div>
      </div>
      <script>window.onload = function(){ window.print(); window.onafterprint = function(){ window.close(); }; }</script>
    </body></html>`;

    const win = window.open('', '_blank');
    win.document.write(html);
    win.document.close();
  };

  const exportCSV = () => {
    const brandHeader = [
      [`"TRI COAST HOME SERVICES"`],
      [`"Rough Materials List"`],
      [`"Customer: ${list?.customer_name || ''}"`],
      [`"Quote #: ${list?.quote_number || ''}"`],
      [`"Date: ${list?.date_created || ''}"`],
      [`"Total Items: ${items.length}"`],
      [],
    ];
    const headers = ['#', 'Description', 'SKU', 'Store Qty', 'Shop Qty', 'Colour', 'Unit', 'Unit Price', 'Notes'];
    const rows = items.map((item, idx) => [
      idx + 1, item.description, item.sku, item.store_qty, item.shop_qty,
      item.colour, item.unit, item.unit_price ? `$${Number(item.unit_price).toFixed(2)}` : '', item.notes,
    ]);
    const allRows = [...brandHeader, headers, ...rows];
    const csv = allRows.map(r => r.map(c => `"${String(c || '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rough-materials-${list?.customer_name || 'export'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loadingList || loadingItems) {
    return (
      <div className="flex justify-center items-center h-full">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (!list) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3">
        <p className="text-sm text-muted-foreground">Report not found</p>
        <Button variant="outline" size="sm" onClick={onBack}>Go back</Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="border-b px-5 py-3 flex items-center gap-3 bg-card shrink-0">
        <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0">
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-bold truncate flex items-center gap-2">
            {list.customer_name} — Rough Materials
            {list.is_delta && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700">DELTA</span>
            )}
          </h2>
          <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
            {list.quote_number && (
              <span className="flex items-center gap-1"><FileText className="w-3 h-3" />{list.quote_number}</span>
            )}
            <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{list.date_created}</span>
            {list.is_delta && list.delta_summary && (
              <span className="text-blue-700 font-medium truncate">{list.delta_summary}</span>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          {canApprove && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs shrink-0"
              onClick={approveAndCapture}
              disabled={capturing}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {list?.status === 'approved' ? 'Capture Learnings' : 'Approve & Save'}
            </Button>
          )}
          <Button variant="outline" size="sm" className="gap-1.5 text-xs shrink-0" onClick={handlePrint}>
            <Printer className="w-3.5 h-3.5" /> Print
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5 text-xs shrink-0" onClick={exportCSV}>
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Button>
          <Button size="sm" className="gap-1.5 text-xs shrink-0" onClick={() => setEmailDialogOpen(true)}>
            <Mail className="w-3.5 h-3.5" /> Send
          </Button>
          {canDelete && (
            <Button
              variant="destructive"
              size="sm"
              className="gap-1.5 text-xs shrink-0"
              onClick={handleDeleteList}
              disabled={deleting}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
          )}
        </div>
      </div>

      <SendRoughMaterialsEmailDialog
        open={emailDialogOpen}
        onOpenChange={setEmailDialogOpen}
        list={list}
        items={items}
      />

      {/* Branded header */}
      <div className="px-6 py-4 border-b bg-white">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h1 className="text-lg font-bold text-gray-900 tracking-tight">TRI COAST HOME SERVICES</h1>
          </div>
          <div className="text-right text-xs text-gray-500">
            <p className="font-semibold text-sm text-gray-800">Rough Materials List</p>
            {list.date_created && <p>Date: {list.date_created}</p>}
          </div>
        </div>
        <div className="h-0.5 bg-orange-500 mb-3" />
        <div className="flex gap-8 text-xs">
          <div>
            <p className="uppercase tracking-wide text-gray-400 font-semibold text-[10px]">Customer</p>
            <p className="font-semibold text-gray-900">{list.customer_name}</p>
          </div>
          {list.quote_number && (
            <div>
              <p className="uppercase tracking-wide text-gray-400 font-semibold text-[10px]">Quote #</p>
              <p className="font-semibold text-gray-900">{list.quote_number}</p>
            </div>
          )}
          <div>
            <p className="uppercase tracking-wide text-gray-400 font-semibold text-[10px]">Total Items</p>
            <p className="font-semibold text-gray-900">{items.length}</p>
          </div>
        </div>
      </div>

      <RoughMaterialSummary list={list} items={items} validation={validation} priceChanges={priceChanges} />

      <div className="flex-1 overflow-auto p-4">
        <p className="text-xs text-muted-foreground mb-2">Click any cell to edit. Changes save automatically.</p>
        <div className="border rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-orange-500 text-xs text-white">
                <th className="text-left px-3 py-2 font-semibold w-8">#</th>
                <th className="text-left px-3 py-2 font-semibold">Description</th>
                <th className="text-left px-3 py-2 font-semibold">SKU</th>
                <th className="text-left px-3 py-2 font-semibold w-16">Conf.</th>
                <th className="text-right px-3 py-2 font-semibold w-16">Store</th>
                <th className="text-right px-3 py-2 font-semibold w-16">Shop</th>
                <th className="text-left px-3 py-2 font-semibold">Colour</th>
                <th className="text-left px-3 py-2 font-semibold w-16">Unit</th>
                <th className="text-right px-3 py-2 font-semibold w-20">Price</th>
                <th className="text-left px-3 py-2 font-semibold">Notes</th>
                <th className="w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((item, idx) => (
                <tr key={item.id} className="hover:bg-muted/20 group">
                  <td className="px-3 py-2 text-muted-foreground text-xs">{idx + 1}</td>
                  <td className="px-2 py-2">
                    <RoughMaterialNamePicker
                      value={item.description}
                      onTextChange={() => {}}
                      onPick={c => { saveField(item.id, 'description', c.name); if (c.sku) saveField(item.id, 'sku', c.sku); if (c.unit_price > 0) saveField(item.id, 'unit_price', c.unit_price); }}
                      onBlur={v => { if (v !== item.description) saveField(item.id, 'description', v); }}
                    />
                  </td>
                  <EditableCell value={item.sku} field="sku" onSave={(f, v) => saveField(item.id, f, v)} />
                  <td className="px-3 py-2">
                    <ConfidenceBadge item={item} />
                  </td>
                  <EditableCell value={item.store_qty} field="store_qty" onSave={(f, v) => saveField(item.id, f, v)} align="right" />
                  <EditableCell value={item.shop_qty} field="shop_qty" onSave={(f, v) => saveField(item.id, f, v)} align="right" />
                  <EditableCell value={item.colour} field="colour" onSave={(f, v) => saveField(item.id, f, v)} />
                  <EditableCell value={item.unit} field="unit" onSave={(f, v) => saveField(item.id, f, v)} />
                  <EditableCell value={item.unit_price} field="unit_price" onSave={(f, v) => saveField(item.id, f, v)} align="right" />
                  <EditableCell value={item.notes} field="notes" onSave={(f, v) => saveField(item.id, f, v)} />
                  <td className="px-2 py-2">
                    <button
                      onClick={() => deleteRow(item.id)}
                      className="opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-600 transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center gap-3 mt-2">
          <p className="text-xs text-muted-foreground">{items.length} items total</p>
          <Button variant="outline" size="sm" className="gap-1.5 text-xs h-7" onClick={addRow}>
            <Plus className="w-3 h-3" /> Add Row
          </Button>
        </div>
      </div>
    </div>
  );
}