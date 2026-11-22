import React, { useRef, useState, useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Upload, FileText, Trash2, Loader2, Download } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import ReceiptSummaryCards from '@/components/receipts/ReceiptSummaryCards';
import ReceiptFilters from '@/components/receipts/ReceiptFilters';

const CATEGORIES = ['Materials', 'Tools', 'Labour', 'Travel', 'Office', 'Other'];

const CATEGORY_COLORS = {
  Materials: 'bg-blue-100 text-blue-700',
  Tools:     'bg-amber-100 text-amber-700',
  Labour:    'bg-emerald-100 text-emerald-700',
  Travel:    'bg-purple-100 text-purple-700',
  Office:    'bg-slate-100 text-slate-700',
  Other:     'bg-gray-100 text-gray-600',
};

export default function ReceiptBreakdown() {
  const { user } = useAuth();
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState({ search: '', category: 'All', sortBy: 'date_desc', dateFrom: '', dateTo: '' });

  const { data: receipts = [], isLoading } = useQuery({
    queryKey: ['receipts'],
    queryFn: () => base44.entities.Receipt.list('-created_date', 200),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Receipt.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['receipts'] });
      toast.success('Receipt deleted');
    },
  });

  const updateCategoryMutation = useMutation({
    mutationFn: ({ id, category }) => base44.entities.Receipt.update(id, { category }),
    onMutate: async ({ id, category }) => {
      await queryClient.cancelQueries({ queryKey: ['receipts'] });
      const previous = queryClient.getQueryData(['receipts']);
      queryClient.setQueryData(['receipts'], old =>
        (old || []).map(r => r.id === id ? { ...r, category } : r)
      );
      return { previous };
    },
    onError: (_err, _vars, context) => {
      queryClient.setQueryData(['receipts'], context.previous);
      toast.error('Failed to update category');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['receipts'] }),
  });

  const processFile = async (file) => {
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    const extractResult = await base44.integrations.Core.ExtractDataFromUploadedFile({
      file_url,
      json_schema: {
        type: 'object',
        properties: {
          vendor_name: { type: 'string' },
          receipt_date: { type: 'string' },
          subtotal: { type: 'number' },
          tax_amount: { type: 'number' },
          total_amount: { type: 'number' },
        },
      },
    });
    const extractedData = extractResult.status === 'success' ? extractResult.output : {};
    await base44.entities.Receipt.create({
      file_name: file.name,
      file_url,
      vendor_name: extractedData.vendor_name || '',
      receipt_date: extractedData.receipt_date || '',
      subtotal: extractedData.subtotal || 0,
      tax_amount: extractedData.tax_amount || 0,
      total_amount: extractedData.total_amount || 0,
      category: 'Other',
    });
  };

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploading(true);
    const results = await Promise.allSettled(files.map(processFile));
    const failed = results.filter(r => r.status === 'rejected');
    if (failed.length) toast.error(`${failed.length} file(s) failed to process`);
    queryClient.invalidateQueries({ queryKey: ['receipts'] });
    setUploading(false);
    const succeeded = files.length - failed.length;
    if (succeeded > 0) toast.success(`${succeeded} receipt(s) processed`);
    e.target.value = '';
  };

  const exportCSV = () => {
    const headers = ['Vendor', 'Date', 'Category', 'Subtotal', 'Tax', 'Total'];
    const rows = filtered.map(r => [
      r.vendor_name || '—',
      r.receipt_date || '—',
      r.category || 'Other',
      (r.subtotal || 0).toFixed(2),
      (r.tax_amount || 0).toFixed(2),
      (r.total_amount || 0).toFixed(2),
    ]);
    const csv = [headers.map(h => `"${h}"`).join(','), ...rows.map(r => r.map(v => `"${v}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `receipts-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try { return format(new Date(dateStr), 'MMM d, yyyy'); } catch { return dateStr; }
  };

  // Filter & sort
  const filtered = useMemo(() => receipts
    .filter(r => {
      if (filters.search && !(r.vendor_name || '').toLowerCase().includes(filters.search.toLowerCase())) return false;
      if (filters.category !== 'All' && (r.category || 'Other') !== filters.category) return false;
      if (filters.dateFrom && r.receipt_date && r.receipt_date < filters.dateFrom) return false;
      if (filters.dateTo && r.receipt_date && r.receipt_date > filters.dateTo) return false;
      return true;
    })
    .sort((a, b) => {
      if (filters.sortBy === 'date_desc') return (b.receipt_date || '') > (a.receipt_date || '') ? 1 : -1;
      if (filters.sortBy === 'date_asc') return (a.receipt_date || '') > (b.receipt_date || '') ? 1 : -1;
      if (filters.sortBy === 'total_desc') return (b.total_amount || 0) - (a.total_amount || 0);
      if (filters.sortBy === 'total_asc') return (a.total_amount || 0) - (b.total_amount || 0);
      if (filters.sortBy === 'vendor') return (a.vendor_name || '').localeCompare(b.vendor_name || '');
      return 0;
    }), [receipts, filters]);

  if (user && user.role === 'estimator') {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <FileText className="w-12 h-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Access Restricted</h2>
        <p className="text-muted-foreground text-sm">This page is not available for your role.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <FileText className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Receipt Breakdown</h1>
          <p className="text-sm text-muted-foreground">Upload and extract receipt data automatically</p>
        </div>
      </div>

      {/* Summary Stats */}
      {receipts.length > 0 && <ReceiptSummaryCards receipts={receipts} />}

      {/* Upload Card */}
      <Card className="p-6 mb-6">
        <div className="flex items-center gap-4">
          <input ref={fileInputRef} type="file" multiple accept="image/*,.pdf" className="hidden" onChange={handleFileChange} />
          <Button onClick={() => fileInputRef.current?.click()} disabled={uploading} className="gap-2">
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploading ? 'Processing...' : 'Upload Receipt'}
          </Button>
          <p className="text-xs text-muted-foreground">Supported: JPG, PNG, PDF. Data is automatically extracted.</p>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : receipts.length === 0 ? (
        <Card className="p-12 text-center">
          <FileText className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No receipts uploaded yet</p>
        </Card>
      ) : (
        <>
          {/* Filters */}
          <ReceiptFilters filters={filters} setFilters={setFilters} />

          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{filtered.length} of {receipts.length} receipts</p>
            <Button variant="outline" onClick={exportCSV} className="gap-2">
              <Download className="w-4 h-4" /> Export CSV
            </Button>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">File</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Vendor</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Date</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Category</th>
                    <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Subtotal</th>
                    <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Tax</th>
                    <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                    <th className="text-center text-xs font-semibold text-muted-foreground px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(receipt => (
                    <tr key={receipt.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <a
                          href={receipt.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-primary hover:underline truncate block max-w-[160px]"
                          title={receipt.file_name}
                        >
                          {receipt.file_name}
                        </a>
                      </td>
                      <td className="px-4 py-3 text-sm">{receipt.vendor_name || '—'}</td>
                      <td className="px-4 py-3 text-sm">{formatDate(receipt.receipt_date)}</td>
                      <td className="px-4 py-3">
                        <Select
                          value={receipt.category || 'Other'}
                          onValueChange={val => updateCategoryMutation.mutate({ id: receipt.id, category: val })}
                        >
                          <SelectTrigger className="h-7 text-xs w-28 border-0 shadow-none p-0 focus:ring-0">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${CATEGORY_COLORS[receipt.category] || CATEGORY_COLORS['Other']}`}>
                              {receipt.category || 'Other'}
                            </span>
                          </SelectTrigger>
                          <SelectContent>
                            {CATEGORIES.map(c => (
                              <SelectItem key={c} value={c}>
                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${CATEGORY_COLORS[c]}`}>{c}</span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-4 py-3 text-sm text-right">${(receipt.subtotal || 0).toFixed(2)}</td>
                      <td className="px-4 py-3 text-sm text-right">${(receipt.tax_amount || 0).toFixed(2)}</td>
                      <td className="px-4 py-3 text-sm text-right font-semibold">${(receipt.total_amount || 0).toFixed(2)}</td>
                      <td className="px-4 py-3 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          onClick={() => deleteMutation.mutate(receipt.id)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtered.length === 0 && (
                <div className="py-10 text-center text-sm text-muted-foreground">No receipts match your filters.</div>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}