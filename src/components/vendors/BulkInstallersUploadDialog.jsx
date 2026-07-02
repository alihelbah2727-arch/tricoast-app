import React, { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Upload, FileText, X, CheckCircle, AlertTriangle, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import * as XLSX from 'xlsx';

// Convert mm/dd/yyyy, m/d/yyyy, or Excel serial number to yyyy-mm-dd ISO format
function toIsoDate(str) {
  if (!str && str !== 0) return '';
  if (typeof str === 'number' || /^\d{5}$/.test(String(str))) {
    const serial = typeof str === 'number' ? str : parseInt(str);
    const date = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(str).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // ISO datetime yyyy-mm-dd HH:mm:ss
  if (/^\d{4}-\d{2}-\d{2}[T ]/.test(s)) return s.substring(0, 10);
  const parts = s.split('/');
  if (parts.length === 3) {
    const [m, d, y] = parts;
    return `${y.padStart(4, '0')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return s;
}

function normalizeRow(row) {
  const firstName = row['first name'] || row.first_name || '';
  const lastName = row['last name'] || row.last_name || '';
  const name = firstName && lastName ? `${firstName} ${lastName}` : (firstName || lastName || row.name || '');
  const rawBadgeExpiry = row['badge expiry date'] || row.badge_expiry_date || row['badge expiry'] || '';
  const badgePrintStatus = row['badge & print status'] || row['badge_print_status'] || '';
  const entuitiveId = row['entuitive id'] || row['entuitive_id'] || '';
  const badgeExpiryIso = toIsoDate(rawBadgeExpiry);
  const home_depot_badges = (entuitiveId || badgeExpiryIso || badgePrintStatus)
    ? [{ badge_number: entuitiveId, expiry_date: badgeExpiryIso, print_status: badgePrintStatus, document_url: '', document_name: '' }]
    : [];
  return {
    name,
    _first_name: firstName,
    _last_name: lastName,
    email: row.email || row['email address'] || '',
    phone: row.cell || row.phone || row['phone number'] || '',
    home_depot_badge_expiry: badgeExpiryIso || undefined,
    home_depot_badges,
    notes: row.notes || '',
    _badge_print_status: badgePrintStatus,
    _entuitive_id: entuitiveId,
  };
}

function parseCSV(text) {
  const lines = text.trim().split('\n').filter(l => l.trim());
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, '').toLowerCase());
  return lines.slice(1).map(line => {
    const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
    const row = {};
    headers.forEach((h, i) => { row[h] = vals[i] || ''; });
    return row;
  }).filter(r => r['first name'] || r['last name'] || r.name || r['full name']);
}

const SAMPLE_CSV = `Entuitive ID,First Name,Last Name,Badge Expiry Date,Cell,Email,Badge & Print Status\nENT-00123,John,Smith,12/31/2026,(416) 555-0001,john@example.com,Active\nENT-00456,Sarah,Lee,09/30/2026,(416) 555-0002,sarah@example.com,Pending`;

export default function BulkInstallersUploadDialog({ open, onClose, vendorId, vendorName, onUploadComplete }) {
  const [parsed, setParsed] = useState([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef();

  const reset = () => { setParsed([]); setFileName(''); setError(''); };
  const handleClose = () => { reset(); onClose(); };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFileName(file.name);
    const isExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls');
    if (isExcel) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const data = new Uint8Array(ev.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const json = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
          if (json.length < 2) { setError('No valid rows found.'); return; }
          const headers = json[0].map(h => String(h).trim().toLowerCase());
          const rows = json.slice(1).map(row => {
            const obj = {};
            headers.forEach((h, i) => { obj[h] = row[i] !== undefined ? row[i] : ''; });
            return obj;
          }).filter(r => r['first name'] || r['last name'] || r.name);
          setParsed(rows.map(normalizeRow));
        } catch {
          setError('Could not parse Excel file.');
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const rows = parseCSV(ev.target.result);
          if (rows.length === 0) { setError('No valid rows found.'); return; }
          setParsed(rows.map(normalizeRow));
        } catch {
          setError('Could not parse file. Please use a CSV format.');
        }
      };
      reader.readAsText(file);
    }
    e.target.value = '';
  };

  const removeRow = (idx) => setParsed(p => p.filter((_, i) => i !== idx));

  const downloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'installers_template.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    if (parsed.length === 0 || !vendorId) return;
    setSaving(true);
    let successCount = 0;
    let errorCount = 0;
    for (const r of parsed) {
      const { _first_name, _last_name, _badge_print_status, _entuitive_id, ...installerData } = r;
      try {
        await base44.entities.Installer.create({ ...installerData, vendor_id: vendorId, is_active: true, is_restricted: false });
        successCount++;
      } catch {
        errorCount++;
      }
    }
    setSaving(false);
    if (successCount > 0) {
      toast.success(`Added ${successCount} installer${successCount !== 1 ? 's' : ''}`);
      onUploadComplete?.();
    }
    if (errorCount > 0) toast.error(`${errorCount} installer${errorCount !== 1 ? 's' : ''} failed`);
    handleClose();
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && handleClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Bulk Upload Installers{vendorName ? ` — ${vendorName}` : ''}</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2">
          {parsed.length === 0 ? (
            <div>
              <label className={`flex flex-col items-center justify-center gap-3 border-2 border-dashed rounded-xl p-10 cursor-pointer transition-colors hover:bg-muted/30 ${error ? 'border-destructive' : 'border-muted-foreground/30'}`}>
                <Upload className="w-8 h-8 text-muted-foreground/50" />
                <div className="text-center">
                  <p className="text-sm font-medium">Click to upload a CSV or Excel file</p>
                  <p className="text-xs text-muted-foreground mt-1">Columns: Entuitive ID, First Name, Last Name, Badge Expiry Date, Cell, Email, Badge &amp; Print Status</p>
                </div>
                <input ref={fileRef} type="file" accept=".csv,.txt,.xlsx,.xls" className="hidden" onChange={handleFile} />
              </label>
              {error && <p className="text-xs text-destructive mt-2 flex items-center gap-1"><AlertTriangle className="w-3 h-3" />{error}</p>}
              <Button variant="ghost" size="sm" className="mt-2 gap-1.5 text-xs text-muted-foreground" onClick={downloadSample}>
                <Download className="w-3 h-3" /> Download sample template
              </Button>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm font-medium">{fileName}</span>
                  <Badge variant="secondary">{parsed.length} installer{parsed.length !== 1 ? 's' : ''}</Badge>
                </div>
                <Button variant="ghost" size="sm" className="text-xs gap-1 h-7" onClick={reset}>
                  <X className="w-3 h-3" /> Change file
                </Button>
              </div>

              <div className="border rounded-lg overflow-hidden overflow-x-auto">
                <table className="w-full text-sm min-w-[700px]">
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="text-left px-3 py-2 font-medium">First Name</th>
                      <th className="text-left px-3 py-2 font-medium">Last Name</th>
                      <th className="text-left px-3 py-2 font-medium">Badge Expiry</th>
                      <th className="text-left px-3 py-2 font-medium">Cell</th>
                      <th className="text-left px-3 py-2 font-medium">Email</th>
                      <th className="text-left px-3 py-2 font-medium">Badge &amp; Print</th>
                      <th className="text-left px-3 py-2 font-medium">Entuitive ID</th>
                      <th className="px-2 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {parsed.map((r, i) => {
                      const badge = r.home_depot_badges?.[0];
                      const expiryDisplay = badge?.expiry_date
                        ? new Date(badge.expiry_date + 'T00:00:00').toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
                        : '—';
                      return (
                        <tr key={i} className="hover:bg-muted/20">
                          <td className="px-3 py-2 font-medium">{r._first_name || <span className="text-muted-foreground">—</span>}</td>
                          <td className="px-3 py-2 font-medium">{r._last_name || <span className="text-muted-foreground">—</span>}</td>
                          <td className="px-3 py-2 text-muted-foreground">{expiryDisplay}</td>
                          <td className="px-3 py-2 text-muted-foreground">{r.phone || '—'}</td>
                          <td className="px-3 py-2 text-muted-foreground">{r.email || '—'}</td>
                          <td className="px-3 py-2 text-muted-foreground">{r._badge_print_status || '—'}</td>
                          <td className="px-3 py-2 text-muted-foreground">{badge?.badge_number || '—'}</td>
                          <td className="px-2 py-2">
                            <button onClick={() => removeRow(i)} className="text-muted-foreground hover:text-destructive"><X className="w-3.5 h-3.5" /></button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t">
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={parsed.length === 0 || saving} className="gap-1.5">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
            {saving ? 'Saving...' : `Add ${parsed.length} Installer${parsed.length !== 1 ? 's' : ''}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}