import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Upload as UploadIcon, X, CheckCircle, AlertCircle, FileText, Download } from 'lucide-react';
import { toast } from 'sonner';

export default function BulkVendorsUploadDialog({ open, onClose }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [results, setResults] = useState(null);
  const [defaultTrade, setDefaultTrade] = useState('General');

  const handleFileSelect = (e) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    if (!selectedFile.name.endsWith('.csv')) {
      toast.error('Please upload a CSV file');
      return;
    }

    setFile(selectedFile);
    parseCSV(selectedFile);
  };

  const parseCSV = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result;
      if (!text) return;

      const lines = text.split('\n').filter(line => line.trim());
      if (lines.length < 2) {
        toast.error('CSV file must have a header row and at least one data row');
        return;
      }

      const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
      const data = [];
      
      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map(v => v.trim());
        if (values.length < 2) continue;

        const row = {};
        headers.forEach((header, idx) => {
          row[header] = values[idx] || '';
        });

        if (row.name || row.vendor) {
          data.push({
            name: row.name || row.vendor || '',
            trade: row.trade || defaultTrade,
            contact_person: row.contact_person || row.contact || '',
            email: row.email || '',
            phone: row.phone || '',
            city: row.city || '',
            postal_code: row.postal_code || row['postal code'] || '',
            address: row.address || '',
            region: row.region || '',
            notes: row.notes || '',
          });
        }
      }

      setPreview(data);
    };
    reader.readAsText(file);
  };

  const handleUpload = async () => {
    if (preview.length === 0) return;

    setProcessing(true);
    const uploadResults = { success: 0, failed: 0, errors: [] };

    for (let i = 0; i < preview.length; i++) {
      const vendor = preview[i];
      try {
        await base44.entities.Vendor.create({
          name: vendor.name,
          trade: vendor.trade,
          contact_person: vendor.contact_person,
          email: vendor.email,
          phone: vendor.phone,
          city: vendor.city,
          postal_code: vendor.postal_code,
          address: vendor.address,
          region: vendor.region,
          notes: vendor.notes,
          onboarding_status: 'Onboarding',
        });
        uploadResults.success++;
      } catch (error) {
        uploadResults.failed++;
        uploadResults.errors.push({ row: i + 1, name: vendor.name, error: error.message });
      }
    }

    setResults(uploadResults);
    setProcessing(false);
    
    if (uploadResults.success > 0) {
      toast.success(`Successfully uploaded ${uploadResults.success} vendor(s)`);
    }
    if (uploadResults.failed > 0) {
      toast.error(`Failed to upload ${uploadResults.failed} vendor(s)`);
    }
  };

  const handleClose = () => {
    setFile(null);
    setPreview([]);
    setResults(null);
    setDefaultTrade('General');
    onClose();
  };

  const downloadTemplate = () => {
    const csv = `name,trade,contact_person,email,phone,city,postal_code,address,region,notes
ABC Plumbing Supply,Plumbing,John Smith,john@abcplumbing.com,555-0100,Toronto,M5V 2T6,123 Main St,Ontario,Preferred vendor for plumbing materials
XYZ Electric,Electrical,Jane Doe,jane@xyzelectric.com,555-0200,Vancouver,V6B 4N6,456 Oak Ave,British Columbia,24/7 emergency service
`;
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vendors_template.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-background rounded-xl max-w-4xl w-full max-h-[85vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-5 border-b flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <UploadIcon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Bulk Upload Vendors</h2>
              <p className="text-sm text-muted-foreground">Import multiple vendors via CSV file</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={handleClose}>
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {!file ? (
            /* Upload Step */
            <div className="space-y-4">
              <div className="border-2 border-dashed rounded-xl p-8 text-center hover:bg-muted/50 transition-colors">
                <UploadIcon className="w-12 h-12 text-muted-foreground/50 mx-auto mb-3" />
                <p className="text-sm font-medium mb-1">Drop your CSV file here or click to browse</p>
                <p className="text-xs text-muted-foreground">Required columns: name (or vendor)</p>
                <input
                  type="file"
                  accept=".csv"
                  onChange={handleFileSelect}
                  className="hidden"
                  id="file-upload"
                />
                <label htmlFor="file-upload">
                  <Button variant="outline" className="mt-3 gap-2" asChild>
                    <span>Choose CSV File</span>
                  </Button>
                </label>
              </div>

              <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                <div className="flex items-center gap-3">
                  <FileText className="w-5 h-5 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">Need a template?</p>
                    <p className="text-xs text-muted-foreground">Download our CSV template with example data</p>
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={downloadTemplate} className="gap-1.5">
                  <Download className="w-3.5 h-3.5" /> Download Template
                </Button>
              </div>
            </div>
          ) : !results ? (
            /* Preview Step */
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">File: {file.name}</p>
                  <p className="text-xs text-muted-foreground">{preview.length} vendors found</p>
                </div>
                <div className="flex gap-2">
                  <select
                    value={defaultTrade}
                    onChange={(e) => setDefaultTrade(e.target.value)}
                    className="text-sm border rounded-md px-3 py-1.5 bg-background"
                  >
                    <option value="Plumbing">Plumbing</option>
                    <option value="Electrical">Electrical</option>
                    <option value="HVAC">HVAC</option>
                    <option value="General">General</option>
                    <option value="Tile">Tile</option>
                    <option value="Carpentry">Carpentry</option>
                    <option value="Multiple">Multiple</option>
                  </select>
                  <Button variant="outline" size="sm" onClick={() => { setFile(null); setPreview([]); }}>
                    Change File
                  </Button>
                </div>
              </div>

              <div className="border rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                <div className="bg-muted px-4 py-2 text-xs font-medium flex gap-4 min-w-max">
                  <span className="w-36 shrink-0">Vendor Name</span>
                  <span className="w-24 shrink-0">Trade</span>
                  <span className="w-32 shrink-0">Contact Person</span>
                  <span className="w-28 shrink-0">Phone</span>
                  <span className="w-24 shrink-0">City</span>
                  <span className="w-24 shrink-0">Postal Code</span>
                  <span className="w-40 shrink-0">Email</span>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y">
                  {preview.slice(0, 10).map((vendor, idx) => (
                    <div key={idx} className="px-4 py-2 text-sm flex gap-4 min-w-max">
                      <span className="w-36 shrink-0 font-medium truncate">{vendor.name}</span>
                      <span className="w-24 shrink-0 truncate">{vendor.trade}</span>
                      <span className="w-32 shrink-0 truncate">{vendor.contact_person}</span>
                      <span className="w-28 shrink-0 truncate">{vendor.phone}</span>
                      <span className="w-24 shrink-0 truncate">{vendor.city}</span>
                      <span className="w-24 shrink-0 truncate">{vendor.postal_code}</span>
                      <span className="w-40 shrink-0 truncate">{vendor.email}</span>
                    </div>
                  ))}
                  {preview.length > 10 && (
                    <div className="px-4 py-2 text-xs text-muted-foreground text-center">
                      ...and {preview.length - 10} more vendors
                    </div>
                  )}
                </div>
                </div>
              </div>

              <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>Vendors without a trade will be assigned the default trade selected above. All vendors will be created with "Onboarding" status.</p>
              </div>
            </div>
          ) : (
            /* Results Step */
            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 bg-muted/50 rounded-lg">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-5 h-5 text-green-600" />
                  <span className="text-sm font-medium text-green-700">{results.success} Successful</span>
                </div>
                {results.failed > 0 && (
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 text-red-600" />
                    <span className="text-sm font-medium text-red-700">{results.failed} Failed</span>
                  </div>
                )}
              </div>

              {results.errors.length > 0 && (
                <div className="border rounded-lg overflow-hidden">
                  <div className="bg-muted px-4 py-2 text-xs font-medium">Failed Imports</div>
                  <div className="max-h-48 overflow-y-auto divide-y">
                    {results.errors.map((err, idx) => (
                      <div key={idx} className="px-4 py-2 text-sm flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-medium">Row {err.row}: {err.name}</p>
                          <p className="text-xs text-muted-foreground">{err.error}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-5 border-t bg-muted/30 flex justify-end gap-2">
          {!results && (
            <>
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button onClick={handleUpload} disabled={preview.length === 0 || processing}>
                {processing ? 'Uploading...' : `Upload ${preview.length} Vendor(s)`}
              </Button>
            </>
          )}
          {results && (
            <Button onClick={handleClose}>
              Done
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}