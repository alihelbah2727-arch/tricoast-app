import React, { useRef, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Upload, FileText, Trash2, Loader2, Download } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

export default function ReceiptBreakdown() {
  const { user } = useAuth();
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const queryClient = useQueryClient();

  const { data: receipts = [], isLoading } = useQuery({
    queryKey: ['receipts'],
    queryFn: () => base44.entities.Receipt.list('-created_date', 100),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Receipt.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['receipts'] });
      toast.success('Receipt deleted');
    },
  });

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;

    setUploading(true);
    for (const file of files) {
      try {
        const { file_url } = await base44.integrations.Core.UploadFile({ file });

        // Extract data from receipt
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
        });
      } catch (error) {
        console.error('Failed to process receipt:', error);
        toast.error(`Failed to process ${file.name}`);
      }
    }

    queryClient.invalidateQueries({ queryKey: ['receipts'] });
    setUploading(false);
    toast.success(`${files.length} receipt(s) processed`);
    e.target.value = '';
  };

  if (user && user.role === 'estimator') {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <FileText className="w-12 h-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Access Restricted</h2>
        <p className="text-muted-foreground text-sm">This page is not available for your role.</p>
      </div>
    );
  }

  const exportCSV = () => {
    const headers = ['Vendor', 'Date', 'Subtotal', 'Tax', 'Total'];
    const rows = receipts.map(r => [
      r.vendor_name || '—',
      r.receipt_date || '—',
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

  return (
    <div>
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <FileText className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Receipt Breakdown</h1>
          <p className="text-sm text-muted-foreground">Upload and extract receipt data automatically</p>
        </div>
      </div>

      <Card className="p-6 mb-6">
        <div className="flex flex-col gap-4">
          <div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.pdf"
              className="hidden"
              onChange={handleFileChange}
            />
            <Button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="gap-2"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {uploading ? 'Processing...' : 'Upload Receipt'}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Supported formats: JPG, PNG, PDF. Data is automatically extracted (vendor, date, amounts).
          </p>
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
          <div className="mb-4 flex justify-end">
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
                    <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Subtotal</th>
                    <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Tax</th>
                    <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                    <th className="text-center text-xs font-semibold text-muted-foreground px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.map(receipt => (
                    <tr key={receipt.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <a
                          href={receipt.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-primary hover:underline truncate block"
                          title={receipt.file_name}
                        >
                          {receipt.file_name}
                        </a>
                      </td>
                      <td className="px-4 py-3 text-sm">{receipt.vendor_name || '—'}</td>
                      <td className="px-4 py-3 text-sm">
                        {receipt.receipt_date ? format(new Date(receipt.receipt_date), 'MMM d, yyyy') : '—'}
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
            </div>
          </Card>
        </>
      )}
    </div>
  );
}