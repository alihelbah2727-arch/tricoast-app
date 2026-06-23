import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Upload, Download, X, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';

const TRADES = ['Carpentry', 'Countertops', 'Electrical', 'Glass', 'HVAC', 'Labour', 'Multiple', 'Painting', 'Plumbing', 'Remediation', 'Tile'];
const ONBOARDING_STATUSES = ['Onboarding', 'Active'];

function parseCSV(text) {
  const lines = text.trim().split('\n').filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/__+/g, '_'));
  return lines.slice(1).map(line => {
    const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
    const row = {};
    headers.forEach((h, i) => { row[h] = vals[i] || ''; });
    return row;
  });
}

function parseExcel(buffer) {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  return raw.map(row => {
    const normalized = {};
    Object.keys(row).forEach(k => {
      const key = k.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/__+/g, '_');
      normalized[key] = String(row[k] ?? '').trim();
    });
    return normalized;
  });
}

function normalizeRow(row, allSubcontractors = []) {
  const get = (...keys) => {
    for (const k of keys) {
      const val = row[k] || row[k.replace(/ /g, '_')] || row[k.replace(/_/g, ' ')];
      if (val) return val.trim();
    }
    return '';
  };

  const name = get('name', 'company_name', 'company', 'subcontractor_name', 'subcontractor');
  if (!name) return null;

  const tradeRaw = get('trade', 'trade_type', 'specialty');
  const trade = TRADES.find(t => t.toLowerCase() === tradeRaw.toLowerCase()) || '';

  const onboardingRaw = get('onboarding_status', 'status', 'onboarding');
  const onboarding_status = onboardingRaw ? ONBOARDING_STATUSES.find(s => s.toLowerCase() === onboardingRaw.toLowerCase()) : 'Onboarding';

  const parentName = get('parent_subcontractor', 'parent_company', 'parent');
  const parent = parentName ? allSubcontractors.find(s => s.name.toLowerCase() === parentName.toLowerCase()) : null;

  return {
    name,
    trade,
    contact_person: get('contact_person', 'contact', 'primary_contact'),
    email: get('email', 'contact_email'),
    phone: get('phone', 'phone_number', 'contact_phone'),
    address: get('address'),
    region: get('region'),
    license_number: get('license_number', 'license'),
    hst_number: get('hst_number', 'hst', 'gst'),
    notes: get('notes', 'note'),
    onboarding_status,
    is_active: true,
    compliance_status: 'Pending',
    ...(parent ? { parent_subcontractor_id: parent.id } : {}),
    _parent_name: parentName || '',
  };
}

