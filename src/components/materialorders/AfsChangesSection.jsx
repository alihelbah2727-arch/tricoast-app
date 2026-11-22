import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { GitBranch, ExternalLink, Send, Printer, ChevronDown } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { useToast } from '@/components/ui/use-toast';
import usePersistentToggle from '@/lib/usePersistentToggle';

// Builds a clean, print-ready HTML document for the AFS material changes and
// opens it in a new window so the browser print dialog prints only the change
// details (not the surrounding PO page).
function printAfsChanges(rows, addons, netTotal) {
  const now = new Date().toLocaleString();
  const addonLabels = addons.map((a) => a.quote_number || 'Add-on').join(', ');
  const body = rows.map((r) => {
    const ct = CHANGE_TYPES[r.type] || CHANGE_TYPES.adjusted;
    return `<tr>
      <td>${ct.label}</td>
      <td>${(r.material || '—').replace(/</g, '<')}</td>
      <td>${(r.sku || '—').replace(/</g, '<')}</td>
      <td>${(r.description || '—').replace(/</g, '<')}</td>
      <td style="text-align:center">${r.qty}</td>
      <td style="text-align:right">${r.original > 0 ? formatCurrency(r.original) : '—'}</td>
      <td style="text-align:right">${r.type === 'removed' ? '—' : formatCurrency(r.newPrice)}</td>
      <td>${(r.addonNumber || 'Add-on').replace(/</g, '<')}</td>
      <td style="text-align:right; font-weight:600; color:${r.amount >= 0 ? '#047857' : '#b91c1c'}">${r.amount >= 0 ? '+' : '-'}${formatCurrency(Math.abs(r.amount))}</td>
    </tr>`;
  }).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>AFS Material Changes</title>
    <style>
      body { font-family: Arial, Helvetica, sans-serif; color: #1f2937; padding: 32px; }
      h1 { font-size: 18px; margin: 0 0 4px; }
      .meta { font-size: 12px; color: #6b7280; margin-bottom: 20px; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; }
      th { text-align: left; font-weight: 600; color: #6b7280; border-bottom: 1px solid #e5e7eb; padding: 8px 10px; }
      td { border-bottom: 1px solid #f3f4f6; padding: 8px 10px; }
      .net { margin-top: 16px; text-align: right; font-size: 14px; }
      .net b { font-size: 16px; color: ${netTotal >= 0 ? '#047857' : '#b91c1c'}; }
    </style>
  </head><body>
    <h1>AFS Material Changes</h1>
    <div class="meta">Add-on${addons.length !== 1 ? 's' : ''}: ${addonLabels} · Printed ${now}</div>
    <table><thead><tr>
      <th>Type</th><th>Material</th><th>SKU</th><th>Description</th><th style="text-align:center">Qty</th>
      <th style="text-align:right">Original</th><th style="text-align:right">New AFS</th><th>Add-on</th><th style="text-align:right">Diff</th>
    </tr></thead><tbody>${body}</tbody></table>
    <div class="net">Net AFS total: <b>${netTotal >= 0 ? '+' : '-'}${formatCurrency(Math.abs(netTotal))}</b></div>
  </body></html>`;
  const w = window.open('', '_blank', 'width=900,height=700');
  if (!w) return;
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
}
import AfsInlineEdit from '@/components/materialorders/AfsInlineEdit';
import AfsContractNotesPreview from '@/components/materialorders/AfsContractNotesPreview';

// Recomputes the customer-facing AFS adjustment amount (the ServiceLineItem
// total_price / "Diff" column) from the edited qty + new AFS price so the PO
// and net total stay in sync with the inline edit.
function computeAmount(type, newPrice, original, qty) {
  const q = Number(qty) || 0;
  if (type === 'added') return (Number(newPrice) || 0) * q;
  if (type === 'removed') return -((Number(original) || 0) * q);
  return ((Number(newPrice) || 0) - (Number(original) || 0)) * q;
}

// Surfaces the AFS material changes for a job inside the Material Order page.
// AFS adjustments live as ServiceLineItems (category 'AFS Adjustment') on the
// AFS add-on child quote; the full original→new pricing for each changed line
// is mirrored on that same add-on as archived MaterialLineItems (source
// 'AFS Archive'). We join the two so purchasing sees exactly which fields
// changed — Material, SKU, Qty, Original price, New AFS price, and the diff.
const CHANGE_TYPES = {
  added: { label: 'Added', cls: 'bg-emerald-100 text-emerald-700' },
  adjusted: { label: 'Price Change', cls: 'bg-blue-100 text-blue-700' },
  removed: { label: 'Removed', cls: 'bg-red-100 text-red-700' },
};

function parseChange(line) {
  // line_item_name patterns (from createAfsAddon):
  //   "Added after signing — {material}"
  //   "AFS price adjustment — {material}"
  //   "Removed after signing — {material}"
  const name = line.line_item_name || '';
  let type = 'adjusted';
  if (/^Added after signing/i.test(name)) type = 'added';
  else if (/^Removed after signing/i.test(name)) type = 'removed';
  const material = name.split('—').slice(1).join('—').trim() || name;
  // description carries "(SKU: {sku})"
  const skuMatch = (line.description || '').match(/SKU:\s*([^)\n]+)/i);
  const sku = skuMatch ? skuMatch[1].trim() : '';
  return { type, material, sku };
}

export default function AfsChangesSection({ quoteId, onSendAfsPO }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  // Collapsed by default: the counts, net total and actions stay visible, the
  // per-line table only opens when purchasing needs to review or edit it.
  // The user's last choice is remembered.
  const [open, setOpen] = usePersistentToggle('material-order-afs-changes', false);

  const { data: addons = [] } = useQuery({
    queryKey: ['afs-addons-for-material-order', quoteId],
    queryFn: async () => {
      const children = await base44.entities.Quote.filter({ parent_quote_id: quoteId });
      return (children || []).filter((q) => q.renovation_type === 'AFS Add-on' && !q.is_deleted);
    },
    enabled: !!quoteId,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  const addonIds = addons.map((a) => a.id);

  const { data: detailByAddon = {} } = useQuery({
    queryKey: ['afs-detail-for-material-order', addonIds],
    queryFn: async () => {
      const map = {};
      await Promise.all(addonIds.map(async (aid) => {
        const [services, materials] = await Promise.all([
          base44.entities.ServiceLineItem.filter({ quote_id: aid }),
          base44.entities.MaterialLineItem.filter({ quote_id: aid }),
        ]);
        const adjustments = (services || []).filter((s) => s.category === 'AFS Adjustment');
        const serviceAdjustments = (services || []).filter((s) => s.category === 'AFS Service Adjustment');
        const archives = (materials || []).filter((m) => m.source === 'AFS Archive');
        map[aid] = { adjustments, serviceAdjustments, archives };
      }));
      return map;
    },
    enabled: addonIds.length > 0,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });

  if (addons.length === 0) return null;

  // Persist an inline edit on one AFS change row. Updates the archived
  // MaterialLineItem (sku / quantity / price_per_unit_sold — the source of
  // truth for the table) and re-syncs the AFS adjustment ServiceLineItem
  // total_price so the Diff, net total, and outgoing PO all reflect the edit.
  const saveRow = async (row, patch) => {
    if (!row.archiveId) {
      toast({ title: 'Cannot edit', description: 'This change has no archived material record.', variant: 'destructive' });
      return;
    }
    const archiveUpdate = {};
    if ('sku' in patch) archiveUpdate.sku = patch.sku;
    if ('description' in patch) archiveUpdate.description = patch.description;
    if ('quantity' in patch) archiveUpdate.quantity = patch.quantity;
    if ('price_per_unit_sold' in patch) archiveUpdate.price_per_unit_sold = patch.price_per_unit_sold;

    const qty = 'quantity' in patch ? patch.quantity : row.qty;
    const newPrice = 'price_per_unit_sold' in patch ? patch.price_per_unit_sold : row.newPrice;
    const newAmount = computeAmount(row.type, newPrice, row.original, qty);

    try {
      await Promise.all([
        base44.entities.MaterialLineItem.update(row.archiveId, archiveUpdate),
        base44.entities.ServiceLineItem.update(row.id, { total_price: newAmount }),
      ]);
      await queryClient.invalidateQueries(['afs-detail-for-material-order']);
      toast({ title: 'AFS change updated' });
    } catch (err) {
      toast({ title: 'Update failed', description: err?.message || 'Could not save the change.', variant: 'destructive' });
    }
  };

  const rows = [];
  const allServiceAdjustments = [];
  addons.forEach((a) => {
    const { adjustments = [], serviceAdjustments = [], archives = [] } = detailByAddon[a.id] || {};
    allServiceAdjustments.push(...serviceAdjustments);

    // Match each AFS adjustment to its archived material line. A single quote
    // can carry several products that share a material name (e.g. different
    // grab-bar models, each with its own SKU), so we join on NAME + SKU first.
    // Joining on name alone collapses them into one key and makes distinct
    // rows render identical Original / New AFS / SKU values — which is what
    // makes the table look "duplicated".
    const archiveByNameSku = {};
    const archiveByName = {};
    const place = (bucket, key, m) => {
      const prev = bucket[key];
      // When several archives share a key, prefer one with a positive AFS
      // sold price (an actual edit) over a zero-price baseline line.
      if (!prev) { bucket[key] = m; return; }
      const candHasPrice = Number(m.price_per_unit_sold || 0) > 0;
      const prevHasPrice = Number(prev.price_per_unit_sold || 0) > 0;
      if (candHasPrice && !prevHasPrice) bucket[key] = m;
    };
    archives.forEach((m) => {
      const name = (m.material || '').trim().toLowerCase();
      if (!name) return;
      const sku = (m.sku || '').trim().toLowerCase();
      if (sku) place(archiveByNameSku, `${name}|${sku}`, m);
      place(archiveByName, name, m);
    });

    adjustments.forEach((s) => {
      const { type, material, sku } = parseChange(s);
      const nameKey = material.trim().toLowerCase();
      const skuKey = (sku || '').trim().toLowerCase();
      let archive = skuKey ? (archiveByNameSku[`${nameKey}|${skuKey}`] || null) : null;
      if (!archive) {
        // Name-only fallback: among same-name archives, pick the one whose AFS
        // price matches the adjustment's approved unit price, else a positive one.
        const sameName = archives.filter((m) => (m.material || '').trim().toLowerCase() === nameKey);
        if (sameName.length === 1) {
          archive = sameName[0];
        } else if (sameName.length > 1) {
          const approved = Number(s.approved_unit_price || 0);
          archive = sameName.find((m) => approved > 0 && Number(m.price_per_unit_sold || 0) === approved)
            || sameName.find((m) => Number(m.price_per_unit_sold || 0) > 0)
            || sameName[0];
        } else {
          archive = archiveByName[nameKey] || null;
        }
      }
      const original = archive
        ? Number(archive.retail) > 0 ? Number(archive.retail) : Number(archive.total_allowance || 0)
        : (type === 'removed' ? Math.abs(Number(s.total_price || s.unit_price || 0)) : 0);
      const newPrice = archive ? Number(archive.price_per_unit_sold || 0) : 0;
      const qty = archive ? Number(archive.quantity || 1) : 1;
      rows.push({
        id: s.id,
        archiveId: archive ? archive.id : null,
        addonId: a.id,
        addonNumber: a.quote_number,
        type,
        material,
        // Archive is the editable source of truth; fall back to the SKU parsed
        // from the service description for older rows without an archive.
        sku: (archive && archive.sku) || sku || '',
        // The archived MaterialLineItem holds the latest configured description
        // (the configurator writes the updated description there). Fall back to
        // the service description only for older rows without an archive.
        description: (archive && archive.description) || (s.description || '').replace(/^Added after signing — .* \|\| /, '').replace(/^Charge — .* \|\| /, '').replace(/^Credit — .* \|\| /, '').replace(/^Removed after signing — .* \|\| /, '') || '',
        qty,
        original,
        newPrice,
        amount: Number(s.total_price || s.unit_price || 0),
      });
    });
  });

  if (rows.length === 0) return null;

  const netTotal = rows.reduce((sum, r) => sum + r.amount, 0);
  const typeCounts = {
    added: rows.filter((r) => r.type === 'added').length,
    adjusted: rows.filter((r) => r.type === 'adjusted').length,
    removed: rows.filter((r) => r.type === 'removed').length,
  };
  // Only materials with a positive AFS charge are actionable PO line items
  // (removed items show negative/$0 and don't belong on an outgoing order).
  const poRows = rows.filter((r) => r.amount > 0);

  return (
    <Card className="px-3 py-2.5 mb-3 border-amber-200 bg-amber-50/40">
      <div className="flex items-center justify-between">
        <button onClick={() => setOpen((v) => !v)} className="flex items-center gap-2 text-left">
          <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? '' : '-rotate-90'}`} />
          <div className="p-1.5 rounded-md bg-amber-100">
            <GitBranch className="w-4 h-4 text-amber-700" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">AFS Material Changes</h3>
            <p className="text-xs text-muted-foreground">
              Added: <span className="font-semibold text-emerald-700">{typeCounts.added}</span>
              {' · '}Changed: <span className="font-semibold text-blue-700">{typeCounts.adjusted}</span>
              {' · '}Removed: <span className="font-semibold text-red-700">{typeCounts.removed}</span>
              {' · '}{addons.length} add-on{addons.length !== 1 ? 's' : ''} · {open ? 'hide lines' : 'show lines'}
            </p>
          </div>
        </button>
        <div className="text-right flex items-end gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Net AFS total</div>
            <div className={`text-sm font-semibold ${netTotal >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              {netTotal >= 0 ? '+' : '-'}{formatCurrency(Math.abs(netTotal))}
            </div>
          </div>
          <button
            onClick={() => printAfsChanges(rows, addons, netTotal)}
            className="inline-flex items-center gap-1.5 text-xs font-medium border border-input bg-transparent hover:bg-accent hover:text-accent-foreground rounded-md px-3 py-1.5 print-hide"
            title="Print AFS material changes"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          {onSendAfsPO && poRows.length > 0 && (
            <button
              onClick={() => onSendAfsPO(poRows)}
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 rounded-md px-3 py-1.5 shadow-sm"
            >
              <Send className="w-3.5 h-3.5" /> Send AFS PO
            </button>
          )}
        </div>
      </div>

      <div className={open ? 'overflow-x-auto' : 'hidden'}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-muted-foreground border-b">
              <th className="text-left font-medium py-1.5 pr-3">Type</th>
              <th className="text-left font-medium py-1.5 pr-3">Material</th>
              <th className="text-left font-medium py-1.5 pr-3">SKU</th>
              <th className="text-left font-medium py-1.5 pr-3">Description</th>
              <th className="text-center font-medium py-1.5 pr-3">Qty</th>
              <th className="text-right font-medium py-1.5 pr-3">Original</th>
              <th className="text-right font-medium py-1.5 pr-3">New AFS</th>
              <th className="text-right font-medium py-1.5 pr-3">Add-on</th>
              <th className="text-right font-medium py-1.5 pr-3">Diff</th>
              <th className="text-center font-medium py-1.5">Send</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const ct = CHANGE_TYPES[r.type] || CHANGE_TYPES.adjusted;
              return (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="py-1.5 pr-3">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${ct.cls}`}>{ct.label}</span>
                  </td>
                  <td className="py-1.5 pr-3 text-foreground font-medium">{r.material || '—'}</td>
                  <td className="py-1.5 pr-3 text-muted-foreground">
                    <AfsInlineEdit
                      value={r.sku}
                      type="text"
                      placeholder="—"
                      disabled={!r.archiveId}
                      inputClassName="w-28 font-mono"
                      displayClassName="font-mono"
                      onCommit={(v) => saveRow(r, { sku: v })}
                    />
                  </td>
                  <td className="py-1.5 pr-3 text-muted-foreground max-w-[220px]">
                    <div className="text-xs leading-snug line-clamp-2" title={r.description || ''}>
                      {r.description || '—'}
                    </div>
                  </td>
                  <td className="py-1.5 pr-3 text-center">
                    <AfsInlineEdit
                      value={r.qty}
                      type="number"
                      disabled={!r.archiveId}
                      inputClassName="w-14 text-center"
                      format={(v) => (v == null ? '' : String(v))}
                      onCommit={(v) => saveRow(r, { quantity: v })}
                    />
                  </td>
                  <td className="py-1.5 pr-3 text-right text-muted-foreground">{r.original > 0 ? formatCurrency(r.original) : '—'}</td>
                  <td className="py-1.5 pr-3 text-right text-foreground">
                    {r.type === 'removed' ? (
                      '—'
                    ) : (
                      <AfsInlineEdit
                        value={r.newPrice}
                        type="number"
                        disabled={!r.archiveId}
                        inputClassName="w-24 text-right"
                        format={formatCurrency}
                        onCommit={(v) => saveRow(r, { price_per_unit_sold: v })}
                      />
                    )}
                  </td>
                  <td className="py-1.5 pr-3 text-right">
                    <Link to={`/quote/${r.addonId}`} className="inline-flex items-center gap-1 text-primary hover:underline whitespace-nowrap">
                      {r.addonNumber || 'Add-on'} <ExternalLink className="w-3 h-3" />
                    </Link>
                  </td>
                  <td className={`py-1.5 text-right font-semibold ${r.amount >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                    {r.amount >= 0 ? '+' : '-'}{formatCurrency(Math.abs(r.amount))}
                  </td>
                  <td className="py-1.5 text-center">
                    {onSendAfsPO && r.amount > 0 ? (
                      <button
                        onClick={() => onSendAfsPO([r])}
                        title={`Send PO for ${r.material || 'this item'}`}
                        className="inline-flex items-center justify-center w-7 h-7 rounded-md text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className={open ? '' : 'hidden'}>
        <AfsContractNotesPreview rows={rows} serviceLines={allServiceAdjustments} />
      </div>
    </Card>
  );
}