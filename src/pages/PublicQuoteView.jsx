import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { formatCurrency, CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { Loader2 } from 'lucide-react';

const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';

export default function PublicQuoteView() {
  const { id } = useParams();
  const [quote, setQuote] = useState(null);
  const [services, setServices] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const appId = import.meta.env.VITE_BASE44_APP_ID;
    fetch(`/api/functions/prod/${appId}/getPublicQuoteData`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quote_id: id }),
    })
      .then(r => r.json())
      .then(data => {
        setQuote(data.quote || null);
        setServices(data.services || []);
        setMaterials(data.materials || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
    </div>
  );

  if (!quote) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-gray-500">Quote not found.</p>
    </div>
  );

  const validServices = services.filter(s => s.line_item_name && !s.is_optional);
  const validMaterials = materials.filter(m => m.material);
  const grouped = {};
  validServices.forEach(s => {
    const key = s.service_type || s.category;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(s);
  });

  const freshSubtotal = quote.subtotal || 0;
  const freshTotal = quote.total || 0;
  const freshMonthly = quote.monthly_loan_estimate || 0;
  const quoteDate = quote.quote_date ? format(new Date(quote.quote_date), 'MMMM d, yyyy') : '';

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4">
      <div className="max-w-3xl mx-auto bg-white rounded-xl shadow-lg overflow-hidden">
        {/* Header */}
        <div style={{ borderBottom: '3px solid #F26522', padding: '24px 32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <img
              src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png"
              alt="Tri Coast Renovations"
              style={{ height: '50px' }}
            />
            <div style={{ fontSize: '11px', color: '#F26522', fontWeight: '700', marginTop: '4px' }}>The Home Depot's Trusted National Renovator</div>
            <div style={{ fontSize: '11px', color: '#555' }}>1-888-510-RENO (7366)</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '18px', fontWeight: '800', color: '#1B2A4A' }}>QUOTATION</div>
            <div style={{ fontSize: '13px', color: '#555' }}>{quote.quote_number}</div>
            <div style={{ fontSize: '12px', color: '#888' }}>{quoteDate}</div>
          </div>
        </div>

        <div style={{ padding: '24px 32px' }}>
          {/* Customer & Consultant */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '24px' }}>
            <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '14px' }}>
              <div style={{ fontSize: '10px', textTransform: 'uppercase', color: '#999', fontWeight: '700', marginBottom: '6px' }}>Customer</div>
              <div style={{ fontWeight: '700', fontSize: '13px' }}>{quote.customer_name}</div>
              {quote.customer_address && <div style={{ fontSize: '12px', color: '#555', marginTop: '2px' }}>{quote.customer_address}</div>}
              {quote.customer_email && <div style={{ fontSize: '12px', color: '#555' }}>{quote.customer_email}</div>}
              {quote.customer_phone && <div style={{ fontSize: '12px', color: '#555' }}>{quote.customer_phone}</div>}
            </div>
            <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '14px' }}>
              <div style={{ fontSize: '10px', textTransform: 'uppercase', color: '#999', fontWeight: '700', marginBottom: '6px' }}>Consultant</div>
              <div style={{ fontWeight: '700', fontSize: '13px' }}>{quote.sales_rep_name}</div>
              {quote.sales_rep_email && <div style={{ fontSize: '12px', color: '#555', marginTop: '2px' }}>{quote.sales_rep_email}</div>}
              {quote.sales_rep_phone && <div style={{ fontSize: '12px', color: '#555' }}>{quote.sales_rep_phone}</div>}
              {quote.store_name && <div style={{ fontSize: '12px', color: '#555' }}>Store: {quote.store_name}</div>}
            </div>
          </div>

          {/* Scope Title */}
          <div style={{ textAlign: 'center', fontWeight: '700', fontSize: '13px', margin: '16px 0', padding: '8px 0', borderTop: '1px solid #d9d9d9', borderBottom: '1px solid #d9d9d9', color: '#1B2A4A' }}>
            SCOPE OF WORK – {quote.renovation_type || ''} – {quoteDate}
          </div>

          {/* Scope of Work */}
          {validServices.length > 0 && (
            <div style={{ marginBottom: '24px' }}>
              {[...new Set([...CONSTRUCTION_ORDER, ...Object.keys(grouped)])].filter(k => grouped[k]).map(scope => (
                <div key={scope} style={{ marginBottom: '16px' }}>
                  <div style={{ background: '#1B2A4A', color: 'white', padding: '6px 12px', borderRadius: '4px 4px 0 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase' }}>
                    {scope}
                  </div>
                  <div style={{ border: '1px solid #e5e7eb', borderTop: 'none', borderRadius: '0 0 4px 4px', overflow: 'hidden' }}>
                    {grouped[scope].map((s, i) => (
                      <div key={i} style={{ padding: '8px 12px', borderBottom: i < grouped[scope].length - 1 ? '1px solid #f0f0f0' : 'none', background: i % 2 === 0 ? 'white' : '#f8f9fa', fontSize: '12px', color: '#555', lineHeight: '1.5' }}>
                        {getDesc(s)}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Material Allowances */}
          {validMaterials.length > 0 && (
            <div style={{ marginBottom: '24px' }}>
              <div style={{ fontWeight: '700', fontSize: '13px', color: '#1B2A4A', marginBottom: '8px' }}>Material Allowances</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr>
                    {['Material', 'Description', 'Qty', 'Price / Allowance', 'Total'].map(h => (
                      <th key={h} style={{ background: '#1B2A4A', color: 'white', padding: '7px 10px', textAlign: h === 'Qty' || h === 'Price / Allowance' || h === 'Total' ? 'right' : 'left' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {validMaterials.map((m, i) => {
                    const unitPrice = (m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0);
                    const total = unitPrice * (m.quantity || 1);
                    return (
                      <tr key={i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee' }}>{m.material}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', color: '#666' }}>{m.description}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right' }}>{m.quantity}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right' }}>{unitPrice > 0 ? formatCurrency(unitPrice) : '—'}</td>
                        <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right', fontWeight: '600' }}>{formatCurrency(total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Totals */}
          <div style={{ maxWidth: '300px', marginLeft: 'auto', marginTop: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: '13px', borderBottom: '1px solid #f0f0f0' }}>
              <span>Subtotal</span>
              <span style={{ fontWeight: '600' }}>{formatCurrency(freshSubtotal)} <span style={{ fontWeight: '400', color: '#888' }}>(+HST)</span></span>
            </div>
            <div style={{ background: '#F26522', color: 'white', padding: '12px 16px', borderRadius: '8px', marginTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: '700' }}>
              <span>TOTAL</span>
              <span>{formatCurrency(freshTotal)}</span>
            </div>
          </div>

          {freshMonthly > 0 && (
            <div style={{ marginTop: '12px', padding: '10px 14px', background: '#f0f7ff', border: '1px solid #b3d4f5', borderRadius: '6px', fontSize: '12px', color: '#1B2A4A', textAlign: 'center' }}>
              💳 Home Depot Project Loan: <strong>${freshMonthly.toFixed(2)}/mo for 60 months at 8.99% APR</strong> — <a href="https://www.financeit.ca/s/2XdDYg" target="_blank" rel="noopener noreferrer" style={{ color: '#F26522' }}>Apply here</a>
            </div>
          )}

          {/* Notes */}
          {quote.notes && (
            <div style={{ background: '#fffbf0', border: '1px solid #ffd89b', borderRadius: '8px', padding: '14px', marginTop: '20px' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '6px', color: '#1B2A4A' }}>Notes</div>
              <div style={{ fontSize: '12px', color: '#555', whiteSpace: 'pre-wrap' }}>{quote.notes}</div>
            </div>
          )}

          {/* Footer */}
          <div style={{ marginTop: '32px', paddingTop: '16px', borderTop: '2px solid #eee', textAlign: 'center', fontSize: '11px', color: '#999' }}>
            Prices valid for 30 days from the quote date · Tri Coast Renovations · Home Depot Authorized Contractor
          </div>
        </div>
      </div>
    </div>
  );
}