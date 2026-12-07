import React, { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { Upload, FileText, CheckCircle2, AlertTriangle, XCircle, Loader2, Download } from 'lucide-react';
import { fetchNextLeadNumber } from '@/lib/leadNumberClient';

// Expected CSV columns (case-insensitive, flexible names)
const COLUMN_MAP = {
  customer_name: ['customer_name', 'name', 'customer name', 'full name', 'fullname', 'client name'],
  email: ['email', 'email address', 'e-mail'],
  phone: ['phone', 'phone number', 'telephone', 'tel', 'mobile'],
  address: ['address', 'full address', 'street address'],
  city: ['city', 'town'],
  postal_code: ['postal_code', 'postal', 'postal code', 'zip', 'zip code'],
  renovation_type: ['renovation_type', 'renovation type', 'reno type', 'type'],
  project_type: ['project_type', 'project type'],
  region: ['region', 'province', 'territory'],
  district: ['district'],
  store_number: ['store_number', 'store number', 'store #', 'store'],
  store_name: ['store_name', 'store name'],
  status: ['status'],
  date_lead_captured: ['date_lead_captured', 'date lead captured', 'lead date', 'capture date', 'date captured'],
  notes: ['notes', 'note', 'comments'],
  source: ['source', 'lead source'],
};

const VALID_RENOVATION_TYPES = [
  '3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build',
  'Full Kitchen Renovation', 'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install',
];
const VALID_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity'];

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, '').toLowerCase());
  const rows = lines.slice(1).map(line => {
    // Handle quoted commas
    const cols = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') { inQuotes = !inQuotes; }
      else if (line[i] === ',' && !inQuotes) { cols.push(current.trim()); current = ''; }
      else { current += line[i]; }
    }
    cols.push(current.trim());
    const row = {};
    headers.forEach((h, i) => { row[h] = cols[i] || ''; });
    return row;
  });
  return { headers, rows };
}

function resolveField(row, fieldKey) {
  const aliases = COLUMN_MAP[fieldKey] || [fieldKey];
  for (const alias of aliases) {
    if (row[alias] !== undefined && row[alias] !== '') return row[alias];
  }
  return '';
}

function mapRow(row) {
  return {
    customer_name: resolveField(row, 'customer_name'),
    email: (resolveField(row, 'email') || '').trim().toLowerCase(),
    phone: resolveField(row, 'phone'),
    address: resolveField(row, 'address'),
    city: resolveField(row, 'city'),
    postal_code: resolveField(row, 'postal_code'),
    renovation_type: resolveField(row, 'renovation_type'),
    project_type: resolveField(row, 'project_type'),
    region: resolveField(row, 'region'),
    district: resolveField(row, 'district'),
    store_number: resolveField(row, 'store_number'),
    store_name: resolveField(row, 'store_name'),
    status: resolveField(row, 'status') || 'New',
    date_lead_captured: resolveField(row, 'date_lead_captured'),
    notes: resolveField(row, 'notes'),
    source: resolveField(row, 'source'),
  };
}

// Auto-assign a lead to a sales rep based on store number first, then region, then all reps
function autoAssignRep(lead, salesReps, existingLeads, assignCounts) {
  if (!salesReps.length) return { assigned_to_email: '', assigned_to_name: '' };

  // 1. Reps with this store in their assigned_stores
  const storeReps = lead.store_number
    ? salesReps.filter(r => (r.assigned_stores || []).includes(lead.store_number))
    : [];
  // 2. Fallback: reps in the same region
  const regionReps = salesReps.filter(r => r.region === lead.region);
  // 3. Final fallback: all reps
  const eligibleReps = storeReps.length > 0 ? storeReps : regionReps.length > 0 ? regionReps : salesReps;

  // Use a live counter that updates as we assign (so bulk import distributes evenly)
  const minRep = eligibleReps.reduce((prev, curr) => {
    const prevCount = (assignCounts[prev.email] || 0) + existingLeads.filter(l => l.assigned_to_email === prev.email).length;
    const currCount = (assignCounts[curr.email] || 0) + existingLeads.filter(l => l.assigned_to_email === curr.email).length;
    return currCount < prevCount ? curr : prev;
  });

  assignCounts[minRep.email] = (assignCounts[minRep.email] || 0) + 1;
  return { assigned_to_email: minRep.email, assigned_to_name: minRep.full_name };
}

