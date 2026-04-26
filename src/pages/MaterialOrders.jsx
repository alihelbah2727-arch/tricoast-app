import React, { useState, useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Package, Download, Eye, Plus, Edit, Send, Trash2, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

export default function MaterialOrders() {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [sendingEmail, setSendingEmail] = useState(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isSalesRep = user?.role === 'user';

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['allQuotes', user?.email],
    queryFn: () => {
      if (!user) return [];
      if (isSalesRep) return base44.entities.Quote.filter({ sales_rep_email: user.email }, '-created_date', 500);
      return base44.entities.Quote.list('-created_date', 500);
    },
    enabled: !!user,
  });

  const { data: materials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['allMaterials'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 1000),
  });

  const { data: materialOrders = [], isLoading: loadingPOs } = useQuery({
    queryKey: ['materialOrders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.MaterialOrder.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast.success('Purchase order deleted');
    },
  });

  const isLoading = loadingQuotes || loadingMaterials || loadingPOs;

  // Create a map of quotes by ID for quick lookup
  const quoteMap = useMemo(() => {
    return quotes.reduce((acc, q) => {
      acc[q.id] = q;
      return acc;
    }, {});
  }, [quotes]);

  // Group materials by quote
  const groupedMaterials = useMemo(() => {
    const groups = {};
    materials.forEach(m => {
      if (!groups[m.quote_id]) {
        groups[m.quote_id] = [];
      }
      groups[m.quote_id].push(m);
    });
    return groups;
  }, [materials]);

  // Filter and search
  const filteredQuotes = useMemo(() => {
    return quotes
      .filter(q => groupedMaterials[q.id]?.length > 0)
      .filter(q => {
        const matchSearch = !search ||
          q.quote_number?.toLowerCase().includes(search.toLowerCase()) ||
          q.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
          q.store_name?.toLowerCase().includes(search.toLowerCase());
        
        const matchStatus = filterStatus === 'All' || q.status === filterStatus;
        return matchSearch && matchStatus;
      })
      .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
  }, [quotes, groupedMaterials, search, filterStatus, quoteMap]);

  const sendPO = async (po) => {
    if (!po.customer_email) {
      toast.error('No customer email on file');
      return;
    }
    setSendingEmail(po.id);
    try {
      const poMaterials = materials.filter(m => m.material_order_id === po.id);
      const totalAmount = poMaterials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
      
      const materialsHtml = poMaterials.map((m, i) => `
        <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f8f9fa'}">
          <td style="padding:8px 12px;border:1px solid #ddd">${m.quantity}</td>
          <td style="padding:8px 12px;border:1px solid #ddd">${m.sku || '—'}</td>
          <td style="padding:8px 12px;border:1px solid #ddd"><strong>${m.material}</strong>${m.description ? `<br/><span style="color:#666;font-size:11px">${m.description}</span>` : ''}</td>
          <td style="padding:8px 12px;border:1px solid #ddd;text-align:right">$${(m.total_allowance || 0).toFixed(2)}</td>
        </tr>
      `).join('');

      const body = `
<p>Dear ${po.customer_name},</p>
<p>Please find your Purchase Order details below:</p>
<p><strong>PO Number:</strong> ${po.order_number}<br/>
<strong>Order Date:</strong> ${po.order_date ? format(new Date(po.order_date), 'MMMM d, yyyy') : ''}<br/>
<strong>Total Amount:</strong> $${totalAmount.toFixed(2)}</p>

<h3 style="margin-top:20px;margin-bottom:10px;color:#1B2A4A">Materials</h3>
<table style="width:100%;border-collapse:collapse;border:1px solid #ddd;margin-bottom:20px">
  <thead>
    <tr style="background:#1B2A4A;color:white">
      <th style="padding:8px 12px;text-align:left;font-size:12px">Qty</th>
      <th style="padding:8px 12px;text-align:left;font-size:12px">SKU</th>
      <th style="padding:8px 12px;text-align:left;font-size:12px">Description</th>
      <th style="padding:8px 12px;text-align:right;font-size:12px">Amount</th>
    </tr>
  </thead>
  <tbody>
    ${materialsHtml}
  </tbody>
  <tfoot>
    <tr style="background:#1B2A4A;color:white">
      <td colspan="3" style="padding:10px 12px;font-weight:700">Total</td>
      <td style="padding:10px 12px;text-align:right;font-weight:700">$${totalAmount.toFixed(2)}</td>
    </tr>
  </tfoot>
</table>

${po.notes ? `<p><strong>Notes:</strong><br/>${po.notes}</p>` : ''}

<p>Best regards,<br/>Tri Coast Renovations</p>
      `;

      await base44.integrations.Core.SendEmail({
        to: po.customer_email,
        subject: `Purchase Order ${po.order_number} from Tri Coast Renovations`,
        body,
      });
      toast.success(`PO sent to ${po.customer_email}`);
    } catch (error) {
      toast.error('Failed to send PO');
      console.error(error);
    } finally {
      setSendingEmail(null);
    }
  };

  const exportCSV = () => {
    const headers = ['Quote #', 'Customer', 'Store', 'Material', 'SKU', 'Qty', 'Unit Price', 'Allowance', 'Total Allowance', 'Description'];
    const rows = [];

    filteredQuotes.forEach(q => {
      const mats = groupedMaterials[q.id] || [];
      mats.forEach(m => {
        rows.push([
          q.quote_number || '',
          q.customer_name || '',
          q.store_name || '',
          m.material || '',
          m.sku || '',
          m.quantity || 1,
          (m.unit_price || 0).toFixed(2),
          (m.material_allowance || 0).toFixed(2),
          (m.total_allowance || 0).toFixed(2),
          m.description || '',
        ]);
      });
    });

    const csv = [
      headers.map(h => `"${h}"`).join(','),
      ...rows.map(r => r.map(v => `"${v}"`).join(','))
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `material-orders-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <Package className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Material Orders</h1>
          <p className="text-sm text-muted-foreground">Manage all material orders across quotes</p>
        </div>
      </div>

      <Card className="p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by quote, customer, or store..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-full sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Status</SelectItem>
              <SelectItem value="Draft">Draft</SelectItem>
              <SelectItem value="In-progress">In-progress</SelectItem>
              <SelectItem value="Sent">Sent</SelectItem>
              <SelectItem value="Sold">Sold</SelectItem>
              <SelectItem value="Sold Paid in Full">Sold Paid in Full</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={exportCSV} variant="outline" className="gap-2">
            <Download className="w-4 h-4" /> Export CSV
          </Button>
          {!isSalesRep && (
            <Button onClick={() => navigate('/material-order-create')} className="gap-2">
              <Plus className="w-4 h-4" /> Create PO
            </Button>
          )}
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filteredQuotes.length === 0 ? (
        <Card className="p-12 text-center">
          <Package className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No material orders found</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredQuotes.map(quote => {
            const materials = groupedMaterials[quote.id] || [];
            const totalAllowance = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);

            return (
              <Card key={quote.id} className="p-6">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg font-semibold">{quote.quote_number}</h3>
                      <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-muted text-muted-foreground">
                        {quote.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm text-muted-foreground">
                      <div>
                        <span className="text-foreground font-medium">{quote.customer_name}</span>
                      </div>
                      <div>
                        <span className="text-foreground font-medium">{quote.store_name}</span>
                        {quote.store_number && <span className="text-muted-foreground text-xs"> (#{quote.store_number})</span>}
                      </div>
                      <div>
                        {quote.quote_date && format(new Date(quote.quote_date), 'MMM d, yyyy')}
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/material-order/${quote.id}`)}
                    className="gap-2"
                  >
                    <Eye className="w-4 h-4" /> View PO
                  </Button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Material</th>
                        <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">SKU</th>
                        <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Qty</th>
                        <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Unit Price</th>
                        <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Allowance</th>
                        <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Total</th>
                        <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      {materials.map((m, idx) => (
                        <tr key={idx} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                          <td className="px-3 py-2 font-medium">{m.material}</td>
                          <td className="px-3 py-2 text-muted-foreground">{m.sku || '—'}</td>
                          <td className="px-3 py-2 text-center">{m.quantity || 1}</td>
                          <td className="px-3 py-2 text-right">${(m.unit_price || 0).toFixed(2)}</td>
                          <td className="px-3 py-2 text-right">${(m.material_allowance || 0).toFixed(2)}</td>
                          <td className="px-3 py-2 text-right font-semibold">${(m.total_allowance || 0).toFixed(2)}</td>
                          <td className="px-3 py-2 text-muted-foreground text-xs">{m.description || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex justify-end">
                  <div className="text-sm">
                    <span className="text-muted-foreground">Total Allowance: </span>
                    <span className="font-semibold text-lg">${totalAllowance.toFixed(2)}</span>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Standalone Material Orders Section — admin only */}
      {!isSalesRep && materialOrders.length > 0 && (
        <>
          <h2 className="text-lg font-semibold mt-8 mb-4">Standalone Purchase Orders</h2>
          <div className="space-y-4">
            {materialOrders.map(po => {
              const poMaterials = materials.filter(m => m.material_order_id === po.id);
              const totalAllowance = poMaterials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);

              return (
                <Card key={po.id} className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-semibold">{po.order_number}</h3>
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-muted text-muted-foreground">
                          {po.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm text-muted-foreground">
                        <div>
                          <span className="text-foreground font-medium">{po.customer_name}</span>
                        </div>
                        <div>
                          {po.customer_email}
                        </div>
                        <div>
                          {po.order_date && format(new Date(po.order_date), 'MMM d, yyyy')}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(`/material-order-edit/${po.id}`)}
                        className="gap-2"
                      >
                        <Edit className="w-4 h-4" /> Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => sendPO(po)}
                        disabled={sendingEmail === po.id}
                        className="gap-2"
                      >
                        {sendingEmail === po.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                        Send
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => deleteMutation.mutate(po.id)}
                        className="gap-2 text-destructive hover:text-destructive"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>

                  {poMaterials.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b bg-muted/50">
                            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Material</th>
                            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">SKU</th>
                            <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Qty</th>
                            <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Unit Price</th>
                            <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Allowance</th>
                            <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Total</th>
                            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Description</th>
                          </tr>
                        </thead>
                        <tbody>
                          {poMaterials.map((m, idx) => (
                            <tr key={idx} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                              <td className="px-3 py-2 font-medium">{m.material}</td>
                              <td className="px-3 py-2 text-muted-foreground">{m.sku || '—'}</td>
                              <td className="px-3 py-2 text-center">{m.quantity || 1}</td>
                              <td className="px-3 py-2 text-right">${(m.unit_price || 0).toFixed(2)}</td>
                              <td className="px-3 py-2 text-right">${(m.material_allowance || 0).toFixed(2)}</td>
                              <td className="px-3 py-2 text-right font-semibold">${(m.total_allowance || 0).toFixed(2)}</td>
                              <td className="px-3 py-2 text-muted-foreground text-xs">{m.description || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="mt-4 flex justify-end">
                    <div className="text-sm">
                      <span className="text-muted-foreground">Total: </span>
                      <span className="font-semibold text-lg">${totalAllowance.toFixed(2)}</span>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}