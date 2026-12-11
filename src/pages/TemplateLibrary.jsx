import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Search, Globe, Lock, Trash2, Eye, Plus, FileText, Wrench, Package, BookOpen, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import ReactMarkdown from 'react-markdown';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useResolveUserName } from '@/lib/useResolveUserName';
import { collectAllPages } from '@/lib/kpiPaging';

const RENO_TYPES = ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build', 'Full Kitchen Renovation', 'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install'];

function TemplatePreviewDialog({ template, onClose }) {
  if (!template) return null;
  return (
    <Dialog open={!!template} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-primary" />
            {template.name}
          </DialogTitle>
          <DialogDescription className="flex gap-2 flex-wrap mt-1">
            <Badge variant="outline">{template.renovation_type}</Badge>
            {template.is_global
              ? <Badge variant="secondary" className="gap-1"><Globe className="w-3 h-3" /> Global</Badge>
              : <Badge variant="outline" className="gap-1"><Lock className="w-3 h-3" /> Private</Badge>}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-5">
          {template.description && (
            <div className="text-sm text-muted-foreground prose prose-sm max-w-none">
              <ReactMarkdown>{template.description}</ReactMarkdown>
            </div>
          )}

          <div>
            <h4 className="text-sm font-semibold flex items-center gap-2 mb-2">
              <Wrench className="w-4 h-4 text-primary" /> Services
              <Badge variant="outline" className="text-xs">{template.service_lines?.length || 0}</Badge>
            </h4>
            {template.service_lines?.length > 0 ? (
              <div className="space-y-1.5">
                {template.service_lines.map((line, i) => (
                  <div key={i} className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-sm">
                    <div>
                      <span className="font-medium">{line.line_item_name || '—'}</span>
                      {line.category && <span className="text-xs text-muted-foreground ml-2">({line.category})</span>}
                      {line.is_optional && <Badge variant="outline" className="ml-2 text-xs py-0">Optional</Badge>}
                    </div>
                    <span className="text-muted-foreground text-xs whitespace-nowrap">
                      {line.quantity ?? 1}× ${(line.unit_price ?? 0).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">No service lines in this template.</p>
            )}
          </div>

          <div>
            <h4 className="text-sm font-semibold flex items-center gap-2 mb-2">
              <Package className="w-4 h-4 text-secondary" /> Materials
              <Badge variant="outline" className="text-xs">{template.material_lines?.length || 0}</Badge>
            </h4>
            {template.material_lines?.length > 0 ? (
              <div className="space-y-1.5">
                {template.material_lines.map((line, i) => (
                  <div key={i} className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-sm">
                    <div>
                      <span className="font-medium">{line.material || '—'}</span>
                      {line.sku && <span className="text-xs text-muted-foreground ml-2">SKU: {line.sku}</span>}
                    </div>
                    <span className="text-muted-foreground text-xs whitespace-nowrap">
                      {line.quantity ?? 1}× ${(line.unit_price ?? 0).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">No materials in this template.</p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const EMPTY_TEMPLATE = {
  name: '',
  renovation_type: '',
  description: '',
  is_global: false,
  service_lines: [],
  material_lines: [],
};

function CreateTemplateDialog({ open, onClose, onSaved }) {
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY_TEMPLATE);
  const [saving, setSaving] = useState(false);

  const reset = () => setForm(EMPTY_TEMPLATE);

  const handleClose = () => { reset(); onClose(); };

  const addServiceLine = () => setForm(f => ({ ...f, service_lines: [...f.service_lines, { line_item_name: '', category: '', service_type: '', unit_price: 0, quantity: 1, is_optional: false }] }));
  const updateServiceLine = (i, field, value) => setForm(f => { const lines = [...f.service_lines]; lines[i] = { ...lines[i], [field]: value }; return { ...f, service_lines: lines }; });
  const removeServiceLine = (i) => setForm(f => ({ ...f, service_lines: f.service_lines.filter((_, idx) => idx !== i) }));

  const addMaterialLine = () => setForm(f => ({ ...f, material_lines: [...f.material_lines, { material: '', sku: '', unit_price: 0, quantity: 1 }] }));
  const updateMaterialLine = (i, field, value) => setForm(f => { const lines = [...f.material_lines]; lines[i] = { ...lines[i], [field]: value }; return { ...f, material_lines: lines }; });
  const removeMaterialLine = (i) => setForm(f => ({ ...f, material_lines: f.material_lines.filter((_, idx) => idx !== i) }));

  const handleSave = async () => {
    if (!form.name.trim() || !form.renovation_type) { toast.error('Name and renovation type are required'); return; }
    setSaving(true);
    try {
      await base44.entities.QuoteTemplate.create({ ...form, created_by_email: user?.email });
      toast.success('Template created');
      onSaved();
      handleClose();
    } catch {
      toast.error('Failed to create template');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Plus className="w-4 h-4 text-primary" /> Create Template from Scratch</DialogTitle>
          <DialogDescription>Define a reusable template with service and material lines.</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-5 pr-1">
          {/* Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Template Name *</Label>
              <Input placeholder="e.g. Standard 3PC Bathroom" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Renovation Type *</Label>
              <Select value={form.renovation_type} onValueChange={v => setForm(f => ({ ...f, renovation_type: v }))}>
                <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                <SelectContent>{RENO_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Input placeholder="Optional description of what's included..." value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </div>
          <div className="flex items-center gap-3">
            <Switch checked={form.is_global} onCheckedChange={v => setForm(f => ({ ...f, is_global: v }))} />
            <Label className="cursor-pointer">Make Global (available to all users)</Label>
          </div>

          {/* Service Lines */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-semibold flex items-center gap-1.5"><Wrench className="w-4 h-4 text-primary" /> Service Lines</h4>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={addServiceLine}><Plus className="w-3 h-3" /> Add</Button>
            </div>
            {form.service_lines.length === 0 && <p className="text-xs text-muted-foreground italic">No service lines added yet.</p>}
            <div className="space-y-2">
              {form.service_lines.map((line, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-center border rounded-lg p-2 bg-muted/20">
                  <Input className="col-span-4 h-8 text-xs" placeholder="Line item name" value={line.line_item_name} onChange={e => updateServiceLine(i, 'line_item_name', e.target.value)} />
                  <Input className="col-span-3 h-8 text-xs" placeholder="Category" value={line.category} onChange={e => { updateServiceLine(i, 'category', e.target.value); updateServiceLine(i, 'service_type', e.target.value); }} />
                  <Input className="col-span-2 h-8 text-xs" placeholder="Qty" type="number" value={line.quantity} onChange={e => updateServiceLine(i, 'quantity', parseFloat(e.target.value) || 1)} />
                  <Input className="col-span-2 h-8 text-xs" placeholder="Price" type="number" value={line.unit_price} onChange={e => updateServiceLine(i, 'unit_price', parseFloat(e.target.value) || 0)} />
                  <button className="col-span-1 flex justify-center text-muted-foreground hover:text-destructive" onClick={() => removeServiceLine(i)}><X className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          </div>

          {/* Material Lines */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-semibold flex items-center gap-1.5"><Package className="w-4 h-4 text-secondary" /> Material Lines</h4>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={addMaterialLine}><Plus className="w-3 h-3" /> Add</Button>
            </div>
            {form.material_lines.length === 0 && <p className="text-xs text-muted-foreground italic">No material lines added yet.</p>}
            <div className="space-y-2">
              {form.material_lines.map((line, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-center border rounded-lg p-2 bg-muted/20">
                  <Input className="col-span-4 h-8 text-xs" placeholder="Material name" value={line.material} onChange={e => updateMaterialLine(i, 'material', e.target.value)} />
                  <Input className="col-span-3 h-8 text-xs" placeholder="SKU" value={line.sku} onChange={e => updateMaterialLine(i, 'sku', e.target.value)} />
                  <Input className="col-span-2 h-8 text-xs" placeholder="Qty" type="number" value={line.quantity} onChange={e => updateMaterialLine(i, 'quantity', parseFloat(e.target.value) || 1)} />
                  <Input className="col-span-2 h-8 text-xs" placeholder="Price" type="number" value={line.unit_price} onChange={e => updateMaterialLine(i, 'unit_price', parseFloat(e.target.value) || 0)} />
                  <button className="col-span-1 flex justify-center text-muted-foreground hover:text-destructive" onClick={() => removeMaterialLine(i)}><X className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-4 border-t">
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Create Template'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function TemplateLibrary() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterVisibility, setFilterVisibility] = useState('all');
  const [filterConsultant, setFilterConsultant] = useState('all');
  const resolveName = useResolveUserName();
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['quote-templates-library'],
    queryFn: async () => {
      const me = user;
      // The library counts and groups every template, so the read is walked page
      // by page with the cursor instead of stopping at the first page.
      const { items: all } = await collectAllPages((cursor, pageSize) => base44.entities.QuoteTemplate.list({
        limit: pageSize,
        ...(cursor ? { cursor } : {}),
      }));
      return isAdmin ? all : all.filter(t => t.is_global || t.created_by_email === me.email);
    },
  });

  const consultantEmails = useMemo(
    () => [...new Set(templates.map(t => t.created_by_email?.toLowerCase()).filter(Boolean))]
      .sort((a, b) => String(resolveName(a)).localeCompare(String(resolveName(b)))),
    [templates, resolveName]
  );

  const filtered = useMemo(() => {
    let result = templates;
    if (filterType !== 'all') result = result.filter(t => t.renovation_type === filterType);
    if (filterConsultant !== 'all') result = result.filter(t => t.created_by_email?.toLowerCase() === filterConsultant);
    if (filterVisibility === 'global') result = result.filter(t => t.is_global);
    if (filterVisibility === 'mine') result = result.filter(t => !t.is_global);
    if (search.trim()) {
      const lower = search.toLowerCase();
      result = result.filter(t =>
        t.name.toLowerCase().includes(lower) ||
        t.renovation_type?.toLowerCase().includes(lower) ||
        t.description?.toLowerCase().includes(lower)
      );
    }
    return result;
  }, [templates, filterType, filterConsultant, filterVisibility, search]);

  const grouped = useMemo(() => {
    return filtered.reduce((acc, t) => {
      const key = t.renovation_type || 'Other';
      if (!acc[key]) acc[key] = [];
      acc[key].push(t);
      return acc;
    }, {});
  }, [filtered]);

  const handleDelete = async (id) => {
    setDeletingId(id);
    try {
      await base44.entities.QuoteTemplate.delete(id);
      queryClient.invalidateQueries({ queryKey: ['quote-templates-library'] });
      queryClient.invalidateQueries({ queryKey: ['quote-templates'] });
      toast.success('Template deleted');
    } catch {
      toast.error('Failed to delete template');
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const handleUseTemplate = (template) => {
    sessionStorage.setItem('pendingTemplate', JSON.stringify(template));
    navigate('/quote/new');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-primary" /> Template Library
          </h1>
          <p className="text-sm text-muted-foreground">{templates.length} saved renovation templates</p>
        </div>
        <Button className="gap-2 shrink-0" onClick={() => setCreateOpen(true)}>
          <Plus className="w-4 h-4" /> Create Template
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search templates..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="All renovation types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {RENO_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterConsultant} onValueChange={setFilterConsultant}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="All consultants" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Consultants</SelectItem>
            {consultantEmails.map(email => <SelectItem key={email} value={email}>{resolveName(email)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterVisibility} onValueChange={setFilterVisibility}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Visibility" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Templates</SelectItem>
            <SelectItem value="global">Global Only</SelectItem>
            <SelectItem value="mine">My Templates</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center gap-4">
          <FileText className="w-12 h-12 text-muted-foreground/40" />
          <div>
            <p className="text-lg font-medium text-muted-foreground">No templates found</p>
            <p className="text-sm text-muted-foreground mt-1">
              {templates.length === 0
                ? 'Save a template from inside a quote using the "Save as Template" button.'
                : 'Try adjusting your search or filters.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {Object.entries(grouped).map(([renoType, items]) => (
            <div key={renoType}>
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-2">
                <Wrench className="w-3.5 h-3.5" /> {renoType}
                <Badge variant="outline" className="text-xs font-normal">{items.length}</Badge>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {items.map(template => (
                  <Card key={template.id} className="flex flex-col hover:shadow-md transition-shadow">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm leading-tight truncate">{template.name}</p>
                          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                            {template.is_global
                              ? <Badge variant="secondary" className="text-xs py-0 gap-1"><Globe className="w-2.5 h-2.5" /> Global</Badge>
                              : <Badge variant="outline" className="text-xs py-0 gap-1"><Lock className="w-2.5 h-2.5" /> Private</Badge>}
                            <Badge variant="outline" className="text-xs py-0">{template.service_lines?.length || 0} svc</Badge>
                            <Badge variant="outline" className="text-xs py-0">{template.material_lines?.length || 0} mat</Badge>
                          </div>
                        </div>
                      </div>
                      {template.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                          {template.description.replace(/<[^>]+>/g, '').trim()}
                        </p>
                      )}
                    </CardHeader>
                    <CardContent className="mt-auto pt-0 flex gap-2">
                      <Button
                        size="sm"
                        className="flex-1 h-8 text-xs gap-1.5"
                        onClick={() => handleUseTemplate(template)}
                      >
                        <Plus className="w-3 h-3" /> Use Template
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 w-8 p-0"
                        onClick={() => setPreviewTemplate(template)}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Button>
                      {(isAdmin || !template.is_global) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                          disabled={deletingId === template.id}
                          onClick={() => setConfirmDeleteId(template.id)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <TemplatePreviewDialog template={previewTemplate} onClose={() => setPreviewTemplate(null)} />
      <CreateTemplateDialog open={createOpen} onClose={() => setCreateOpen(false)} onSaved={() => { queryClient.invalidateQueries({ queryKey: ['quote-templates-library'] }); queryClient.invalidateQueries({ queryKey: ['quote-templates'] }); }} />

      <AlertDialog open={!!confirmDeleteId} onOpenChange={() => setConfirmDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Template</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this template? This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => handleDelete(confirmDeleteId)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}