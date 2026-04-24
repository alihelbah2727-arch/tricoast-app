import React, { useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ArrowLeft, Printer, Package } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';

export default function MaterialOrder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const printRef = useRef(null);

  const { data: quotes = [] } = useQuery({
    queryKey: ['quote', id],
    queryFn: () => base44.entities.Quote.filter({ id }),
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['materialLines', id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: id }),
  });

  const quote = quotes[0];
  const validMaterials = materials.filter(m => m.material);

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
      <html>
        <head>
          <title>Material Order - ${quote?.quote_number || ''}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: 'Inter', -apple-system, sans-serif; color: #1a1a2e; padding: 40px; font-size: 12px; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 30px; border-bottom: 3px solid #F26522; padding-bottom: 20px; }
            h1 { font-size: 22px; font-weight: 800; color: #1B2A4A; }
            h1 span { color: #F26522; }
            h2 { font-size: 16px; color: #1B2A4A; font-weight: 700; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
            th { background: #1B2A4A; color: white; text-align: left; padding: 8px 12px; font-size: 11px; font-weight: 600; }
            td { padding: 8px 12px; border-bottom: 1px solid #eee; font-size: 12px; }
            tr:nth-child(even) { background: #f8f9fa; }
            .info { font-size: 11px; color: #666; margin-bottom: 4px; }
            @media print { body { padding: 20px; } }
          </style>
        </head>
        <body>${content.innerHTML}</body>
      </html>
    `);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 250);
  };

  if (!quote) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(`/quote/${id}`)}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10">
              <Package className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Material Order</h1>
              <p className="text-sm text-muted-foreground">{quote.quote_number} — {quote.customer_name}</p>
            </div>
          </div>
        </div>
        <Button onClick={handlePrint} className="gap-2">
          <Printer className="w-4 h-4" /> Print / PDF
        </Button>
      </div>

      <Card className="p-8" ref={printRef}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', borderBottom: '3px solid #F26522', paddingBottom: '16px' }}>
          <div>
            <h1 style={{ fontSize: '22px', fontWeight: '800', color: '#1B2A4A' }}>
              <span style={{ color: '#F26522' }}>Tri Coast</span> Renovations
            </h1>
            <p style={{ fontSize: '11px', color: '#888', marginTop: '4px' }}>Material Order</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <p style={{ fontSize: '12px', fontWeight: '600' }}>{quote.quote_number}</p>
            <p style={{ fontSize: '11px', color: '#666' }}>{quote.customer_name}</p>
            <p style={{ fontSize: '11px', color: '#888' }}>{quote.quote_date ? format(new Date(quote.quote_date), 'MMM d, yyyy') : ''}</p>
          </div>
        </div>

        {validMaterials.length === 0 ? (
          <p className="text-center text-muted-foreground py-12">No materials on this quote</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Material</th>
                <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>SKU</th>
                <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Description</th>
                <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Qty</th>
                <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Unit Price</th>
              </tr>
            </thead>
            <tbody>
              {validMaterials.map((m, i) => (
                <tr key={i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                  <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee', fontWeight: '500' }}>{m.material}</td>
                  <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee', fontFamily: 'monospace' }}>{m.sku}</td>
                  <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{m.description}</td>
                  <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>{m.quantity}</td>
                  <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee' }}>{formatCurrency(m.unit_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}