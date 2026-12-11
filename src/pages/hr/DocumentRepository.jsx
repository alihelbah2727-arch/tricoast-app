import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Upload, Search, FileText, Trash2, Download, FolderOpen,
  Loader2, Filter, Eye, X, ChevronDown
} from 'lucide-react';
import { format } from 'date-fns';
import { collectAllPages } from '@/lib/kpiPaging';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

const CATEGORIES = [
  'All',
  'Signed Contract',
  'Offer Letter',
  'NDA',
  'Tax Form',
  'ID / Verification',
  'Policy Document',
  'Onboarding Document',
  'Certification',
  'Performance Review',
  'Termination',
  'WSIB / WorkSafeBC / WCB / CNESST',
  'Certificate of Insurance',
  'Renovator License',
  'HST',
  'Other',
];

const CATEGORY_COLORS = {
  'Signed Contract':    'bg-emerald-100 text-emerald-700',
  'Offer Letter':       'bg-blue-100 text-blue-700',
  'NDA':                'bg-purple-100 text-purple-700',
  'Tax Form':           'bg-amber-100 text-amber-700',
  'ID / Verification':  'bg-slate-100 text-slate-700',
  'Policy Document':    'bg-indigo-100 text-indigo-700',
  'Onboarding Document':'bg-teal-100 text-teal-700',
  'Certification':      'bg-cyan-100 text-cyan-700',
  'Performance Review': 'bg-orange-100 text-orange-700',
  'Termination':        'bg-red-100 text-red-700',
  'WSIB / WorkSafeBC / WCB / CNESST':  'bg-rose-100 text-rose-700',
  'Certificate of Insurance':         'bg-lime-100 text-lime-700',
  'Renovator License':                 'bg-sky-100 text-sky-700',
  'HST':                              'bg-violet-100 text-violet-700',
  'Other':              'bg-gray-100 text-gray-700',
};

// Categories that renew quarterly — only the newest company-wide file is kept.
const RENEWAL_CATEGORIES = ['WSIB / WorkSafeBC / WCB / CNESST'];

