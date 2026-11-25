import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Plus, Save, Upload, Search, Table2 } from 'lucide-react';
import { toast } from 'sonner';
import { parseRoughMaterialWorkbook } from '@/lib/parseRoughMaterialXlsx';
import ReferenceRow from './ReferenceRow';

const COMPARED_FIELDS = ['name', 'sku', 'section', 'unit', 'unit_price', 'colour', 'notes', 'sort_order'];

const toPayload = (row, email) => ({
  name: String(row.name || '').trim(),
  sku: String(row.sku || '').trim(),
  section: String(row.section || '').trim(),
  unit: String(row.unit || '').trim(),
  unit_price: Number(row.unit_price) || 0,
  colour: String(row.colour || '').trim(),
  notes: String(row.notes || '').trim(),
  sort_order: Number(row.sort_order) || 0,
  is_active: true,
  updated_by_email: email || '',
});

/**
 * The live rough material reference table: imported once from the approved
 * workbook, then edited here. The RM Agent, the item picker and the generated
 * list order all read this table.
 */
export default function RoughMaterialReferenceTable({ open, onClose }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  const { data: saved = [], isLoading } = useQuery({
    queryKey: ['roughMaterialReference'],
    queryFn: () => base44.entities.RoughMaterialReference.list('sort_order', 500),
    enabled: open,
  });

  useEffect(() => { if (open) { setRows(null); setSearch(''); } }, [open]);
  useEffect(() => {
    if (open && !isLoading) setRows(prev => prev ?? saved.map(r => ({ ...r })));
  }, [open, isLoading, saved]);

  const visible = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (rows || [])
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => !s || `${row.name || ''} ${row.sku || ''} ${row.section || ''} ${row.notes || ''}`.toLowerCase().includes(s));
  }, [rows, search]);

  const update = (index, key, value) =>
    setRows(prev => (prev || []).map((r, i) => (i === index ? { ...r, [key]: value } : r)));

  const addRow = () => setRows(prev => {
    const list = prev || [];
    const nextOrder = list.reduce((max, r) => Math.max(max, Number(r.sort_order) || 0), -1) + 1;
    return [...list, {
      name: '', sku: '', section: '', unit: '', unit_price: 0, colour: '', notes: '',
      sort_order: nextOrder, is_active: true, source: 'Manual',
    }];
  });

  const removeRow = (index) => setRows(prev => (prev || []).filter((_, i) => i !== index));

  // Import merges the workbook into the table by SKU + item name: rows already
  // there are updated in place, new ones are appended, and anything added by hand
  // stays put.
  const importFile = async (file) => {
    if (!file) return;
    try {
      const parsed = parseRoughMaterialWorkbook(await file.arrayBuffer());
      if (!parsed.rows.length) {
        toast.error('No material rows were found in that file');
        return;
      }
      setRows(prev => {
        const list = [...(prev || [])];
        const byKey = new Map(list.map((r, i) => [
          `${String(r.sku || '').trim().toLowerCase()}|${String(r.name || '').trim().toLowerCase()}`,
          i,
        ]));
        let nextOrder = list.reduce((max, r) => Math.max(max, Number(r.sort_order) || 0), -1) + 1;
        for (const incoming of parsed.rows) {
          const key = `${incoming.sku.toLowerCase()}|${incoming.name.toLowerCase()}`;
          const hit = byKey.get(key);
          if (hit !== undefined) {
            list[hit] = {
              ...list[hit],
              ...incoming,
              sort_order: list[hit].sort_order,
              source: list[hit].id ? list[hit].source : 'Import',
              imported_from: file.name,
            };
          } else {
            list.push({ ...incoming, sort_order: nextOrder++, imported_from: file.name });
          }
        }
        return list;
      });
      toast.success(`Imported ${parsed.rows.length} rows from ${file.name}. Review them, then save.`);
    } catch (e) {
      toast.error(e?.message || 'That file could not be read');
    }
  };

  const save = async () => {
    const list = rows || [];
    if (list.some(r => !String(r.name || '').trim())) {
      toast.error('Every row needs an item description');
      return;
    }
    setSaving(true);
    try {
      const before = new Map(saved.map(r => [r.id, r]));
      const keptIds = new Set(list.filter(r => r.id).map(r => r.id));
      const creates = list.filter(r => !r.id).map(r => toPayload(r, user?.email));
      const updates = list
        .filter(r => r.id)
        .filter(r => {
          const original = before.get(r.id);
          return original && COMPARED_FIELDS.some(f => String(original[f] ?? '') !== String(r[f] ?? ''));
        })
        .map(r => ({ id: r.id, ...toPayload(r, user?.email) }));
      const removals = saved.filter(r => !keptIds.has(r.id)).map(r => r.id);

      if (creates.length) await base44.entities.RoughMaterialReference.bulkCreate(creates);
      if (updates.length) await base44.entities.RoughMaterialReference.bulkUpdate(updates);
      for (const id of removals) await base44.entities.RoughMaterialReference.delete(id);

      queryClient.invalidateQueries({ queryKey: ['roughMaterialReference'] });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialCatalog'] });
      setRows(null);
      toast.success('Reference table saved');
    } catch (e) {
      toast.error(e?.message || 'The reference table could not be saved');
    } finally {
      setSaving(false);
    }
  };

  const count = (rows || []).length;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-6xl max-h-[90dvh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Table2 className="w-5 h-5 text-amber-600" />
            Rough Material Reference
            <span className="text-sm font-normal text-muted-foreground">{count} rows</span>
          </DialogTitle>
          <p className="text-xs text-muted-foreground text-left">
            The RM Agent, the item picker and the list order all read this table. Import the approved workbook once, then edit it here.
          </p>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search item, SKU, section…"
              className="h-8 text-xs pl-7 w-64"
            />
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={e => { importFile(e.target.files?.[0]); e.target.value = ''; }}
          />
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => fileRef.current?.click()}>
            <Upload className="w-3.5 h-3.5" /> Import XLS
          </Button>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={addRow}>
            <Plus className="w-3.5 h-3.5" /> Add row
          </Button>
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={save} disabled={saving || !rows}>
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save changes
            </Button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto rounded-lg border">
          {isLoading || rows === null ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : visible.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              {count === 0 ? 'No reference rows yet. Import the approved workbook or add a row.' : 'No rows match that search.'}
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-muted/40 sticky top-0 z-10">
                <tr>
                  <th className="text-left font-medium text-muted-foreground px-1 py-2 w-28">Section</th>
                  <th className="text-left font-medium text-muted-foreground px-1 py-2">Item</th>
                  <th className="text-left font-medium text-muted-foreground px-1 py-2 w-32">SKU</th>
                  <th className="text-left font-medium text-muted-foreground px-1 py-2 w-20">Unit</th>
                  <th className="text-right font-medium text-muted-foreground px-1 py-2 w-24">Price</th>
                  <th className="text-left font-medium text-muted-foreground px-1 py-2 w-24">Colour</th>
                  <th className="text-left font-medium text-muted-foreground px-1 py-2">Notes</th>
                  <th className="w-10"></th>
                </tr>
              </thead>
              <tbody>
                {visible.map(({ row, index }) => (
                  <ReferenceRow
                    key={row.id || `new-${index}`}
                    row={row}
                    onChange={(key, value) => update(index, key, value)}
                    onRemove={() => removeRow(index)}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}