import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Upload as UploadIcon, X, CheckCircle, AlertCircle, FileText, Download, Loader2 as Loader } from 'lucide-react';
import { toast } from 'sonner';

export default function BulkVendorsUploadDialog({ open, onClose }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [results, setResults] = useState(null);
  const [defaultTrade, setDefaultTrade] = useState('General');

  const mapRow = (row, defTrade) => {
    // Normalize keys to lowercase with underscores
    const r = {};
    Object.keys(row).forEach(k => { r[k.toLowerCase().replace(/\s+/g, '_')] = row[k]; });
    return {
      name: r.name || r.vendor || r.company || r.company_name || '',
      trade: r.trade || r.primary_trade || defTrade,
      contact_person: r.contact_person || r.contact || r.contact_name || '',
      email: r.email || r.email_address || '',
      phone: r.phone || r.phone_number || r.telephone || '',
      address: r.address || r.street_address || '',
      region: r.region || r.province || r.state || '',
      notes: r.notes || r.note || r.comments || '',
    };
  };

  const handleFileSelect = async (e) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    const isCSV = selectedFile.name.endsWith('.csv');
    const isXLSX = selectedFile.name.endsWith('.xlsx') || selectedFile.name.endsWith('.xls');

    if (!isCSV && !isXLSX) {
      toast.error('Please upload a CSV or Excel (.xlsx) file');
      return;
    }

    setFile(selectedFile);
    setParsing(true);

    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file: selectedFile });
      const result = await base44.integrations.Core.ExtractDataFromUploadedFile({
        file_url,
        json_schema: {
          type: 'object',
          properties: {
            rows: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  trade: { type: 'string' },
                  contact_person: { type: 'string' },
                  email: { type: 'string' },
                  phone: { type: 'string' },
                  address: { type: 'string' },
                  region: { type: 'string' },
                  notes: { type: 'string' },
                }
              }
            }
          }
        }
      });

      let rows = [];
      if (result.status === 'success') {
        const output = result.output;
        rows = Array.isArray(output) ? output : (output?.rows || []);
      }

      const data = rows
        .map(r => mapRow(r, defaultTrade))
        .filter(r => r.name);

      if (data.length === 0) {
        toast.error('No valid rows found. Make sure the file has a "name" or "vendor" column.');
      }
      setPreview(data);
    } catch (err) {
      toast.error('Failed to parse file: ' + err.message);
      setFile(null);
    } finally {
      setParsing(false);
    }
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
          {(!file || parsing) ? (
            /* Upload Step */
            <div className="space-y-4">
              <div className="border-2 border-dashed rounded-xl p-8 text-center hover:bg-muted/50 transition-colors">
                {parsing ? (
                  <div className="flex flex-col items-center gap-2">
                    <Loader className="w-10 h-10 text-primary animate-spin" />
                    <p className="text-sm text-muted-foreground">Parsing file, please wait...</p>
                  </div>
                ) : (
                  <>
                    <UploadIcon className="w-12 h-12 text-muted-foreground/50 mx-auto mb-3" />
                    <p className="text-sm font-medium mb-1">Drop your CSV or Excel file here or click to browse</p>
                    <p className="text-xs text-muted-foreground">Required columns: name (or vendor). Supports .csv and .xlsx</p>
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={handleFileSelect}
                      className="hidden"
                      id="file-upload"
                    />
                    <label htmlFor="file-upload">
                      <Button variant="outline" className="mt-3 gap-2" asChild>
                        <span>Choose File</span>
                      </Button>
                    </label>
                  </>
                )}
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
          ) : !results && !parsing ? (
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
                  <Button variant="outline" size="sm" onClick={() => { setFile(null); setPreview([]); setParsing(false); }}>
                    Change File
                  </Button>
                </div>
              </div>

              <div className="border rounded-lg overflow-hidden">
                <div className="bg-muted px-4 py-2 text-xs font-medium grid grid-cols-6 gap-3">
                  <span>Vendor Name</span>
                  <span>Trade</span>
                  <span>Contact Person</span>
                  <span>Phone</span>
                  <span>Address</span>
                  <span>Email</span>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y">
                  {preview.slice(0, 10).map((vendor, idx) => (
                    <div key={idx} className="px-4 py-2 text-sm grid grid-cols-6 gap-3">
                      <span className="font-medium truncate">{vendor.name}</span>
                      <span>{vendor.trade}</span>
                      <span className="truncate">{vendor.contact_person}</span>
                      <span className="truncate">{vendor.phone}</span>
                      <span className="truncate">{vendor.address}</span>
                      <span className="truncate">{vendor.email}</span>
                    </div>
                  ))}
                  {preview.length > 10 && (
                    <div className="px-4 py-2 text-xs text-muted-foreground text-center">
                      ...and {preview.length - 10} more vendors
                    </div>
                  )}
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