function downloadTemplate() {
  const headers = ['name', 'trade', 'contact_person', 'email', 'phone', 'address', 'region', 'license_number', 'hst_number', 'onboarding_status', 'parent_subcontractor', 'notes'];
  const examples = [
    headers.join(','),
    ['ABC Plumbing Co', 'Plumbing', 'John Smith', 'john@abcplumbing.com', '416-555-0001', '123 Main St Toronto', 'Ontario', 'LIC-12345', '123456789RT0001', 'Active', '', 'Preferred vendor'].join(','),
    ['XYZ Electric Ltd', 'Electrical', 'Jane Doe', 'jane@xyzelectric.com', '416-555-0002', '456 Oak Ave', 'Ontario', 'LIC-67890', '987654321RT0001', 'Onboarding', '', ''].join(','),
    ['Pro Carpentry', 'Carpentry', 'Mike Brown', 'mike@procarpentry.com', '416-555-0003', '789 Pine Rd', 'Ontario', '', '', 'Active', '', ''].join(','),
  ];
  const csv = examples.join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'subcontractors_template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export default function BulkSubcontractorsUploadDialog({ open, onClose, onSave, isSaving, allSubcontractors = [] }) {
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState([]);
  const [fileName, setFileName] = useState('');

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const isExcel = file.name.match(/\.(xlsx|xls)$/i);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const parsed = isExcel ? parseExcel(ev.target.result) : parseCSV(ev.target.result);
      const normalized = [];
      const errs = [];
      parsed.forEach((row, i) => {
        const n = normalizeRow(row, allSubcontractors);
        if (!n) errs.push(`Row ${i + 2}: missing required "name" field`);
        else normalized.push(n);
      });
      setRows(normalized);
      setErrors(errs);
    };
    if (isExcel) reader.readAsArrayBuffer(file);
    else reader.readAsText(file);
    e.target.value = '';
  };

  const handleSubmit = () => {
    if (!rows.length) return;
    onSave(rows.map(({ _parent_name, ...rest }) => rest));
  };

  const removeRow = (idx) => setRows(r => r.filter((_, i) => i !== idx));

  const reset = () => { setRows([]); setErrors([]); setFileName(''); };

  return (
    <Dialog open={open} onOpenChange={() => { reset(); onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Bulk Upload Subcontractors</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4">
          {/* Upload area */}
          <div className="flex items-center gap-3">
            <label className="flex-1 flex items-center justify-center gap-2 border-2 border-dashed border-muted rounded-lg py-5 cursor-pointer hover:border-primary/50 transition-colors text-sm text-muted-foreground hover:text-foreground">
              <Upload className="w-4 h-4" />
              {fileName ? fileName : 'Click to upload CSV or Excel file'}
              <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handleFile} />
            </label>
            <Button variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={downloadTemplate}>
              <Download className="w-3.5 h-3.5" /> Template
            </Button>
          </div>

          {/* Errors */}
          {errors.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-1">
              {errors.map((e, i) => (
                <p key={i} className="text-xs text-amber-700 flex items-center gap-1.5">
                  <AlertTriangle className="w-3 h-3 shrink-0" />{e}
                </p>
              ))}
            </div>
          )}

          {/* Preview table */}
          {rows.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  {rows.length} subcontractor{rows.length !== 1 ? 's' : ''} ready to import
                </p>
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={reset}>Clear</Button>
              </div>
              <div className="rounded-lg border overflow-x-auto">
                <table className="text-xs w-full">
                  <thead className="bg-muted/50">
                    <tr>
                      {['Name', 'Trade', 'Contact', 'Email', 'Phone', 'Region', 'Status', 'Parent', ''].map(h => (
                        <th key={h} className="text-left px-3 py-2 font-medium text-muted-foreground whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, idx) => (
                      <tr key={idx} className="border-t hover:bg-muted/20">
                        <td className="px-3 py-2 font-medium whitespace-nowrap">{row.name}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{row.trade || '—'}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{row.contact_person || '—'}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{row.email || '—'}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{row.phone || '—'}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{row.region || '—'}</td>
                        <td className="px-3 py-2">
                          <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${row.onboarding_status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'}`}>
                            {row.onboarding_status}
                          </span>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                          {row._parent_name ? (
                            row.parent_subcontractor_id
                              ? <span className="text-emerald-700 font-medium">{row._parent_name}</span>
                              : <span className="text-amber-600" title="Parent not found in existing records">{row._parent_name} ⚠</span>
                          ) : '—'}
                        </td>
                        <td className="px-2 py-2">
                          <button onClick={() => removeRow(idx)} className="text-muted-foreground hover:text-destructive">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {rows.length === 0 && !fileName && (
            <div className="space-y-2 text-xs text-muted-foreground">
              <p>Upload a CSV or Excel (.xlsx) file with columns: <span className="font-mono">name, trade, contact_person, email, phone, address, region, license_number, hst_number, onboarding_status, notes</span>.</p>
              <p>Valid trade values: <span className="font-medium">Carpentry, Countertops, Electrical, Glass, HVAC, Labour, Multiple, Painting, Plumbing, Remediation, Tile</span>.</p>
              <p>Download the template to get started.</p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => { reset(); onClose(); }}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={rows.length === 0 || isSaving} className="gap-1.5">
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            Import {rows.length > 0 ? `${rows.length} Subcontractors` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}