function UploadDocumentPanel({ employees, docs, onUploaded }) {
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({ employee_id: '', category: 'Signed Contract', notes: '' });

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    // Compliance certificates are renewed quarterly, not archived: the newest
    // company-wide file replaces every older copy in the same category.
    const isRenewal = RENEWAL_CATEGORIES.includes(form.category) && !form.employee_id;
    const replaced = isRenewal
      ? docs.filter(d => d.category === form.category && !d.employee_id)
      : [];
    if (replaced.length > 0) {
      const ok = confirm(
        `"${file.name}" will replace ${replaced.length} existing ${form.category} file${replaced.length !== 1 ? 's' : ''}. Only the newest copy is kept. Continue?`
      );
      if (!ok) return;
    }

    setUploading(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    await base44.entities.HRDocument.create({
      employee_id: form.employee_id || null,
      employee_name: form.employee_id
        ? employees.find(emp => emp.id === form.employee_id)?.full_name || ''
        : '',
      category: form.category,
      file_name: file.name,
      file_url,
      file_type: file.type,
      file_size: file.size,
      notes: form.notes || '',
      uploaded_date: new Date().toISOString().split('T')[0],
    });
    if (replaced.length > 0) {
      await Promise.all(replaced.map(d => base44.entities.HRDocument.delete(d.id)));
    }
    setUploading(false);
    toast.success(
      replaced.length > 0
        ? `${file.name} uploaded — ${replaced.length} previous file${replaced.length !== 1 ? 's' : ''} removed`
        : `${file.name} uploaded`
    );
    onUploaded();
  };

  return (
    <Card className="p-5 space-y-4">
      <h3 className="font-semibold text-sm flex items-center gap-2">
        <Upload className="w-4 h-4 text-primary" /> Upload Document
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Category</label>
          <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {CATEGORIES.filter(c => c !== 'All').map(c => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Employee (optional)</label>
          <Select value={form.employee_id} onValueChange={v => setForm(f => ({ ...f, employee_id: v }))}>
            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="General / All Staff" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={null}>General / All Staff</SelectItem>
              {employees.map(emp => (
                <SelectItem key={emp.id} value={emp.id}>{emp.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
          <Input
            placeholder="Optional notes..."
            value={form.notes}
            onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
            className="h-8 text-xs"
          />
        </div>
      </div>
      <label className={`flex items-center justify-center gap-2 w-full py-3 border-2 border-dashed rounded-lg cursor-pointer transition-colors text-sm font-medium ${uploading ? 'opacity-50 pointer-events-none border-muted' : 'border-primary/40 hover:border-primary hover:bg-primary/5 text-primary'}`}>
        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
        {uploading ? 'Uploading...' : 'Click to select file'}
        <input type="file" className="hidden" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={handleFile} disabled={uploading} />
      </label>
    </Card>
  );
}

export default function DocumentRepository() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [employeeFilter, setEmployeeFilter] = useState('All');

  const { data: docs = [], isLoading } = useQuery({
    queryKey: ['hr-documents'],
    queryFn: () => base44.entities.HRDocument.list('-created_date', 500),
  });

  // The employee picker and filter need every employee, so the read is walked
  // page by page with the cursor.
  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Employee.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const filtered = useMemo(() => {
    return docs.filter(d => {
      const matchSearch = !search || d.file_name?.toLowerCase().includes(search.toLowerCase()) || d.employee_name?.toLowerCase().includes(search.toLowerCase()) || d.notes?.toLowerCase().includes(search.toLowerCase());
      const matchCat = categoryFilter === 'All' || d.category === categoryFilter;
      const matchEmp = employeeFilter === 'All' || (employeeFilter === 'general' ? !d.employee_id : d.employee_id === employeeFilter);
      return matchSearch && matchCat && matchEmp;
    });
  }, [docs, search, categoryFilter, employeeFilter]);

  const handleDelete = async (doc) => {
    if (!confirm(`Delete "${doc.file_name}"?`)) return;
    await base44.entities.HRDocument.delete(doc.id);
    queryClient.invalidateQueries({ queryKey: ['hr-documents'] });
    toast.success('Document deleted');
  };

  const grouped = useMemo(() => {
    const map = {};
    filtered.forEach(d => {
      const key = d.category || 'Other';
      if (!map[key]) map[key] = [];
      map[key].push(d);
    });
    return map;
  }, [filtered]);

  const isImage = (doc) => doc.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/i.test(doc.file_name);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Document Repository</h1>
        <p className="text-sm text-muted-foreground mt-1">Centralized storage for signed contracts, onboarding documents, and HR records.</p>
      </div>

      <UploadDocumentPanel employees={employees} docs={docs} onUploaded={() => queryClient.invalidateQueries({ queryKey: ['hr-documents'] })} />

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search by filename, employee, or notes..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9 h-9" />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-full sm:w-48 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={employeeFilter} onValueChange={setEmployeeFilter}>
            <SelectTrigger className="w-full sm:w-48 h-9 text-sm"><SelectValue placeholder="All Employees" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Employees</SelectItem>
              <SelectItem value="general">General / Company-wide</SelectItem>
              {employees.map(emp => (
                <SelectItem key={emp.id} value={emp.id}>{emp.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <FolderOpen className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground">No documents found</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {Object.entries(grouped).map(([category, items]) => (
            <div key={category}>
              <div className="flex items-center gap-2 mb-3">
                <span className={`px-2.5 py-1 rounded-md text-xs font-semibold ${CATEGORY_COLORS[category] || 'bg-gray-100 text-gray-700'}`}>{category}</span>
                <span className="text-xs text-muted-foreground">{items.length} file{items.length !== 1 ? 's' : ''}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {items.map(doc => (
                  <Card key={doc.id} className="p-4 flex flex-col gap-3 hover:shadow-md transition-shadow">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4 text-muted-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate" title={doc.file_name}>{doc.file_name}</p>
                        {doc.employee_name ? (
                          <p className="text-xs text-primary font-medium mt-0.5">{doc.employee_name}</p>
                        ) : (
                          <p className="text-xs text-muted-foreground mt-0.5">Company-wide</p>
                        )}
                        {doc.notes && <p className="text-xs text-muted-foreground mt-1 truncate">{doc.notes}</p>}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground border-t pt-2">
                      <span>{doc.uploaded_date ? format(new Date(doc.uploaded_date), 'MMM d, yyyy') : '—'}</span>
                      {doc.file_size && <span>{(doc.file_size / 1024).toFixed(0)} KB</span>}
                    </div>
                    <div className="flex gap-2">
                      <a href={doc.file_url} target="_blank" rel="noopener noreferrer" className="flex-1">
                        <Button variant="outline" size="sm" className="w-full h-7 text-xs gap-1.5">
                          <Eye className="w-3 h-3" /> View
                        </Button>
                      </a>
                      <a href={doc.file_url} download={doc.file_name} className="flex-1">
                        <Button variant="outline" size="sm" className="w-full h-7 text-xs gap-1.5">
                          <Download className="w-3 h-3" /> Download
                        </Button>
                      </a>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => handleDelete(doc)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}