const SAMPLE_CSV = `customer_name,email,phone,address,city,postal_code,renovation_type,project_type,region,district,store_number,store_name,date_lead_captured,notes,source
John Smith,john@example.com,416-555-1234,123 Main St,Toronto,M5V 3A8,3PC Bathroom,Supply & Install,Ontario,GTA,7001,Home Depot Toronto,2026-01-15,Interested in spring start,Walk-in
Jane Doe,jane@example.com,604-555-5678,456 Oak Ave,Vancouver,V6B 1A1,Full Kitchen Renovation,Labour Only,British Columbia,Lower Mainland,7002,Home Depot Vancouver,2026-02-01,,Online`;

export default function BulkImportDialog({ open, onClose, existingLeads, salesReps, stores, onImportComplete }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null); // { mapped, warnings }
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null); // { created, skipped, linked }
  const fileRef = useRef();

  const reset = () => { setFile(null); setPreview(null); setResult(null); };
  const handleClose = () => { reset(); onClose(); };

  const handleFile = (f) => {
    if (!f) return;
    setFile(f);
    setResult(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const { rows } = parseCSV(e.target.result);
      const mapped = rows.map(mapRow).filter(r => r.customer_name.trim());
      const warnings = [];

      mapped.forEach((lead, i) => {
        if (!lead.customer_name) warnings.push(`Row ${i + 2}: Missing customer name — skipped`);
        if (lead.renovation_type && !VALID_RENOVATION_TYPES.includes(lead.renovation_type)) {
          warnings.push(`Row ${i + 2}: Unknown renovation type "${lead.renovation_type}" — will be kept as-is`);
        }
        if (lead.status && !VALID_STATUSES.includes(lead.status)) {
          warnings.push(`Row ${i + 2}: Unknown status "${lead.status}" — defaulting to New`);
        }
      });

      setPreview({ mapped, warnings });
    };
    reader.readAsText(f);
  };

  const handleImport = async () => {
    if (!preview?.mapped?.length) return;
    setImporting(true);

    const assignCounts = {};
    let created = 0, skipped = 0, linked = 0;

    // Build a working set of existing leads + leads created during this import for duplicate/parent detection
    const workingLeads = [...existingLeads];

    // L19: one number fetched up front, then counted up per created lead (as leadBulkImport does)
    let nextNumber = parseInt((await fetchNextLeadNumber(base44)) || '0', 10) || 0;

    for (const lead of preview.mapped) {
      if (!lead.customer_name.trim()) { skipped++; continue; }

      // Normalize status
      if (!VALID_STATUSES.includes(lead.status)) lead.status = 'New';

      // Resolve store name from catalog if we have a store_number but no store_name
      if (lead.store_number && !lead.store_name) {
        const store = stores.find(s => s.store_number === lead.store_number);
        if (store) lead.store_name = store.store_name;
      }

      const nameLower = lead.customer_name.toLowerCase().trim();
      const addrLower = lead.address.toLowerCase().trim();

      // Exact duplicate (same name + address) → skip
      const exactDupe = workingLeads.find(l =>
        l.customer_name?.toLowerCase().trim() === nameLower &&
        l.address?.toLowerCase().trim() === addrLower
      );
      if (exactDupe) { skipped++; continue; }

      // Same name, different address → child lead
      const parentLead = nameLower
        ? workingLeads.find(l =>
            l.customer_name?.toLowerCase().trim() === nameLower &&
            !l.parent_lead_id
          )
        : null;

      // Auto-assign rep
      const assignment = autoAssignRep(lead, salesReps, workingLeads, assignCounts);

      const payload = {
        ...lead,
        assigned_to_email: assignment.assigned_to_email,
        assigned_to_name: assignment.assigned_to_name,
        parent_lead_id: parentLead ? parentLead.id : undefined,
        ...(nextNumber && !lead.lead_number ? { lead_number: String(nextNumber++) } : {}),
      };

      const newLead = await base44.entities.Lead.create(payload);
      workingLeads.push(newLead);
      created++;
      if (parentLead) linked++;
    }

    setResult({ created, skipped, linked });
    setImporting(false);
    onImportComplete();
  };

  const downloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'leads_import_sample.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-primary" /> Bulk Import Leads (CSV)
          </DialogTitle>
        </DialogHeader>

        {!result ? (
          <div className="space-y-4">
            {/* Drop zone */}
            <div
              className="border-2 border-dashed border-border rounded-xl p-8 text-center cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-all"
              onClick={() => fileRef.current?.click()}
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); }}
            >
              <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={e => handleFile(e.target.files[0])} />
              <FileText className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
              {file ? (
                <p className="text-sm font-medium text-foreground">{file.name}</p>
              ) : (
                <>
                  <p className="text-sm font-medium">Click or drag a CSV file here</p>
                  <p className="text-xs text-muted-foreground mt-1">Supports standard CSV with headers</p>
                </>
              )}
            </div>

            {/* Sample download */}
            <button onClick={downloadSample} className="flex items-center gap-1.5 text-xs text-primary hover:underline">
              <Download className="w-3.5 h-3.5" /> Download sample CSV template
            </button>

            {/* Preview */}
            {preview && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  {preview.mapped.length} lead{preview.mapped.length !== 1 ? 's' : ''} ready to import
                </div>

                {preview.warnings.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1">
                    <p className="text-xs font-semibold text-amber-700 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" /> Warnings
                    </p>
                    {preview.warnings.map((w, i) => (
                      <p key={i} className="text-xs text-amber-600">{w}</p>
                    ))}
                  </div>
                )}

                {/* Preview table */}
                <div className="border rounded-lg overflow-auto max-h-48">
                  <table className="w-full text-xs">
                    <thead className="bg-muted sticky top-0">
                      <tr>
                        {['Name', 'Email', 'Phone', 'Address', 'City', 'Postal Code', 'Reno Type', 'Project Type', 'Region', 'District', 'Store #', 'Store Name', 'Date Captured', 'Notes', 'Source', 'Status'].map(h => (
                          <th key={h} className="px-3 py-2 text-left font-semibold text-muted-foreground whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {preview.mapped.slice(0, 20).map((lead, i) => (
                        <tr key={i} className="hover:bg-muted/30">
                          <td className="px-3 py-2 font-medium whitespace-nowrap">{lead.customer_name}</td>
                          <td className="px-3 py-2 text-muted-foreground truncate max-w-[120px]">{lead.email || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.phone || '—'}</td>
                          <td className="px-3 py-2 text-muted-foreground truncate max-w-[140px]">{lead.address || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.city || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.postal_code || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.renovation_type || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.project_type || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.region || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.district || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.store_number || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.store_name || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.date_lead_captured || '—'}</td>
                          <td className="px-3 py-2 text-muted-foreground truncate max-w-[140px]">{lead.notes || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.source || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{lead.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {preview.mapped.length > 20 && (
                    <p className="text-xs text-muted-foreground text-center py-2">…and {preview.mapped.length - 20} more rows</p>
                  )}
                </div>

                <p className="text-xs text-muted-foreground">
                  Each lead will be auto-assigned to a sales rep based on store number (then region as fallback), fewest leads first. Exact duplicates (same name + address) will be skipped. Same name, different address will be linked as a child lead.
                </p>
              </div>
            )}
          </div>
        ) : (
          /* Result screen */
          <div className="py-6 text-center space-y-4">
            <CheckCircle2 className="w-14 h-14 text-emerald-500 mx-auto" />
            <h3 className="text-lg font-bold">Import Complete</h3>
            <div className="flex justify-center gap-6">
              <div className="text-center">
                <p className="text-2xl font-bold text-emerald-600">{result.created}</p>
                <p className="text-xs text-muted-foreground">Created</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-primary">{result.linked}</p>
                <p className="text-xs text-muted-foreground">Linked as child</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-muted-foreground">{result.skipped}</p>
                <p className="text-xs text-muted-foreground">Skipped (duplicates)</p>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            {result ? 'Close' : 'Cancel'}
          </Button>
          {!result && (
            <Button
              onClick={handleImport}
              disabled={!preview?.mapped?.length || importing}
              className="gap-2"
            >
              {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {importing ? 'Importing…' : `Import ${preview?.mapped?.length || 0} Leads`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}