import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { formatCurrency } from '@/lib/quoteUtils';

// Renders the before/after "what changed" comparison for an AFS add-on quote.
// Mirrors the afsMaterialChangeBlock logic in contractUtils.js so the inline
// QuotePreview accordion preview matches the printed contract: each AFS
// Adjustment service line becomes a card showing only the fields that actually
// changed (Material, SKU, Description, Price).
export default function AfsMaterialChangesSection({ quote, services }) {
  const [open, setOpen] = useState(true);

  if (!quote || quote.renovation_type !== 'AFS Add-on') return null;

  const isAfsAdjustment = (s) => s.category === 'AFS Adjustment' || s.service_type === 'AFS Adjustment';
  const changeLines = (services || []).filter(isAfsAdjustment);
  if (changeLines.length === 0) return null;

  const isAfs = true;
  const fmtLineAmt = (v) => {
    const n = Number(v || 0);
    if (isAfs && n < 0) return `($${Math.abs(n).toFixed(2)})`;
    return formatCurrency(n);
  };

  const renderCard = (s) => {
    const lineName = s.line_item_name || '';
    const isAdded = /^Added after signing/.test(lineName);
    const isRemoved = /^Removed after signing/.test(lineName);
    const changeType = isAdded ? 'Added after signing' : isRemoved ? 'Removed after signing' : 'Price adjustment';
    const origMaterial = s.afs_original_material || '';
    const newMaterial = s.afs_new_material || '';
    const origSku = s.afs_original_sku || '';
    const newSku = s.afs_new_sku || '';
    const origDesc = s.afs_original_description || '';
    const newDesc = s.afs_new_description || '';
    const displayName = newMaterial || origMaterial || lineName.replace(/^(Price adjustment|Added after signing|Removed after signing)\s*—\s*/, '');

    const lineAmt = Number(s.total_price != null ? s.total_price : (s.unit_price || 0));
    const hasNew = typeof s.approved_unit_price === 'number' && (s.approved_unit_price !== 0 || isRemoved);
    const newPrice = hasNew ? Number(s.approved_unit_price) : null;
    const originalPrice = hasNew ? (newPrice - Number(s.unit_price || 0)) : null;
    const amtStr = isAfs && lineAmt < 0 ? `($${Math.abs(lineAmt).toFixed(2)})` : formatCurrency(lineAmt);

    const norm = (v) => String(v == null ? '' : v).trim();
    const rows = [];
    const addRow = (field, oldV, newV) => {
      const o = norm(oldV), n = norm(newV);
      if (o === n) return; // unchanged field — leave out of the comparison
      rows.push({ field, oldVal: o, newVal: n });
    };
    addRow('Material', origMaterial, newMaterial);
    addRow('SKU', origSku, newSku);
    addRow('Description', origDesc, newDesc);
    addRow('Price', originalPrice != null ? formatCurrency(originalPrice) : '', newPrice != null ? formatCurrency(newPrice) : '');

    return (
      <div key={s.id || lineName} style={{ border: '1px solid #cbd5e1', borderRadius: '8px', marginBottom: '12px', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#4a5568', color: '#fff', fontSize: '12px' }}>
          <span style={{ fontWeight: 700 }}>{changeType} — {displayName}</span>
          <span style={{ fontWeight: 700 }}>Amount: {amtStr}</span>
        </div>
        {rows.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
            <thead>
              <tr style={{ background: '#f1f5f9' }}>
                <th style={{ border: '1px solid #e2e8f0', padding: '6px 8px', textAlign: 'left', width: '90px' }}>Field</th>
                <th style={{ border: '1px solid #e2e8f0', padding: '6px 8px', textAlign: 'left' }}>Original</th>
                <th style={{ border: '1px solid #e2e8f0', padding: '6px 8px', textAlign: 'left' }}>New</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td style={{ border: '1px solid #e2e8f0', padding: '6px 8px', fontWeight: 600 }}>{r.field}</td>
                  <td style={{ border: '1px solid #e2e8f0', padding: '6px 8px' }}>{r.oldVal || '—'}</td>
                  <td style={{ border: '1px solid #e2e8f0', padding: '6px 8px' }}>{r.newVal || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  };

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button className="w-full flex items-center justify-between py-3 px-4 bg-muted/50 rounded-lg hover:bg-muted transition-colors mb-4">
          <span style={{ fontSize: '14px', fontWeight: '700', color: '#1B2A4A' }}>Material Changes / Add-ons</span>
          <ChevronDown className="w-4 h-4 transition-transform" style={{ transform: open ? 'rotate(0deg)' : 'rotate(-90deg)' }} />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div style={{ marginBottom: '24px' }}>
          {changeLines.map(renderCard)}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}