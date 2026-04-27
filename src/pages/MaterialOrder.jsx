import React, { useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ArrowLeft, Printer, Package, Wrench, Hammer, MessageSquare, Loader2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { toast } from 'sonner';

const PO_TYPES = [
  { key: 'finished', label: 'Finished Materials PO', icon: Hammer, description: 'Material allowances & products from the quote' },
  { key: 'rough', label: 'Rough Materials PO', icon: Wrench, description: 'Plumbing, electrical & labour cost breakdown by service' },
];

export default function MaterialOrder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const printRef = useRef(null);
  const [poType, setPoType] = useState(null); // null = selection screen
  const [showMessageDialog, setShowMessageDialog] = useState(false);
  const [messageSubject, setMessageSubject] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [sending, setSending] = useState(false);

  const { data: quotes = [] } = useQuery({
    queryKey: ['quote', id],
    queryFn: () => base44.entities.Quote.filter({ id }),
  });

  const { data: materials = [] } = useQuery({
    queryKey: ['materialLines', id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: id }),
  });

  const { data: services = [] } = useQuery({
    queryKey: ['serviceLines', id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: id }),
  });

  const quote = quotes[0];
  const validMaterials = materials.filter(m => m.material);
  const validServices = services.filter(s => s.line_item_name);

  const handleSendMessage = async () => {
    if (!messageSubject.trim() || !messageBody.trim()) {
      toast.error('Please fill in subject and message');
      return;
    }
    setSending(true);
    try {
      await base44.entities.Notification.create({
        user_email: quote.created_by,
        quote_id: id,
        quote_number: quote.quote_number,
        type: 'po_message',
        message: `${messageSubject}: ${messageBody}`,
        read: false,
      });
      toast.success(`Message sent to ${quote.created_by}`);
      setShowMessageDialog(false);
      setMessageSubject('');
      setMessageBody('');
    } catch {
      toast.error('Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const typeLabel = poType === 'finished' ? 'Finished Materials PO' : 'Rough Materials PO';
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
      <html>
        <head>
          <title>${typeLabel} - ${quote?.quote_number || ''}</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: 'Inter', -apple-system, sans-serif; color: #1a1a2e; padding: 40px; font-size: 12px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
            th { background: #1B2A4A; color: white; text-align: left; padding: 8px 12px; font-size: 11px; font-weight: 600; }
            td { padding: 8px 12px; border-bottom: 1px solid #eee; font-size: 12px; }
            tr:nth-child(even) { background: #f8f9fa; }
            .category-header { background: #f0f0f0; font-weight: 700; }
            .category-header td { color: #1B2A4A; padding: 6px 12px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; }
            .total-row td { font-weight: 700; background: #1B2A4A; color: white; }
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

  // ─── PO Type Selection Screen ────────────────────────────────────────────
  if (!poType) {
    return (
      <div>
        <div className="flex items-center gap-3 mb-8">
          <Button variant="ghost" size="icon" onClick={() => navigate(`/quote/${id}`)}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10">
              <Package className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Purchase Order</h1>
              <p className="text-sm text-muted-foreground">{quote.quote_number} — {quote.customer_name}</p>
            </div>
          </div>
        </div>

        <div className="flex justify-center mb-6">
          <div className="flex items-center gap-1.5 border rounded-lg px-3 py-1.5 bg-muted/50">
            <span className="text-xs text-muted-foreground font-medium">Shop:</span>
            {[
              { label: 'Home Depot', url: 'https://www.homedepot.com/' },
              { label: 'Rona', url: 'https://www.rona.ca/en' },
              { label: 'Amazon', url: 'https://www.amazon.ca' },
              { label: 'Wayfair', url: 'https://www.wayfair.ca' },
            ].map(link => (
              <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline font-medium px-1">
                {link.label}
              </a>
            ))}
          </div>
        </div>

        <div className="max-w-xl mx-auto mt-4">
          <p className="text-center text-muted-foreground mb-8 text-sm">Select the type of purchase order to generate:</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {PO_TYPES.map(pt => (
              <button
                key={pt.key}
                onClick={() => setPoType(pt.key)}
                className="p-6 rounded-xl border-2 border-border hover:border-primary hover:bg-primary/5 transition-all text-left group"
              >
                <div className="p-3 rounded-lg bg-muted inline-block mb-4 group-hover:bg-primary/10 transition-colors">
                  <pt.icon className="w-6 h-6 text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
                <h3 className="font-semibold text-sm mb-1">{pt.label}</h3>
                <p className="text-xs text-muted-foreground">{pt.description}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ─── Shared Header ───────────────────────────────────────────────────────
  const poLabel = poType === 'finished' ? 'Finished Materials PO' : 'Rough Materials PO';

  const PrintHeader = () => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', borderBottom: '3px solid #F26522', paddingBottom: '16px' }}>
      <div>
        <h1 style={{ fontSize: '22px', fontWeight: '800', color: '#1B2A4A' }}>
          <span style={{ color: '#F26522' }}>Tri Coast</span> Renovations
        </h1>
        <p style={{ fontSize: '11px', color: '#888', marginTop: '4px' }}>{poLabel}</p>
      </div>
      <div style={{ textAlign: 'right' }}>
        <p style={{ fontSize: '12px', fontWeight: '600' }}>{quote.quote_number}</p>
        <p style={{ fontSize: '11px', color: '#666' }}>{quote.customer_name}</p>
        {quote.customer_address && <p style={{ fontSize: '11px', color: '#666' }}>{quote.customer_address}</p>}
        <p style={{ fontSize: '11px', color: '#888' }}>{quote.quote_date ? format(new Date(quote.quote_date), 'MMM d, yyyy') : ''}</p>
        {quote.store_number && <p style={{ fontSize: '11px', color: '#888' }}>Store #: {quote.store_number}</p>}
      </div>
    </div>
  );

  return (
    <div>
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setPoType(null)}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10">
              <Package className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-bold">{poLabel}</h1>
              <p className="text-sm text-muted-foreground">{quote.quote_number} — {quote.customer_name}</p>
            </div>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          <div className="flex items-center gap-1.5 border rounded-lg px-3 py-1.5 bg-muted/50">
            <span className="text-xs text-muted-foreground font-medium">Shop:</span>
            {[
              { label: 'Home Depot', url: 'https://www.homedepot.com/' },
              { label: 'Rona', url: 'https://www.rona.ca/en' },
              { label: 'Amazon', url: 'https://www.amazon.ca' },
              { label: 'Wayfair', url: 'https://www.wayfair.ca' },
            ].map(link => (
              <a
                key={link.label}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-primary hover:underline font-medium px-1"
              >
                {link.label}
              </a>
            ))}
          </div>
          <Button variant="outline" onClick={() => setPoType(null)}>Change Type</Button>
          {quote.created_by && (
            <Button variant="outline" onClick={() => setShowMessageDialog(true)} className="gap-2">
              <MessageSquare className="w-4 h-4" /> Message Creator
            </Button>
          )}
          <Button onClick={handlePrint} className="gap-2">
            <Printer className="w-4 h-4" /> Print / PDF
          </Button>
        </div>
      </div>

      {/* ─── Finished Materials PO ─────────────────────────────────────── */}
      {poType === 'finished' && (
        <Card className="p-8" ref={printRef}>
          <PrintHeader />
          {validMaterials.length === 0 ? (
            <p className="text-center text-muted-foreground py-12">No materials on this quote</p>
          ) : (
            <>
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '16px' }}>
                <thead>
                  <tr>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Material</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>SKU</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Store</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Description</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Qty</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Unit Price</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Allowance</th>
                    <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Total Allow.</th>
                  </tr>
                </thead>
                <tbody>
                  {validMaterials.map((m, i) => (
                    <tr key={i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                      <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee', fontWeight: '500' }}>{m.material}</td>
                      <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', fontFamily: 'monospace', color: '#555' }}>{m.sku || '—'}</td>
                      <td style={{ padding: '8px 12px', fontSize: '11px', borderBottom: '1px solid #eee', color: '#555' }}>{m.store || '—'}</td>
                      <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{m.description}</td>
                      <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>{m.quantity}</td>
                      <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee' }}>{formatCurrency(m.unit_price)}</td>
                      <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee' }}>{formatCurrency(m.material_allowance)}</td>
                      <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee', fontWeight: '600' }}>{formatCurrency(m.total_allowance)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={7} style={{ padding: '10px 12px', fontWeight: '700', background: '#1B2A4A', color: 'white', fontSize: '12px' }}>Total Allowance</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', background: '#1B2A4A', color: 'white', fontSize: '12px' }}>
                      {formatCurrency(validMaterials.reduce((s, m) => s + (m.total_allowance || 0), 0))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </>
          )}
        </Card>
      )}

      {/* ─── Rough Materials PO ────────────────────────────────────────── */}
      {poType === 'rough' && (
        <Card className="p-8" ref={printRef}>
          <PrintHeader />
          {validServices.length === 0 ? (
            <p className="text-center text-muted-foreground py-12">No service lines on this quote</p>
          ) : (
            <>
              {/* Group by service_type / category */}
              {(() => {
                const groups = {};
                validServices.forEach(s => {
                  const key = s.service_type || s.category || 'Other';
                  if (!groups[key]) groups[key] = [];
                  groups[key].push(s);
                });

                const roughGroups = Object.entries(groups).filter(([key]) =>
                  ['Plumbing', 'Electrical', 'HVAC'].includes(key)
                );
                const otherGroups = Object.entries(groups).filter(([key]) =>
                  !['Plumbing', 'Electrical', 'HVAC'].includes(key)
                );
                const allGroups = [...roughGroups, ...otherGroups];

                let plumbingTotal = 0;
                let electricalTotal = 0;
                let labourTotal = 0;
                let hvacTotal = 0;
                let grandTotal = 0;

                validServices.forEach(s => {
                  // Try to use catalog cost breakdowns if present
                  plumbingTotal += (s.plumbing || 0) * (s.quantity || 1);
                  electricalTotal += (s.electrical || 0) * (s.quantity || 1);
                  labourTotal += (s.labour || 0) * (s.quantity || 1);
                  hvacTotal += (s.hvac || 0) * (s.quantity || 1);
                  grandTotal += (s.total_price || 0);
                });

                return (
                  <>
                    <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '24px' }}>
                      <thead>
                        <tr>
                          <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Trade / Line Item</th>
                          <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'left', padding: '8px 12px', fontSize: '11px' }}>Description</th>
                          <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'center', padding: '8px 12px', fontSize: '11px' }}>Qty</th>
                          <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Unit Price</th>
                          <th style={{ background: '#1B2A4A', color: 'white', textAlign: 'right', padding: '8px 12px', fontSize: '11px' }}>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allGroups.map(([category, items]) => (
                          <React.Fragment key={category}>
                            <tr style={{ background: '#f0f0f0' }}>
                              <td colSpan={5} style={{ padding: '6px 12px', fontWeight: '700', color: '#1B2A4A', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                {category}
                              </td>
                            </tr>
                            {items.map((s, i) => (
                              <tr key={i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                                <td style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #eee', fontWeight: '500' }}>{s.line_item_name}</td>
                                <td style={{ padding: '8px 12px', fontSize: '11px', color: '#666', borderBottom: '1px solid #eee' }}>{s.description}</td>
                                <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'center', borderBottom: '1px solid #eee' }}>{s.quantity}</td>
                                <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee' }}>{formatCurrency(s.unit_price)}</td>
                                <td style={{ padding: '8px 12px', fontSize: '12px', textAlign: 'right', borderBottom: '1px solid #eee', fontWeight: '600' }}>{formatCurrency(s.total_price)}</td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={4} style={{ padding: '10px 12px', fontWeight: '700', background: '#1B2A4A', color: 'white', fontSize: '12px' }}>Grand Total</td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: '700', background: '#1B2A4A', color: 'white', fontSize: '12px' }}>
                            {formatCurrency(grandTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>

                    {/* Cost Breakdown Summary */}
                    {(plumbingTotal > 0 || electricalTotal > 0 || labourTotal > 0 || hvacTotal > 0) && (
                      <div style={{ marginTop: '24px' }}>
                        <h3 style={{ fontSize: '13px', fontWeight: '700', color: '#1B2A4A', marginBottom: '12px' }}>Cost Breakdown by Trade</h3>
                        <table style={{ width: '100%', borderCollapse: 'collapse', maxWidth: '360px' }}>
                          <tbody>
                            {labourTotal > 0 && (
                              <tr>
                                <td style={{ padding: '6px 12px', fontSize: '12px', borderBottom: '1px solid #eee' }}>Labour</td>
                                <td style={{ padding: '6px 12px', fontSize: '12px', textAlign: 'right', fontWeight: '600', borderBottom: '1px solid #eee' }}>{formatCurrency(labourTotal)}</td>
                              </tr>
                            )}
                            {plumbingTotal > 0 && (
                              <tr>
                                <td style={{ padding: '6px 12px', fontSize: '12px', borderBottom: '1px solid #eee' }}>Plumbing</td>
                                <td style={{ padding: '6px 12px', fontSize: '12px', textAlign: 'right', fontWeight: '600', borderBottom: '1px solid #eee' }}>{formatCurrency(plumbingTotal)}</td>
                              </tr>
                            )}
                            {electricalTotal > 0 && (
                              <tr>
                                <td style={{ padding: '6px 12px', fontSize: '12px', borderBottom: '1px solid #eee' }}>Electrical</td>
                                <td style={{ padding: '6px 12px', fontSize: '12px', textAlign: 'right', fontWeight: '600', borderBottom: '1px solid #eee' }}>{formatCurrency(electricalTotal)}</td>
                              </tr>
                            )}
                            {hvacTotal > 0 && (
                              <tr>
                                <td style={{ padding: '6px 12px', fontSize: '12px', borderBottom: '1px solid #eee' }}>HVAC</td>
                                <td style={{ padding: '6px 12px', fontSize: '12px', textAlign: 'right', fontWeight: '600', borderBottom: '1px solid #eee' }}>{formatCurrency(hvacTotal)}</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                );
              })()}
            </>
          )}
        </Card>
      )}

      <Dialog open={showMessageDialog} onOpenChange={setShowMessageDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Message PO Creator</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">To</Label>
              <Input value={quote?.created_by || ''} readOnly className="bg-muted/50 text-sm" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Subject</Label>
              <Input
                placeholder="Subject"
                value={messageSubject}
                onChange={e => setMessageSubject(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Message</Label>
              <Textarea
                placeholder="Write your message..."
                value={messageBody}
                onChange={e => setMessageBody(e.target.value)}
                rows={5}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowMessageDialog(false)}>Cancel</Button>
            <Button onClick={handleSendMessage} disabled={sending} className="gap-2">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
              {sending ? 'Sending...' : 'Send'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}