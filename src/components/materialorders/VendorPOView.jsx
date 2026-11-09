import React, { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fetchAllVendors } from '@/lib/vendorList';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Building2, Printer, ChevronDown, ChevronUp, Loader2, Phone, Mail } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { toast } from 'sonner';

function VendorPOCard({ vendor, items, quote, printRef }) {
  const total = items.reduce((s, m) => s + ((m.unit_price || 0) * (m.quantity || 1)), 0);
  const [expanded, setExpanded] = useState(true);

  const handlePrint = () => {
    const rows = items.map((m, i) => `
      <tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'}">
        <td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee;font-weight:500">${m.material}</td>
        <td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;font-family:monospace;color:#555">${m.sku || '—'}</td>
        <td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;color:#555">${m.store || '—'}</td>
        <td style="padding:8px 12px;font-size:11px;color:#666;border-bottom:1px solid #eee">${m.description || ''}</td>
        <td style="padding:8px 12px;font-size:12px;text-align:center;border-bottom:1px solid #eee">${m.quantity || 1}<span style="font-size:10px;color:#888;margin-left:2px">${m.qty_unit || 'Each'}</span></td>
        <td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee;font-weight:600">${formatCurrency(m.unit_price)}</td>
        <td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee;font-weight:600">${formatCurrency((m.unit_price || 0) * (m.quantity || 1))}</td>
      </tr>
    `).join('');

    const html = `
      <html><head>
        <title>PO — ${vendor.name} — ${quote.quote_number}</title>
        <style>
          * { margin:0;padding:0;box-sizing:border-box; }
          body { font-family:-apple-system,sans-serif;color:#1a1a2e;padding:40px;font-size:12px; }
          table { width:100%;border-collapse:collapse;margin-bottom:16px; }
          th { background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px;font-weight:600; }
          @media print { body { padding:20px; } }
        </style>
      </head><body>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:3px solid #F26522;padding-bottom:16px">
          <div>
            <h1 style="font-size:22px;font-weight:800;color:#1B2A4A"><span style="color:#F26522">Tri Coast</span> Renovations</h1>
            <p style="font-size:11px;color:#888;margin-top:4px">Purchase Order — ${vendor.name}</p>
          </div>
          <div style="text-align:right">
            <p style="font-size:12px;font-weight:600">${quote.quote_number}</p>
            <p style="font-size:11px;color:#666">${quote.customer_name}</p>
            ${quote.customer_address ? `<p style="font-size:11px;color:#666">${quote.customer_address}</p>` : ''}
            ${quote.quote_date ? `<p style="font-size:11px;color:#888">${format(new Date(quote.quote_date), 'MMM d, yyyy')}</p>` : ''}
          </div>
        </div>
        <div style="margin-bottom:16px;padding:12px;background:#f8f9fa;border-radius:8px;border-left:4px solid #1B2A4A">
          <p style="font-size:11px;font-weight:700;color:#888;text-transform:uppercase;margin-bottom:6px">Vendor</p>
          <p style="font-size:13px;font-weight:700">${vendor.name}</p>
          ${vendor.contact_person ? `<p style="font-size:11px;color:#555">${vendor.contact_person}</p>` : ''}
          ${vendor.email ? `<p style="font-size:11px;color:#555">${vendor.email}</p>` : ''}
          ${vendor.phone ? `<p style="font-size:11px;color:#555">${vendor.phone}</p>` : ''}
          ${vendor.address ? `<p style="font-size:11px;color:#555">${vendor.address}</p>` : ''}
        </div>
        <table>
          <thead>
            <tr>
              <th>Material</th><th>SKU</th><th>Store</th><th>Description</th>
              <th style="text-align:center">Qty / Unit</th>
              <th style="text-align:right">Unit Price</th>
              <th style="text-align:right">Total</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td colspan="6" style="padding:10px 12px;font-weight:700;background:#1B2A4A;color:white;font-size:12px">Total</td>
              <td style="padding:10px 12px;text-align:right;font-weight:700;background:#1B2A4A;color:white;font-size:12px">${formatCurrency(total)}</td>
            </tr>
          </tfoot>
        </table>
      </body></html>
    `;
    const w = window.open('', '_blank');
    w.document.write(html);
    w.document.close();
    setTimeout(() => w.print(), 250);
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between p-4 bg-muted/30 border-b cursor-pointer" onClick={() => setExpanded(e => !e)}>
        <div className="flex items-center gap-3 flex-wrap">
        <Building2 className="w-4 h-4 text-primary shrink-0" />
        <div>
          <span className="font-semibold text-sm">{vendor.name}</span>
          {vendor.contact_person && <span className="text-xs text-muted-foreground ml-2">— {vendor.contact_person}</span>}
          <div className="flex items-center gap-3 mt-0.5">
            {vendor.phone && (
              <a href={`tel:${vendor.phone}`} onClick={e => e.stopPropagation()} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
                <Phone className="w-3 h-3" />{vendor.phone}
              </a>
            )}
            {vendor.email && (
              <a href={`mailto:${vendor.email}`} onClick={e => e.stopPropagation()} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
                <Mail className="w-3 h-3" />{vendor.email}
              </a>
            )}
          </div>
        </div>
        <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">{items.length} item{items.length !== 1 ? 's' : ''}</span>
        <span className="text-sm font-bold">{formatCurrency(total)}</span>
        </div>
        <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={handlePrint}>
            <Printer className="w-3.5 h-3.5" /> Print PO
          </Button>
          {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </div>

      {expanded && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/20">
                <th className="text-left px-4 py-2 font-medium text-xs text-muted-foreground">Material</th>
                <th className="text-left px-4 py-2 font-medium text-xs text-muted-foreground">SKU</th>
                <th className="text-center px-4 py-2 font-medium text-xs text-muted-foreground">Qty / Unit</th>
                <th className="text-right px-4 py-2 font-medium text-xs text-muted-foreground">Unit Price</th>
                <th className="text-right px-4 py-2 font-medium text-xs text-muted-foreground">Total</th>
                <th className="text-left px-4 py-2 font-medium text-xs text-muted-foreground">Description</th>
              </tr>
            </thead>
            <tbody>
              {items.map((m, i) => (
                <tr key={i} className="border-b last:border-0 hover:bg-muted/20">
                  <td className="px-4 py-2.5 font-medium">{m.material}</td>
                  <td className="px-4 py-2.5 text-muted-foreground font-mono text-xs">{m.sku || '—'}</td>
                  <td className="px-4 py-2.5 text-center">{m.quantity || 1}<span className="text-xs text-muted-foreground ml-1">{m.qty_unit || 'Each'}</span></td>
                  <td className="px-4 py-2.5 text-right">{formatCurrency(m.unit_price)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{formatCurrency((m.unit_price || 0) * (m.quantity || 1))}</td>
                  <td className="px-4 py-2.5 text-muted-foreground text-xs">{m.description || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export default function VendorPOView({ quote, materials }) {
  const queryClient = useQueryClient();

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: fetchAllVendors,
  });

  const [savingId, setSavingId] = useState(null);

  const handleVendorAssign = async (materialId, vendorId) => {
    setSavingId(materialId);
    const vendor = vendors.find(v => v.id === vendorId);
    await base44.entities.MaterialLineItem.update(materialId, {
      vendor_id: vendorId || null,
      vendor_name: vendor?.name || null,
    });
    queryClient.invalidateQueries({ queryKey: ['materialLines', quote.id] });
    setSavingId(null);
    toast.success('Vendor assigned');
  };

  const validMaterials = materials.filter(m => m.material);

  // Group materials by vendor
  const vendorGroups = {};
  const unassigned = [];

  validMaterials.forEach(m => {
    if (m.vendor_id) {
      if (!vendorGroups[m.vendor_id]) vendorGroups[m.vendor_id] = [];
      vendorGroups[m.vendor_id].push(m);
    } else {
      unassigned.push(m);
    }
  });

  return (
    <div className="space-y-6">
      {/* Assign vendors to each material */}
      <Card className="p-5">
        <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
          <Building2 className="w-4 h-4 text-primary" />
          Assign Vendors to Materials
        </h3>
        {validMaterials.length === 0 ? (
          <p className="text-sm text-muted-foreground">No materials on this quote.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">Material</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">SKU</th>
                  <th className="text-center px-3 py-2 text-xs font-medium text-muted-foreground">Qty</th>
                  <th className="text-right px-3 py-2 text-xs font-medium text-muted-foreground">Unit Price</th>
                  <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">Assign Vendor</th>
                </tr>
              </thead>
              <tbody>
                {validMaterials.map(m => (
                  <tr key={m.id} className="border-b last:border-0 hover:bg-muted/20">
                    <td className="px-3 py-2 font-medium">{m.material}</td>
                    <td className="px-3 py-2 text-muted-foreground font-mono text-xs">{m.sku || '—'}</td>
                    <td className="px-3 py-2 text-center">{m.quantity || 1}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(m.unit_price)}</td>
                    <td className="px-3 py-2">
                     <div className="flex items-center gap-2 flex-wrap">
                       <Select
                         value={m.vendor_id || ''}
                         onValueChange={val => handleVendorAssign(m.id, val || null)}
                       >
                         <SelectTrigger className="h-8 text-xs w-48">
                           <SelectValue placeholder="— No vendor —" />
                         </SelectTrigger>
                         <SelectContent>
                           <SelectItem value={null}>— No vendor —</SelectItem>
                           {vendors.map(v => (
                             <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>
                           ))}
                         </SelectContent>
                       </Select>
                       {savingId === m.id && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
                       {m.vendor_id && (() => {
                         const v = vendors.find(v => v.id === m.vendor_id);
                         if (!v) return null;
                         return (
                           <div className="flex items-center gap-2">
                             {v.phone && (
                               <a href={`tel:${v.phone}`} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
                                 <Phone className="w-3 h-3" />{v.phone}
                               </a>
                             )}
                             {v.email && (
                               <a href={`mailto:${v.email}`} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
                                 <Mail className="w-3 h-3" />{v.email}
                               </a>
                             )}
                           </div>
                         );
                       })()}
                     </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Vendor POs */}
      {Object.keys(vendorGroups).length > 0 && (
        <div>
          <h3 className="text-sm font-semibold mb-3 text-foreground">Purchase Orders by Vendor</h3>
          <div className="space-y-3">
            {Object.entries(vendorGroups).map(([vendorId, items]) => {
              const vendor = vendors.find(v => v.id === vendorId) || { name: 'Unknown Vendor', id: vendorId };
              return (
                <VendorPOCard key={vendorId} vendor={vendor} items={items} quote={quote} />
              );
            })}
          </div>
        </div>
      )}

      {unassigned.length > 0 && Object.keys(vendorGroups).length > 0 && (
        <Card className="p-4 border-dashed">
          <p className="text-xs text-muted-foreground font-medium mb-1">
            {unassigned.length} item{unassigned.length !== 1 ? 's' : ''} not assigned to a vendor:
          </p>
          <p className="text-sm text-muted-foreground">{unassigned.map(m => m.material).join(', ')}</p>
        </Card>
      )}
    </div>
  );
}