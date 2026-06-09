import React, { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Upload, FileText, CheckCircle, XCircle, AlertTriangle, Loader2, Download } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';

const TRADES = ['Plumbing', 'Electrical', 'HVAC', 'General', 'Tile', 'Carpentry'];

export default function BulkInstallersUploadDialog({ open, onClose, vendorId, vendorName, onUploadComplete }) {
  const [step, setStep] = useState('upload'); // 'upload' | 'preview' | 'processing'
  const [file, setFile] = useState(null);
  const [installers, setInstallers] = useState([]);
  const [defaultTrade, setDefaultTrade] = useState('');
  const [processing, setProcessing] = useState(false);
  const [results, setResults] = useState(null);
  const fileInputRef = useRef(null);

  const handleFileUpload = (e) => {
    const uploadedFile = e.target.files[0];
    if (!uploadedFile) return;

    setFile(uploadedFile);
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target.result;
      const lines = text.split('\n').map(l => l.trim()).filter(l => l);
      if (lines.length < 2) {
        toast.error('CSV file appears to be empty or invalid');
        return;
      }

      const headers = lines[0].toLowerCase().split(',').map(h => h.trim());
      const parsed = [];
      const errors = [];

      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map(v => v.trim());
        if (values.length < 2) continue;

        const row = {};
        headers.forEach((h, idx) => { row[h] = values[idx] || ''; });

        const name = row.name || row.fullname || row.installer;
        const email = row.email || '';
        const phone = row.phone || row.contact || '';
        const notes = row.notes || row.certifications || '';

        if (!name) {
          errors.push({ row: i + 1, error: 'Missing name' });
          continue;
        }

        parsed.push({ name, email, phone, notes, _row: i + 1 });
      }

      if (parsed.length === 0) {
        toast.error('No valid installer records found in CSV');
        setFile(null);
        return;
      }

      setInstallers(parsed);
      setStep('preview');
    };
    reader.readAsText(uploadedFile);
  };

  const handleUpload = async () => {
    if (installers.length === 0 || !vendorId) return;

    setProcessing(true);
    setStep('processing');
    const resultsList = [];
    let successCount = 0;
    let errorCount = 0;

    for (const installer of installers) {
      try {
        await base44.entities.Installer.create({
          vendor_id: vendorId,
          name: installer.name,
          trade: defaultTrade || 'General',
          email: installer.email,
          phone: installer.phone,
          notes: installer.notes,
          is_active: true,
          is_restricted: false,
        });
        resultsList.push({ ...installer, status: 'success' });
        successCount++;
      } catch (err) {
        resultsList.push({ ...installer, status: 'error', error: err.message });
        errorCount++;
      }
    }

    setResults({ success: successCount, errors: errorCount, details: resultsList });
    setProcessing(false);
    setStep('results');

    if (successCount > 0) {
      toast.success(`Successfully uploaded ${successCount} installer${successCount > 1 ? 's' : ''}`);
      onUploadComplete?.();
    }
    if (errorCount > 0) {
      toast.error(`${errorCount} installer${errorCount > 1 ? 's' : ''} failed to upload`);
    }
  };

  const downloadTemplate = () => {
    const csv = `name,email,phone,notes
John Doe,john@example.com,(416) 555-0123,Red Seal Certified
Jane Smith,jane@example.com,(647) 555-0456,WSIB & Liability Insurance`;
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'installers-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClose = () => {
    setStep('upload');
    setFile(null);
    setInstallers([]);
    setResults(null);
    setProcessing(false);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && handleClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-primary" />
            Bulk Upload Installers {vendorName && `— ${vendorName}`}
          </DialogTitle>
        </DialogHeader>

        {step === 'upload' && (
          <div className="space-y-4 py-4">
            <Card className="p-6 border-dashed border-2">
              <div className="flex flex-col items-center text-center gap-3">
                <Upload className="w-12 h-12 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">Upload CSV File</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Upload a CSV with columns: name, email, phone, notes
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={downloadTemplate} className="gap-1">
                    <Download className="w-3.5 h-3.5" /> Download Template
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} className="gap-1">
                    <FileText className="w-3.5 h-3.5" /> Select File
                  </Button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
            </Card>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Default Trade (if not specified in CSV)</Label>
              <Select value={defaultTrade} onValueChange={setDefaultTrade}>
                <SelectTrigger>
                  <SelectValue placeholder="Select trade..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={null}>Unspecified</SelectItem>
                  {TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {step === 'preview' && (
          <div className="space-y-4 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" />
                <span className="text-sm font-medium">{file?.name}</span>
                <Badge variant="outline">{installers.length} installers</Badge>
              </div>
              <Button variant="ghost" size="sm" onClick={() => { setFile(null); setInstallers([]); setStep('upload'); }}>
                <XCircle className="w-3.5 h-3.5" />
              </Button>
            </div>

            <div className="max-h-64 overflow-y-auto border rounded-md">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 sticky top-0">
                  <tr>
                    <th className="text-left p-2 font-medium">Name</th>
                    <th className="text-left p-2 font-medium">Email</th>
                    <th className="text-left p-2 font-medium">Phone</th>
                    <th className="text-left p-2 font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {installers.map((inst, idx) => (
                    <tr key={idx} className="border-t">
                      <td className="p-2">{inst.name}</td>
                      <td className="p-2 text-muted-foreground">{inst.email || '-'}</td>
                      <td className="p-2 text-muted-foreground">{inst.phone || '-'}</td>
                      <td className="p-2 text-muted-foreground truncate max-w-[200px]">{inst.notes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Apply Trade to All Installers</Label>
              <Select value={defaultTrade} onValueChange={setDefaultTrade}>
                <SelectTrigger>
                  <SelectValue placeholder="Select trade..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={null}>Keep CSV values (or unspecified)</SelectItem>
                  {TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {step === 'processing' && (
          <div className="flex flex-col items-center justify-center py-12 gap-4">
            <Loader2 className="w-12 h-12 text-primary animate-spin" />
            <p className="text-sm text-muted-foreground">Uploading installers...</p>
          </div>
        )}

        {step === 'results' && (
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-3">
              <Card className="p-4 flex items-center gap-3 bg-emerald-50 border-emerald-200">
                <CheckCircle className="w-8 h-8 text-emerald-600" />
                <div>
                  <p className="text-2xl font-bold text-emerald-700">{results?.success}</p>
                  <p className="text-xs text-emerald-600">Successful</p>
                </div>
              </Card>
              {results?.errors > 0 && (
                <Card className="p-4 flex items-center gap-3 bg-red-50 border-red-200">
                  <XCircle className="w-8 h-8 text-red-600" />
                  <div>
                    <p className="text-2xl font-bold text-red-700">{results?.errors}</p>
                    <p className="text-xs text-red-600">Failed</p>
                  </div>
                </Card>
              )}
            </div>

            {results?.details?.some(r => r.status === 'error') && (
              <div className="max-h-48 overflow-y-auto border rounded-md p-2">
                <p className="text-xs font-medium mb-2 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  Failed Records
                </p>
                {results.details.filter(r => r.status === 'error').map((r, idx) => (
                  <div key={idx} className="text-xs text-red-600 py-1 border-t">
                    Row {r._row}: {r.name} - {r.error}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {step === 'upload' && (
            <Button variant="outline" onClick={handleClose}>Cancel</Button>
          )}
          {step === 'preview' && (
            <>
              <Button variant="outline" onClick={() => { setFile(null); setInstallers([]); setStep('upload'); }}>
                Back
              </Button>
              <Button onClick={handleUpload} disabled={installers.length === 0} className="gap-2">
                <Upload className="w-4 h-4" />
                Upload {installers.length} Installer{installers.length > 1 ? 's' : ''}
              </Button>
            </>
          )}
          {step === 'results' && (
            <Button onClick={handleClose}>Done</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}