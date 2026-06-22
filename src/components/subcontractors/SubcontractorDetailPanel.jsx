import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Pencil, Mail, Phone, MapPin, UserCircle, FileText, ExternalLink, X, Upload, Loader2, Check } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

const TRADES = ['Plumbing', 'Electrical', 'HVAC', 'General', 'Tile', 'Carpentry', 'Multiple'];

const TRADE_COLORS = {
  Plumbing:    'bg-blue-50 text-blue-700',
  Electrical:  'bg-amber-50 text-amber-700',
  HVAC:        'bg-purple-50 text-purple-700',
  General:     'bg-slate-50 text-slate-700',
  Tile:        'bg-teal-50 text-teal-700',
  Carpentry:   'bg-orange-50 text-orange-700',
  Multiple:    'bg-gray-50 text-gray-700',
};

function InstallerSection({ subcontractor, updateMutation }) {
  const installer = subcontractor.installer || {};
  const [editing, setEditing] = useState(!installer.name);
  const [form, setForm] = useState({ name: installer.name || '', trade: installer.trade || '', email: installer.email || '', phone: installer.phone || '', notes: installer.notes || '' });

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = () => {
    updateMutation.mutate({ installer: form }, {
      onSuccess: () => { toast.success('Installer saved'); setEditing(false); }
    });
  };

  if (!editing && installer.name) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserCircle className="w-5 h-5 text-muted-foreground" />
            <div>
              <p className="text-sm font-semibold">{installer.name}</p>
              {installer.trade && <span className={`text-xs font-medium px-1.5 py-0 rounded ${TRADE_COLORS[installer.trade] || TRADE_COLORS.General}`}>{installer.trade}</span>}
            </div>
          </div>
          <Button variant="outline" size="sm" className="gap-1.5 h-7 text-xs" onClick={() => { setForm({ name: installer.name || '', trade: installer.trade || '', email: installer.email || '', phone: installer.phone || '', notes: installer.notes || '' }); setEditing(true); }}>
            <Pencil className="w-3 h-3" /> Edit
          </Button>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 pl-7">
          {installer.email && <a href={`mailto:${installer.email}`} className="text-sm text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3.5 h-3.5" />{installer.email}</a>}
          {installer.phone && <span className="text-sm text-muted-foreground flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{installer.phone}</span>}
        </div>
        {installer.notes && <p className="text-xs text-muted-foreground pl-7">{installer.notes}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border p-4 bg-muted/10">
      <p className="text-xs font-medium text-muted-foreground">{installer.name ? 'Edit Installer' : 'Add Installer'}</p>
      <div>
        <Label className="text-xs text-muted-foreground mb-1 block">Full Name</Label>
        <Input value={form.name} onChange={e => set('name', e.target.value)} placeholder="Jane Doe" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs text-muted-foreground mb-1 block">Trade</Label>
          <Select value={form.trade} onValueChange={v => set('trade', v)}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>{TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-1 block">Phone</Label>
          <Input value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="(416) 555-0000" />
        </div>
      </div>
      <div>
        <Label className="text-xs text-muted-foreground mb-1 block">Email</Label>
        <Input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="installer@company.com" />
      </div>
      <div>
        <Label className="text-xs text-muted-foreground mb-1 block">Notes</Label>
        <Textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} placeholder="Additional notes..." />
      </div>
      <div className="flex gap-2 justify-end">
        {installer.name && <Button variant="outline" size="sm" onClick={() => setEditing(false)}>Cancel</Button>}
        <Button size="sm" className="gap-1.5" onClick={handleSave} disabled={!form.name.trim() || updateMutation.isPending}>
          <Check className="w-3.5 h-3.5" /> Save
        </Button>
      </div>
    </div>
  );
}

export default function SubcontractorDetailPanel({ subcontractor, onEdit, onClose }) {
  const queryClient = useQueryClient();
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docLabel, setDocLabel] = useState('');

  const updateMutation = useMutation({
    mutationFn: (data) => base44.entities.Subcontractor.update(subcontractor.id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['subcontractors'] }),
  });

  const handleDocUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploadingDoc(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    const newDoc = { name: file.name, label: docLabel || file.name, url: file_url, file_type: file.type, uploaded_date: new Date().toISOString() };
    updateMutation.mutate({ documents: [...(subcontractor.documents || []), newDoc] });
    setDocLabel('');
    setUploadingDoc(false);
    toast.success('Document uploaded');
  };

  const removeDoc = (idx) => {
    updateMutation.mutate({ documents: (subcontractor.documents || []).filter((_, i) => i !== idx) });
  };

  const tradeCls = TRADE_COLORS[subcontractor.trade] || TRADE_COLORS.General;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-5 border-b bg-muted/20">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold">{subcontractor.name}</h2>
              {subcontractor.trade && <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${tradeCls}`}>{subcontractor.trade}</span>}
              {subcontractor.onboarding_status === 'Onboarding' && (
                <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-xs">Onboarding</Badge>
              )}
            </div>
            {subcontractor.region && <p className="text-sm text-muted-foreground mt-0.5">{subcontractor.region}</p>}
          </div>
          <Button variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={() => onEdit(subcontractor)}>
            <Pencil className="w-3.5 h-3.5" /> Edit
          </Button>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
          {subcontractor.contact_person && <span className="text-sm text-muted-foreground flex items-center gap-1"><UserCircle className="w-3.5 h-3.5" />{subcontractor.contact_person}</span>}
          {subcontractor.email && <a href={`mailto:${subcontractor.email}`} className="text-sm text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3.5 h-3.5" />{subcontractor.email}</a>}
          {subcontractor.phone && <span className="text-sm text-muted-foreground flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{subcontractor.phone}</span>}
          {subcontractor.address && <span className="text-sm text-muted-foreground flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{subcontractor.address}</span>}
        </div>
        {subcontractor.notes && <p className="text-xs text-muted-foreground mt-2 pt-2 border-t">{subcontractor.notes}</p>}
      </div>

      {/* Tabs */}
      <Tabs defaultValue="installer" className="flex-1 flex flex-col overflow-hidden">
        <TabsList className="mx-5 mt-4 mb-0 shrink-0">
          <TabsTrigger value="installer" className="gap-1.5"><UserCircle className="w-3.5 h-3.5" />Installer</TabsTrigger>
          <TabsTrigger value="documents" className="gap-1.5"><FileText className="w-3.5 h-3.5" />Documents ({(subcontractor.documents || []).length})</TabsTrigger>
        </TabsList>

        <TabsContent value="installer" className="flex-1 overflow-y-auto p-5 mt-0">
          <InstallerSection subcontractor={subcontractor} updateMutation={updateMutation} />
        </TabsContent>

        <TabsContent value="documents" className="flex-1 overflow-y-auto p-5 mt-0 space-y-3">
          {(subcontractor.documents || []).length === 0 ? (
            <p className="text-sm text-muted-foreground italic">No documents uploaded yet.</p>
          ) : (
            <div className="space-y-2">
              {(subcontractor.documents || []).map((doc, idx) => (
                <div key={idx} className="flex items-center gap-2 p-2.5 rounded-lg border bg-muted/20 text-sm">
                  <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{doc.label || doc.name}</p>
                    {doc.uploaded_date && <p className="text-xs text-muted-foreground">{format(new Date(doc.uploaded_date), 'MMM d, yyyy')}</p>}
                  </div>
                  <a href={doc.url} target="_blank" rel="noreferrer" className="text-primary hover:text-primary/80 shrink-0"><ExternalLink className="w-3.5 h-3.5" /></a>
                  <button onClick={() => removeDoc(idx)} className="text-destructive hover:text-destructive/80 shrink-0"><X className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2 pt-1">
            <input
              className="flex-1 h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={docLabel}
              onChange={e => setDocLabel(e.target.value)}
              placeholder="Label (e.g. Insurance, WSIB)"
            />
            <label className={`flex items-center gap-1.5 px-3 py-2 rounded-md border text-sm cursor-pointer transition-colors ${uploadingDoc ? 'opacity-50 pointer-events-none' : 'hover:bg-muted/60'}`}>
              {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              Upload
              <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={handleDocUpload} />
            </label>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}