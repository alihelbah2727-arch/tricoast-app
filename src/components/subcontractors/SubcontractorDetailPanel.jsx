import React, { useState, useEffect } from 'react';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Pencil, Mail, Phone, MapPin, UserCircle, FileText, ExternalLink, X, Upload, Loader2, Check, Plus, Trash2, ShieldCheck, AlertTriangle, Send, CalendarClock, Users, GitBranch, Building2, ClipboardList, Paperclip, ChevronRight, CornerDownRight, Eye, Award, BadgeCheck, Archive, ArchiveRestore, PowerOff, MessageSquare, Search } from 'lucide-react';
import DateInput from '@/components/ui/DateInput';
import BulkInstallersUploadDialog from '@/components/subcontractors/BulkInstallersUploadDialog';
import BulkBadgeUploadDialog from '@/components/subcontractors/BulkBadgeUploadDialog';
import InstallerCalendar from '@/components/subcontractors/InstallerCalendar';
import OnboardingChecklist from '@/components/subcontractors/OnboardingChecklist';
import { toast } from 'sonner';
import { format } from 'date-fns';
import CredentialFormDialog from '@/components/vendors/CredentialFormDialog';
import CredentialBadge from '@/components/vendors/CredentialBadge';
import { effectiveWsib, effectiveLiability } from '@/lib/complianceStatus';
import RequestDocumentsDialog from '@/components/subcontractors/RequestDocumentsDialog';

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


function DocPreviewModal({ doc, onClose }) {
  const [signedUrl, setSignedUrl] = useState(null);
  const [loadingUrl, setLoadingUrl] = useState(true);

  useEffect(() => {
    if (!doc?.url) return;
    setLoadingUrl(true);
    const isPublic = doc.url.startsWith('http://') || doc.url.startsWith('https://');
    if (isPublic) {
      setSignedUrl(doc.url);
      setLoadingUrl(false);
    } else {
      base44.integrations.Core.CreateFileSignedUrl({ file_uri: doc.url, expires_in: 600 })
        .then(res => setSignedUrl(res.signed_url))
        .catch(() => setSignedUrl(doc.url))
        .finally(() => setLoadingUrl(false));
    }
  }, [doc?.url]);

  if (!doc) return null;
  const nameToCheck = doc.name || doc.url || '';
  const isImage = /\.(jpg|jpeg|png|gif|webp)$/i.test(nameToCheck) || /\.(jpg|jpeg|png|gif|webp)$/i.test(doc.url || '');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-2xl w-full max-w-3xl mx-4 flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <p className="text-sm font-semibold">{doc.type}{doc.name ? ` — ${doc.name}` : ''}</p>
          <div className="flex items-center gap-2">
            {signedUrl && (
              <a href={signedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                <ExternalLink className="w-3.5 h-3.5" /> Open in new tab
              </a>
            )}
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground p-1"><X className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="flex-1 overflow-auto max-h-[80vh] bg-muted/20">
          {loadingUrl ? (
            <div className="flex items-center justify-center h-[75vh]">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          ) : isImage ? (
            <div className="p-4 flex items-center justify-center">
              <img src={signedUrl} alt={doc.type} className="max-w-full max-h-[75vh] object-contain rounded" />
            </div>
          ) : (
            <iframe src={signedUrl} title={doc.type} className="w-full h-[75vh] border-0" />
          )}
        </div>
      </div>
    </div>
  );
}

function InstallerRoster({ subcontractor, updateMutation, onBulkUpload }) {
  const queryClient = useQueryClient();
  const [previewDoc, setPreviewDoc] = useState(null);
  const { data: freshSub } = useQuery({
    queryKey: ['subcontractors'],
    select: (data) => data?.find(s => s.id === subcontractor.id),
    enabled: !!subcontractor.id,
  });

  // Also fetch standalone Installer entity records linked to this subcontractor
  const { data: entityInstallers = [] } = useQuery({
    queryKey: ['installers', subcontractor.id],
    queryFn: () => base44.entities.Installer.filter({ vendor_id: subcontractor.id }),
    enabled: !!subcontractor.id,
  });

  const embeddedInstallers = (freshSub || subcontractor).installers || [];
  // Merge: entity records take precedence (they have full badge data); fall back to embedded
  const entityNames = new Set(entityInstallers.map(i => i.name?.toLowerCase()));
  const embeddedOnly = embeddedInstallers.filter(i => !entityNames.has(i.name?.toLowerCase()));
  const installers = [...entityInstallers, ...embeddedOnly];

  // Only installers typed onto the company itself belong in its embedded list. An installer
  // with its own record keeps its full details (vendor link, active/restricted flags, dates)
  // there, so saving the merged roster back would drop those fields.
  const embeddedForSave = () => {
    const raw = (freshSub || subcontractor).installers || [];
    const names = new Set(entityInstallers.map(i => i.name?.toLowerCase()));
    return raw.filter(i => !names.has(i.name?.toLowerCase()));
  };

  // Installer search: match name, trade, email, phone, badge number, or badge status label
  const badgeStatusText = (inst) => {
    const badges = inst.home_depot_badges || [];
    if (badges.length === 0 && !inst.home_depot_badge_expiry && !inst.home_depot_badge_document_url) return 'no badge';
    const parts = [];
    badges.forEach(b => {
      if (b.badge_number) parts.push(b.badge_number);
      if (b.expiry_date) {
        const d = new Date(b.expiry_date + 'T00:00:00');
        const daysLeft = Math.ceil((d - new Date()) / 86400000);
        parts.push(daysLeft < 0 ? 'expired' : daysLeft <= 30 ? 'expiring' : 'active');
      }
    });
    if (parts.length === 0 && inst.home_depot_badge_expiry) {
      const d = new Date(inst.home_depot_badge_expiry + 'T00:00:00');
      const daysLeft = Math.ceil((d - new Date()) / 86400000);
      parts.push(daysLeft < 0 ? 'expired' : daysLeft <= 30 ? 'expiring' : 'active');
    }
    return parts.join(' ');
  };
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [uploadingBadge, setUploadingBadge] = useState(false);
  const [bulkBadgesOpen, setBulkBadgesOpen] = useState(false);
  const [viewingDocs, setViewingDocs] = useState(null); // installer index for doc viewer
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [installerSearch, setInstallerSearch] = useState('');
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [newForm, setNewForm] = useState({ first_name: '', last_name: '', name: '', trade: '', email: '', phone: '', notes: '', capacity: 5, current_job_count: 0, liability_insurance_expiry: '', wsib_expiry: '', license_expiry: '', home_depot_badges: [] });
  const setN = (k, v) => setNewForm(f => ({ ...f, [k]: typeof v === 'function' ? v(f[k]) : v }));

  const searchTerm = installerSearch.trim().toLowerCase();
  const filteredInstallers = searchTerm
    ? installers.filter(i => {
        const hay = [i.name, i.trade, i.email, i.phone, badgeStatusText(i)].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(searchTerm);
      })
    : installers;


  const handleAdd = () => {
    const fullName = `${newForm.first_name} ${newForm.last_name}`.trim();
    if (!fullName) return;
    updateMutation.mutate({ installers: [...embeddedForSave(), { ...newForm, name: fullName }] }, {
      onSuccess: () => { toast.success('Installer added'); setAdding(false); setNewForm({ first_name: '', last_name: '', name: '', trade: '', email: '', phone: '', notes: '', capacity: 5, current_job_count: 0, liability_insurance_expiry: '', wsib_expiry: '', license_expiry: '', home_depot_badges: [] }); }
    });
  };

  const handleSave = () => {
    const fullName = `${newForm.first_name} ${newForm.last_name}`.trim();
    if (!fullName) return;
    const inst = installers[editing];
    const resetForm = () => { toast.success('Installer updated'); setEditing(null); setNewForm({ first_name: '', last_name: '', name: '', trade: '', email: '', phone: '', notes: '', capacity: 5, current_job_count: 0, liability_insurance_expiry: '', wsib_expiry: '', license_expiry: '', home_depot_badges: [] }); };

    if (inst?.id && entityInstallers.find(e => e.id === inst.id)) {
      // Entity-backed installer — save to Installer entity; sync flat badge fields from first badge entry
      const firstBadge = newForm.home_depot_badges?.[0];
      const entityUpdate = {
        name: fullName,
        trade: newForm.trade,
        email: newForm.email,
        phone: newForm.phone,
        notes: newForm.notes,
        capacity: newForm.capacity,
        liability_insurance_expiry: newForm.liability_insurance_expiry || undefined,
        wsib_expiry: newForm.wsib_expiry || undefined,
        license_expiry: newForm.license_expiry || undefined,
        home_depot_badge_expiry: firstBadge?.expiry_date || undefined,
        home_depot_badge_document_url: firstBadge?.document_url || undefined,
        home_depot_badge_document_name: firstBadge?.document_name || undefined,
        home_depot_badges: newForm.home_depot_badges,
      };
      base44.entities.Installer.update(inst.id, entityUpdate).then(() => {
        queryClient.invalidateQueries({ queryKey: ['installers', subcontractor.id] });
        resetForm();
      });
    } else {
      // Embedded installer — save to subcontractor array
      const targetName = inst?.name?.toLowerCase();
      const updated = embeddedForSave().map(ei => (ei.name?.toLowerCase() === targetName ? { ...newForm, name: fullName } : ei));
      updateMutation.mutate({ installers: updated }, { onSuccess: resetForm });
    }
  };

  const handleRemove = async (idx) => {
    if (!window.confirm('Remove this installer? This cannot be undone.')) return;
    const inst = installers[idx];
    const isEntityBacked = !!inst?.id && entityInstallers.some(e => e.id === inst.id);
    if (isEntityBacked) {
      try {
        await base44.entities.Installer.delete(inst.id);
        queryClient.invalidateQueries({ queryKey: ['installers', subcontractor.id] });
        toast.success('Installer removed');
      } catch {
        toast.error('Failed to remove installer');
      }
    } else {
      const embeddedUpdated = embeddedForSave().filter(ei => ei.name !== inst.name);
      updateMutation.mutate({ installers: embeddedUpdated }, {
        onSuccess: () => toast.success('Installer removed'),
      });
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Delete ${selectedIds.size} installer(s)? This cannot be undone.`)) return;
    setBulkDeleting(true);
    const toDelete = installers.filter((inst, idx) => selectedIds.has(inst.id || `embedded-${idx}`));
    const entityOnes = toDelete.filter(inst => inst.id && entityInstallers.some(e => e.id === inst.id));
    const embeddedOnes = toDelete.filter(inst => !(inst.id && entityInstallers.some(e => e.id === inst.id)));

    try {
      await Promise.all(entityOnes.map(inst => base44.entities.Installer.delete(inst.id)));
      if (embeddedOnes.length > 0) {
        const embeddedNames = new Set(embeddedOnes.map(i => i.name));
        const embeddedUpdated = embeddedForSave().filter(ei => !embeddedNames.has(ei.name));
        await new Promise((res, rej) => updateMutation.mutate({ installers: embeddedUpdated }, { onSuccess: res, onError: rej }));
      }
      queryClient.invalidateQueries({ queryKey: ['installers', subcontractor.id] });
      toast.success(`${toDelete.length} installer(s) deleted`);
      setSelectedIds(new Set());
    } catch {
      toast.error('Failed to delete some installers');
    } finally {
      setBulkDeleting(false);
    }
  };

  const toggleSelect = (key) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const allKeys = installers.map((inst, idx) => inst.id || `embedded-${idx}`);
  const allSelected = allKeys.length > 0 && allKeys.every(k => selectedIds.has(k));
  const toggleAll = () => {
    if (allSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(allKeys));
  };

  const startEdit = (idx) => {
    setEditing(idx);
    const inst = installers[idx];
    const nameParts = (inst.name || '').split(' ');
    const first_name = nameParts[0] || '';
    const last_name = nameParts.slice(1).join(' ') || '';

    // If this is an entity-backed installer with flat badge fields, seed home_depot_badges from them
    let badges = inst.home_depot_badges || [];
    if (badges.length === 0 && (inst.home_depot_badge_expiry || inst.home_depot_badge_document_url)) {
      badges = [{ installer_name: inst.name, badge_number: '', expiry_date: inst.home_depot_badge_expiry || '', print_status: '', document_url: inst.home_depot_badge_document_url || '', document_name: inst.home_depot_badge_document_name || '' }];
    }

    setNewForm({ ...inst, first_name, last_name, capacity: inst.capacity ?? 5, current_job_count: inst.current_job_count ?? 0, liability_insurance_expiry: inst.liability_insurance_expiry || '', wsib_expiry: inst.wsib_expiry || '', license_expiry: inst.license_expiry || '', home_depot_badges: badges });
    setAdding(false);
  };

  const getInstallerDocuments = (installer) => {
    const docs = [];
    // Handle multiple Home Depot badges (embedded array)
    if (installer.home_depot_badges && installer.home_depot_badges.length > 0) {
      installer.home_depot_badges.forEach((badge, idx) => {
        const d = badge.expiry_date ? new Date(badge.expiry_date + 'T00:00:00') : null;
        const daysLeft = d ? Math.ceil((d - new Date()) / 86400000) : null;
        const docUrl = badge.document_url || installer.home_depot_badge_document_url || null;
        const docName = badge.document_name || installer.home_depot_badge_document_name || null;
        docs.push({
          type: `Home Depot Badge${installer.home_depot_badges.length > 1 ? ` ${idx + 1}` : ''}`,
          url: docUrl,
          name: docName,
          expiry: badge.expiry_date || null,
          daysLeft,
          icon: BadgeCheck,
          badgeNumber: badge.badge_number || null
        });
      });
    } else if (installer.home_depot_badge_expiry || installer.home_depot_badge_document_url) {
      // Installer entity record with flat badge fields
      const d = installer.home_depot_badge_expiry ? new Date(installer.home_depot_badge_expiry + 'T00:00:00') : null;
      const daysLeft = d ? Math.ceil((d - new Date()) / 86400000) : null;
      docs.push({
        type: 'Home Depot Badge',
        url: installer.home_depot_badge_document_url || null,
        name: installer.home_depot_badge_document_name || null,
        expiry: installer.home_depot_badge_expiry || null,
        daysLeft,
        icon: BadgeCheck,
        badgeNumber: null
      });
    }
    if (installer.liability_insurance_expiry) {
      const d = new Date(installer.liability_insurance_expiry);
      const daysLeft = Math.ceil((d - new Date()) / 86400000);
      docs.push({ type: 'Liability Insurance', url: null, name: null, expiry: installer.liability_insurance_expiry, daysLeft, icon: ShieldCheck });
    }
    if (installer.wsib_expiry) {
      const d = new Date(installer.wsib_expiry);
      const daysLeft = Math.ceil((d - new Date()) / 86400000);
      docs.push({ type: 'WSIB', url: null, name: null, expiry: installer.wsib_expiry, daysLeft, icon: FileText });
    }
    if (installer.license_expiry) {
      const d = new Date(installer.license_expiry);
      const daysLeft = Math.ceil((d - new Date()) / 86400000);
      docs.push({ type: 'License', url: null, name: null, expiry: installer.license_expiry, daysLeft, icon: Award });
    }
    return docs;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h4 className="text-sm font-semibold">Installers / Technicians</h4>
        <div className="flex gap-2 items-center">
          {selectedIds.size > 0 && (
            <Button
              variant="destructive"
              size="sm"
              className="h-7 text-xs gap-1"
              onClick={handleBulkDelete}
              disabled={bulkDeleting}
            >
              {bulkDeleting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
              Delete {selectedIds.size} selected
            </Button>
          )}
          <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={onBulkUpload}>
            <Upload className="w-3 h-3" /> Bulk Upload
          </Button>
          <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => setBulkBadgesOpen(true)} disabled={installers.length === 0}>
            <BadgeCheck className="w-3 h-3" /> Badges
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setAdding(a => !a)}>
            <Plus className="w-3 h-3" /> Add One
          </Button>
        </div>
      </div>

      {(adding || editing !== null) && (
        <div className="rounded-lg border p-4 bg-muted/10 space-y-3">
          <p className="text-xs font-medium text-muted-foreground">{editing !== null ? 'Edit Installer' : 'New Installer'}</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">First Name *</Label>
              <Input value={newForm.first_name} onChange={e => setN('first_name', e.target.value)} placeholder="John" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Last Name *</Label>
              <Input value={newForm.last_name} onChange={e => setN('last_name', e.target.value)} placeholder="Smith" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Trade</Label>
              <Select value={newForm.trade} onValueChange={v => setN('trade', v)}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Email</Label>
              <Input type="email" value={newForm.email} onChange={e => setN('email', e.target.value)} placeholder="installer@company.com" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Phone</Label>
              <Input value={newForm.phone} onChange={e => setN('phone', e.target.value)} placeholder="(416) 555-0000" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Liability Insurance Expiry</Label>
              <Input type="date" value={newForm.liability_insurance_expiry} onChange={e => setN('liability_insurance_expiry', e.target.value)} />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">WSIB Expiry</Label>
              <Input type="date" value={newForm.wsib_expiry} onChange={e => setN('wsib_expiry', e.target.value)} />
            </div>
            <div className="col-span-2">
              <Label className="text-xs text-muted-foreground mb-1 block">License Expiry</Label>
              <Input type="date" value={newForm.license_expiry} onChange={e => setN('license_expiry', e.target.value)} />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Job Capacity</Label>
              <Input type="number" value={newForm.capacity} onChange={e => setN('capacity', parseInt(e.target.value) || 0)} placeholder="5" min="0" />
              <p className="text-xs text-muted-foreground mt-1">Max simultaneous jobs</p>
            </div>
          </div>
          <div className="col-span-2 pt-1 border-t">
            <div className="flex items-center justify-between mb-2">
              <Label className="text-xs font-semibold text-muted-foreground">Home Depot Badges</Label>
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => setN('home_depot_badges', [...(newForm.home_depot_badges || []), { installer_name: `${newForm.first_name} ${newForm.last_name}`.trim(), badge_number: '', expiry_date: '', print_status: '', document_url: '', document_name: '' }])}>
                <Plus className="w-3 h-3" /> Add Badge
              </Button>
            </div>
            {(newForm.home_depot_badges || []).length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No badges added. Click "Add Badge" to add one.</p>
            ) : (
              <div className="space-y-2">
                {newForm.home_depot_badges.map((badge, idx) => {
                  const updateBadge = (field, value) => {
                    const updated = [...newForm.home_depot_badges];
                    updated[idx] = { ...updated[idx], [field]: value };
                    setN('home_depot_badges', updated);
                  };
                  const removeBadge = () => setN('home_depot_badges', newForm.home_depot_badges.filter((_, i) => i !== idx));
                  const uploadDoc = async (file) => {
                    if (!file) return;
                    setUploadingBadge(true);
                    try {
                      const { file_url } = await base44.integrations.Core.UploadFile({ file });
                      setN('home_depot_badges', prev => {
                        const updated = [...(prev || [])];
                        updated[idx] = { ...updated[idx], document_url: file_url, document_name: file.name };
                        return updated;
                      });
                      toast.success('Badge document uploaded');
                    } catch { toast.error('Upload failed'); }
                    finally { setUploadingBadge(false); }
                  };
                  return (
                    <div key={idx} className="p-3 border rounded-lg bg-muted/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-medium">Badge #{idx + 1}</p>
                        <button onClick={removeBadge} className="text-destructive hover:text-destructive/80"><X className="w-3.5 h-3.5" /></button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Installer Name</Label>
                          <Input value={badge.installer_name || ''} onChange={e => updateBadge('installer_name', e.target.value)} placeholder="John Doe" className="text-xs h-8" />
                        </div>
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Entuitive ID</Label>
                          <Input value={badge.badge_number || ''} onChange={e => updateBadge('badge_number', e.target.value)} placeholder="ENT-12345" className="text-xs h-8" />
                        </div>
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Expiry Date</Label>
                          <DateInput value={badge.expiry_date || ''} onChange={v => updateBadge('expiry_date', v)} className="text-xs" />
                        </div>
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Print Status</Label>
                          <Select value={badge.print_status || 'none'} onValueChange={v => updateBadge('print_status', v === 'none' ? '' : v)}>
                            <SelectTrigger className="text-xs h-8"><SelectValue placeholder="— Not set —" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">— Not set —</SelectItem>
                              <SelectItem value="Pending">Pending</SelectItem>
                              <SelectItem value="Printed">Printed</SelectItem>
                              <SelectItem value="Reprint Required">Reprint Required</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="col-span-2">
                          <Label className="text-xs text-muted-foreground mb-1 block">Badge Document</Label>
                          <Input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={e => uploadDoc(e.target.files[0])} disabled={uploadingBadge} className="text-xs" />
                          {badge.document_name && (
                            <div className="flex items-center gap-2 mt-1.5 text-xs bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                              <Paperclip className="w-3 h-3 text-emerald-600" />
                              <span className="text-emerald-700 truncate flex-1">{badge.document_name}</span>
                              {badge.document_url && <a href={badge.document_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">View</a>}
                              <button onClick={() => { updateBadge('document_url', ''); updateBadge('document_name', ''); }} className="text-destructive"><X className="w-3 h-3" /></button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={() => { setAdding(false); setEditing(null); setNewForm({ first_name: '', last_name: '', name: '', trade: '', email: '', phone: '', notes: '', capacity: 5, current_job_count: 0, liability_insurance_expiry: '', wsib_expiry: '', license_expiry: '', home_depot_badges: [] }); }}>Cancel</Button>
            <Button size="sm" onClick={editing !== null ? handleSave : handleAdd} disabled={!newForm.first_name.trim() || !newForm.last_name.trim() || updateMutation.isPending}>
              <Check className="w-3.5 h-3.5 mr-1" /> Save
            </Button>
          </div>
        </div>
      )}

      {installers.length === 0 && !adding ? (
        <p className="text-sm text-muted-foreground italic">No installers added yet. Upload a CSV or add one manually.</p>
      ) : viewingDocs !== null ? (
        // Document Grid View
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <FileText className="w-4 h-4" />
              {installers[viewingDocs].name} - Documents & Certifications
            </h4>
            <Button variant="outline" size="sm" onClick={() => setViewingDocs(null)}>
              <ChevronRight className="w-3.5 h-3.5 rotate-180" /> Back to List
            </Button>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {getInstallerDocuments(installers[viewingDocs]).map((doc, idx) => {
              const expired = doc.daysLeft < 0;
              const soon = doc.daysLeft >= 0 && doc.daysLeft <= 30;
              const Icon = doc.icon;
              return (
                <div key={idx} className={`rounded-lg border p-3 ${
                  expired ? 'bg-red-50 border-red-200' : 
                  soon ? 'bg-amber-50 border-amber-200' : 
                  'bg-card border-border'
                }`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon className={`w-4 h-4 ${
                        expired ? 'text-red-600' : 
                        soon ? 'text-amber-600' : 
                        'text-primary'
                      }`} />
                      <div>
                        <p className="text-sm font-medium">{doc.type}</p>
                        {doc.expiry && (
                          <p className={`text-xs ${
                            expired ? 'text-red-600 font-medium' : 
                            soon ? 'text-amber-600 font-medium' : 
                            'text-muted-foreground'
                          }`}>
                            {new Date(doc.expiry).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
                            {expired && ' (Expired)'}
                            {soon && !expired && ` (${doc.daysLeft}d left)`}
                          </p>
                        )}
                      </div>
                    </div>
                    {doc.url && (
                      <button onClick={() => setPreviewDoc(doc)} className="text-primary hover:text-primary/80 bg-primary/10 px-2 py-1 rounded-md flex items-center gap-1 text-xs font-medium">
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                    )}
                  </div>
                  {doc.url ? (
                    doc.name && <p className="text-xs text-muted-foreground mt-2 truncate">{doc.name}</p>
                  ) : (
                    <p className="text-xs text-amber-600 mt-2 italic">No document uploaded — edit installer to upload</p>
                  )}
                </div>
              );
            })}
          </div>
          
          {getInstallerDocuments(installers[viewingDocs]).length === 0 && (
            <div className="text-center py-12">
              <FileText className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No documents uploaded yet</p>
            </div>
          )}
          {previewDoc && <DocPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />}
        </div>
      ) : (
        // Installer List View
        <div className="space-y-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <Input
              value={installerSearch}
              onChange={(e) => setInstallerSearch(e.target.value)}
              placeholder="Search installers by name, trade, badge number or status…"
              className="pl-8 h-8 text-sm"
            />
          </div>
          {filteredInstallers.length > 1 && (
            <div className="flex items-center gap-2 px-1 pb-1">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleAll}
                className="w-4 h-4 rounded border-input cursor-pointer accent-primary"
              />
              <span className="text-xs text-muted-foreground">{allSelected ? 'Deselect all' : 'Select all'}</span>
            </div>
          )}
          {filteredInstallers.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">No installers match "{installerSearch}".</div>
          ) : filteredInstallers.map((inst) => {
            const idx = installers.indexOf(inst);
            const docCount = getInstallerDocuments(inst).length;
            const key = inst.id || `embedded-${idx}`;
            const isSelected = selectedIds.has(key);
            return (
              <div key={idx} className={`flex items-center justify-between gap-3 p-3 rounded-lg border bg-card transition-colors ${isSelected ? 'border-primary/40 bg-primary/5' : ''}`}>
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(key)}
                    className="w-4 h-4 rounded border-input cursor-pointer accent-primary shrink-0"
                  />
                  <UserCircle className="w-5 h-5 text-muted-foreground shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold">{inst.name}</p>
                      {inst.trade && <span className={`text-xs px-1.5 py-0 rounded ${TRADE_COLORS[inst.trade] || 'bg-slate-50 text-slate-700'}`}>{inst.trade}</span>}
                      {inst.capacity && (
                        <span className="text-xs px-1.5 py-0 rounded bg-slate-100 text-slate-700 flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {inst.current_job_count || 0}/{inst.capacity} jobs
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                      {inst.email && <a href={`mailto:${inst.email}`} className="text-xs text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3 h-3" />{inst.email}</a>}
                      {inst.phone && <span className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" />{inst.phone}</span>}
                    </div>
                    {inst.notes && <p className="text-xs text-muted-foreground mt-0.5 italic">{inst.notes}</p>}
                  </div>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button 
                    onClick={() => setViewingDocs(idx)} 
                    className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-primary/10 text-primary hover:bg-primary/20 rounded-md transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {docCount > 0 ? `${docCount} Doc${docCount > 1 ? 's' : ''}` : 'Docs'}
                  </button>
                  <button onClick={() => startEdit(idx)} className="text-muted-foreground hover:text-foreground p-1.5"><Pencil className="w-3.5 h-3.5" /></button>
                  <button onClick={() => handleRemove(idx)} className="text-muted-foreground hover:text-destructive p-1.5"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BulkBadgeUploadDialog
        open={bulkBadgesOpen}
        onClose={() => setBulkBadgesOpen(false)}
        subcontractor={subcontractor}
        installers={installers}
        updateMutation={updateMutation}
        onSaved={() => queryClient.invalidateQueries({ queryKey: ['installers', subcontractor.id] })}
      />
    </div>
  );
}

function BadgePreviewModal({ badge, installerName, onClose }) {
  const [signedUrl, setSignedUrl] = useState(null);
  const [loadingUrl, setLoadingUrl] = useState(true);

  useEffect(() => {
    if (!badge?.docUrl) return;
    setLoadingUrl(true);
    const isPublic = badge.docUrl.startsWith('http://') || badge.docUrl.startsWith('https://');
    if (isPublic) {
      setSignedUrl(badge.docUrl);
      setLoadingUrl(false);
    } else {
      base44.integrations.Core.CreateFileSignedUrl({ file_uri: badge.docUrl, expires_in: 600 })
        .then(res => setSignedUrl(res.signed_url))
        .catch(() => setSignedUrl(badge.docUrl))
        .finally(() => setLoadingUrl(false));
    }
  }, [badge?.docUrl]);

  if (!badge) return null;
  const nameToCheck = badge.docName || badge.docUrl || '';
  const isImage = /\.(jpg|jpeg|png|gif|webp)$/i.test(nameToCheck) || /\.(jpg|jpeg|png|gif|webp)$/i.test(badge.docUrl || '');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-2xl w-full max-w-3xl mx-4 flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div>
            <p className="text-sm font-semibold">{installerName} — Badge Document</p>
            {badge.badgeNumber && <p className="text-xs text-muted-foreground">ID: {badge.badgeNumber}</p>}
            {badge.docName && <p className="text-xs text-muted-foreground">{badge.docName}</p>}
          </div>
          <div className="flex items-center gap-2">
            {signedUrl && (
              <a href={signedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                <ExternalLink className="w-3.5 h-3.5" /> Open in new tab
              </a>
            )}
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground p-1"><X className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="flex-1 overflow-auto max-h-[80vh] bg-muted/20">
          {loadingUrl ? (
            <div className="flex items-center justify-center h-[75vh]">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          ) : isImage ? (
            <div className="p-4 flex items-center justify-center">
              <img src={signedUrl} alt="Badge document" className="max-w-full max-h-[75vh] object-contain rounded" />
            </div>
          ) : (
            <iframe src={signedUrl} title="Badge Document" className="w-full h-[75vh] border-0" />
          )}
        </div>
      </div>
    </div>
  );
}

function HomeDepotBadgesSection({ subcontractor }) {
  const subcontractorId = subcontractor.id;
  const [previewBadge, setPreviewBadge] = useState(null);

  // Only installers that actually hold Home Depot badge data are fetched; the
  // read applies that rule instead of trimming a full installer list here.
  const { data: entityInstallers = [] } = useQuery({
    queryKey: ['installers', subcontractorId, 'badges'],
    queryFn: () => base44.entities.Installer.filter({
      vendor_id: subcontractorId,
      $or: [
        { home_depot_badge_expiry: { $nin: ['', null] } },
        { home_depot_badge_document_url: { $nin: ['', null] } },
        { home_depot_badges: { $exists: true, $ne: [] } },
      ],
    }),
    enabled: !!subcontractorId,
  });

  // Installers typed straight onto the subcontractor record have no Installer
  // record, so their badges and badge documents are merged in here; an installer
  // that already has a record keeps that record's badges so nothing is listed twice.
  const normName = (n) => (n || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const hasBadgeData = (i) => (i.home_depot_badges || []).length > 0
    || !!(i.home_depot_badge_expiry || '').trim()
    || !!(i.home_depot_badge_document_url || '').trim();
  const byName = new Map();
  entityInstallers.forEach(i => byName.set(normName(i.name), i));
  (subcontractor.installers || []).forEach(i => {
    if (!hasBadgeData(i)) return;
    const key = normName(i.name);
    const existing = byName.get(key);
    if (!existing || !hasBadgeData(existing)) byName.set(key, i);
  });
  const badgeInstallers = [...byName.values()].filter(hasBadgeData);

  if (badgeInstallers.length === 0) {
    return (
      <div className="pt-6 border-t">
        <h4 className="text-sm font-semibold flex items-center gap-2 mb-3">
          <BadgeCheck className="w-4 h-4 text-primary" />
          Home Depot Badges
        </h4>
        <p className="text-sm text-muted-foreground italic">No Home Depot badges on file.</p>
      </div>
    );
  }

  return (
    <div className="pt-6 border-t">
      <h4 className="text-sm font-semibold flex items-center gap-2 mb-3">
        <BadgeCheck className="w-4 h-4 text-primary" />
        Home Depot Badges
      </h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {badgeInstallers.map(inst => {
          const badges = [];
          if (inst.home_depot_badges && inst.home_depot_badges.length > 0) {
            inst.home_depot_badges.forEach((b, bi) => {
              const isSingleBadge = inst.home_depot_badges.length === 1;
              // Treat empty strings as null for URLs
              const docUrl = b.document_url || (isSingleBadge ? inst.home_depot_badge_document_url : null) || null;
              const docName = b.document_name || (isSingleBadge ? inst.home_depot_badge_document_name : null) || null;
              badges.push({
                expiry: b.expiry_date || (isSingleBadge ? inst.home_depot_badge_expiry : null) || null,
                badgeNumber: b.badge_number || null,
                docUrl: docUrl && docUrl.trim() ? docUrl.trim() : null,
                docName: docName && docName.trim() ? docName.trim() : null,
                printStatus: b.print_status || null,
                installerName: b.installer_name || inst.name
              });
            });
          }
          if (badges.length === 0 && (inst.home_depot_badge_expiry || inst.home_depot_badge_document_url)) {
            badges.push({ expiry: inst.home_depot_badge_expiry || null, badgeNumber: null, docUrl: inst.home_depot_badge_document_url || null, docName: inst.home_depot_badge_document_name || null, printStatus: null, installerName: inst.name });
          }

          return badges.map((badge, bi) => {
            const d = badge.expiry ? new Date(badge.expiry + 'T00:00:00') : null;
            const daysLeft = d ? Math.ceil((d - new Date()) / 86400000) : null;
            const expired = daysLeft !== null && daysLeft < 0;
            const expiringSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 30;
            return (
              <div key={`${inst.id || normName(inst.name)}-${bi}`} className={`rounded-lg border p-3 ${expired ? 'bg-red-50 border-red-200' : expiringSoon ? 'bg-amber-50 border-amber-200' : 'bg-card border-border'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BadgeCheck className={`w-4 h-4 shrink-0 ${expired ? 'text-red-500' : expiringSoon ? 'text-amber-500' : 'text-primary'}`} />
                    <div>
                      <p className="text-sm font-semibold leading-tight">{inst.name}</p>
                      {badge.badgeNumber && <p className="text-xs text-muted-foreground">ID: {badge.badgeNumber}</p>}
                    </div>
                  </div>
                  {badge.docUrl && (
                    <button onClick={() => setPreviewBadge(badge)} className="text-primary hover:text-primary/80 shrink-0 flex items-center gap-1 text-xs font-medium bg-primary/10 px-2 py-1 rounded-md">
                      <Eye className="w-3.5 h-3.5" /> Preview
                    </button>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-2 items-center">
                  {d && (
                    <span className={`text-xs font-medium flex items-center gap-1 ${expired ? 'text-red-600' : expiringSoon ? 'text-amber-600' : 'text-muted-foreground'}`}>
                      <CalendarClock className="w-3 h-3" />
                      {d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      {expired && ' · Expired'}
                      {expiringSoon && !expired && ` · ${daysLeft}d left`}
                    </span>
                  )}
                  {badge.printStatus && (
                    <span className={`text-xs px-1.5 py-0.5 rounded-full border ${
                      badge.printStatus === 'Printed' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                      badge.printStatus === 'Pending' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                      'bg-red-50 text-red-700 border-red-200'
                    }`}>{badge.printStatus}</span>
                  )}
                </div>
                {badge.docUrl && (
                  <button onClick={() => setPreviewBadge(badge)} className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1.5">
                    <FileText className="w-3 h-3" /> {badge.docName || 'View Document'}
                  </button>
                )}
              </div>
            );
          });
        })}
      </div>

      {previewBadge && (
        <BadgePreviewModal
          badge={previewBadge}
          installerName={previewBadge.installerName}
          onClose={() => setPreviewBadge(null)}
        />
      )}
    </div>
  );
}

function ComplianceSection({ subcontractor, credentials = [], onRequestDocuments }) {
  const queryClient = useQueryClient();
  const [credDialog, setCredDialog] = useState(null);

  const createCred = useMutation({
    mutationFn: (data) => base44.entities.VendorCredential.create({ ...data, owner_id: subcontractor.id, owner_type: 'subcontractor', owner_name: subcontractor.name }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['credentials', subcontractor.id] }); toast.success('Credential added'); setCredDialog(null); },
  });

  const updateCred = useMutation({
    mutationFn: ({ id, data }) => base44.entities.VendorCredential.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['credentials', subcontractor.id] }); toast.success('Credential updated'); setCredDialog(null); },
  });

  const deleteCred = useMutation({
    mutationFn: (id) => base44.entities.VendorCredential.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['credentials', subcontractor.id] }); toast.success('Credential removed'); },
  });

  const handleSave = (form) => {
    if (credDialog && credDialog !== 'create') updateCred.mutate({ id: credDialog.id, data: form });
    else createCred.mutate(form);
  };

  const expiredCount = credentials.filter(c => c.status === 'Expired').length;
  const expiringCount = credentials.filter(c => c.status === 'Expiring Soon').length;

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-semibold">Credentials &amp; Documents</h4>
          {(expiredCount > 0 || expiringCount > 0) && (
            <span className="flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
              <AlertTriangle className="w-3 h-3" />
              {expiredCount > 0 ? `${expiredCount} expired` : `${expiringCount} expiring`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-amber-700 border-amber-200 hover:bg-amber-50" onClick={() => onRequestDocuments?.()}>
            <Send className="w-3 h-3" /> Request documents
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setCredDialog('create')}>
            <Plus className="w-3 h-3" /> Add
          </Button>
        </div>
      </div>

      {credentials.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">No credentials on file.</p>
      ) : (
        <div className="space-y-2">
          {credentials.map(c => (
            <div key={c.id} className="flex items-start justify-between gap-3 p-3 rounded-lg border bg-card">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium">{c.credential_type}{c.credential_label ? ` — ${c.credential_label}` : ''}</span>
                  <CredentialBadge status={c.status} />
                </div>
                {c.issuing_authority && <p className="text-xs text-muted-foreground mt-0.5">Issuer: {c.issuing_authority}{c.credential_number ? ` · #${c.credential_number}` : ''}</p>}
                {c.expiry_date && c.status !== 'No Expiry' && <p className="text-xs text-muted-foreground">Expires: {format(new Date(c.expiry_date), 'MMM d, yyyy')}</p>}
                {c.document_url && (
                  <a href={c.document_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1">
                    <FileText className="w-3 h-3" /> View Document
                  </a>
                )}
              </div>
              <div className="flex gap-0.5 shrink-0 items-start">
                {(c.status === 'Expired' || c.status === 'Expiring Soon') && (
                  <Button variant="ghost" size="sm" className="h-7 text-xs gap-1 text-amber-700 hover:bg-amber-50" onClick={() => onRequestDocuments?.(`cred-${c.id}`)}>
                    <Send className="w-3 h-3" /> Request
                  </Button>
                )}
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setCredDialog(c)}><Pencil className="w-3 h-3" /></Button>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => deleteCred.mutate(c.id)}><Trash2 className="w-3 h-3" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <CredentialFormDialog
        open={!!credDialog}
        onClose={() => setCredDialog(null)}
        onSave={handleSave}
        credential={credDialog !== 'create' ? credDialog : null}
        ownerName={subcontractor.name}
        isSaving={createCred.isPending || updateCred.isPending}
      />
    </div>
  );
}

function NotesLog({ subcontractor, updateMutation }) {
  const [noteText, setNoteText] = useState('');
  const notes = subcontractor.notes_log || [];

  const handleAdd = () => {
    if (!noteText.trim()) return;
    const newEntry = { text: noteText.trim(), author: 'You', timestamp: new Date().toISOString() };
    updateMutation.mutate({ notes_log: [newEntry, ...notes] }, {
      onSuccess: () => { setNoteText(''); toast.success('Note added'); }
    });
  };

  const handleDelete = (idx) => {
    updateMutation.mutate({ notes_log: notes.filter((_, i) => i !== idx) }, {
      onSuccess: () => toast.success('Note removed')
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2">
        <Textarea
          value={noteText}
          onChange={e => setNoteText(e.target.value)}
          placeholder="Add a note or activity update..."
          className="text-sm resize-none"
          rows={3}
        />
        <Button size="sm" className="self-end gap-1.5" onClick={handleAdd} disabled={!noteText.trim() || updateMutation.isPending}>
          <Plus className="w-3.5 h-3.5" /> Add Note
        </Button>
      </div>

      {notes.length === 0 ? (
        <div className="text-center py-10">
          <MessageSquare className="w-10 h-10 text-muted-foreground/20 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">No notes yet. Add the first one above.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {notes.map((note, idx) => (
            <div key={idx} className="flex gap-3 p-3 rounded-lg border bg-card group">
              <div className="flex-1 min-w-0">
                <p className="text-sm whitespace-pre-wrap">{note.text}</p>
                <p className="text-xs text-muted-foreground mt-1.5">
                  {note.author || 'Unknown'} · {note.timestamp ? format(new Date(note.timestamp), 'MMM d, yyyy · h:mm a') : ''}
                </p>
              </div>
              <button
                onClick={() => handleDelete(idx)}
                className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive p-1 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InstallerCountTab({ subcontractorId, embeddedCount }) {
  const { data: entityInstallers = [] } = useQuery({
    queryKey: ['installers', subcontractorId],
    queryFn: () => base44.entities.Installer.filter({ vendor_id: subcontractorId }),
    enabled: !!subcontractorId,
  });
  const total = entityInstallers.length || embeddedCount;
  return (
    <TabsTrigger value="all_installers" className="gap-1.5">
      <Users className="w-3.5 h-3.5" />Installers ({total})
    </TabsTrigger>
  );
}

export default function SubcontractorDetailPanel({ subcontractor, onEdit, onClose, allSubcontractors = [], onSetActive, onSetInactive, onArchive }) {
  const queryClient = useQueryClient();
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docLabel, setDocLabel] = useState('');
  const [bulkDialog, setBulkDialog] = useState(false);
  const [requestDocs, setRequestDocs] = useState(null); // null | { preselectId }
  
  // Find parent and children for context
  const parent = subcontractor.parent_subcontractor_id ? allSubcontractors.find(s => s.id === subcontractor.parent_subcontractor_id) : null;
  const children = allSubcontractors.filter(s => s.parent_subcontractor_id === subcontractor.id);

  const { data: credentials = [] } = useQuery({
    queryKey: ['credentials', subcontractor.id],
    queryFn: () => base44.entities.VendorCredential.filter({ owner_id: subcontractor.id }),
    enabled: !!subcontractor.id,
  });

  const updateMutation = useMutation({
    mutationFn: (data) => base44.entities.Subcontractor.update(subcontractor.id, data),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
    },
  });

  // Dedicated mutation for bulk installer upload — creates Installer entity records one by one
  // (bulkCreate skips per-record validation; sequential create is more reliable)
  const bulkSaveMutation = useMutation({
    mutationFn: async (newInstallers) => {
      const results = [];
      for (const inst of newInstallers) {
        const record = {
          ...inst,
          vendor_id: subcontractor.id,
          name: inst.name || [inst.first_name, inst.last_name].filter(Boolean).join(' '),
        };
        if (!record.name) continue; // skip rows with no name
        results.push(await base44.entities.Installer.create(record));
      }
      return results;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
      await queryClient.invalidateQueries({ queryKey: ['installers', subcontractor.id] });
    },
    onError: (err) => {
      toast.error('Failed to save installers: ' + (err?.message || 'Unknown error'));
    },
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
        {/* Parent company breadcrumb */}
        {parent && (
          <div className="mb-3 flex items-center gap-1.5 text-xs">
            <Building2 className="w-3 h-3 text-muted-foreground" />
            <span className="text-muted-foreground">Part of:</span>
            <button
              onClick={() => onEdit(parent)}
              className="font-medium text-primary hover:underline flex items-center gap-1 bg-primary/10 px-2 py-0.5 rounded-full"
            >
              {parent.name}
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        )}
        
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold">{subcontractor.name}</h2>
              {subcontractor.trade && <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${tradeCls}`}>{subcontractor.trade}</span>}
              {subcontractor.compliance_status && (
                <Badge className={`text-xs border ${
                  subcontractor.compliance_status === 'Active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                  subcontractor.compliance_status === 'Expired' ? 'bg-red-50 text-red-700 border-red-200' :
                  'bg-amber-50 text-amber-700 border-amber-200'
                }`}>{subcontractor.compliance_status}</Badge>
              )}
              {subcontractor.onboarding_status === 'Onboarding' && (
                <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-xs">Onboarding</Badge>
              )}
            </div>
            {subcontractor.region && <p className="text-sm text-muted-foreground mt-0.5">{subcontractor.region}</p>}
          </div>
          <div className="flex gap-1.5 shrink-0">
            {subcontractor.archived ? (
              <Button variant="outline" size="sm" className="gap-1.5 text-emerald-700 border-emerald-200 hover:bg-emerald-50" onClick={() => onSetActive?.(subcontractor)}>
                <ArchiveRestore className="w-3.5 h-3.5" /> Restore
              </Button>
            ) : subcontractor.is_active === false ? (
              <>
                <Button variant="outline" size="sm" className="gap-1.5 text-emerald-700 border-emerald-200 hover:bg-emerald-50" onClick={() => onSetActive?.(subcontractor)}>
                  <ArchiveRestore className="w-3.5 h-3.5" /> Activate
                </Button>
                <Button variant="outline" size="sm" className="gap-1.5 text-orange-700 border-orange-200 hover:bg-orange-50" onClick={() => onArchive?.(subcontractor)}>
                  <Archive className="w-3.5 h-3.5" /> Archive
                </Button>
              </>
            ) : (
              <Button variant="outline" size="sm" className="gap-1.5 text-amber-700 border-amber-200 hover:bg-amber-50" onClick={() => onSetInactive?.(subcontractor)}>
                <PowerOff className="w-3.5 h-3.5" /> Deactivate
              </Button>
            )}
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onEdit(subcontractor)}>
              <Pencil className="w-3.5 h-3.5" /> Edit
            </Button>
          </div>
        </div>
        {/* Contacts: prefer the multi-contact `contacts` array; fall back to legacy single-value fields */}
        {(() => {
          const contacts = (subcontractor.contacts || []).filter(c => c && (c.name || c.email || c.phone));
          const hasLegacy = subcontractor.contact_person || subcontractor.email || subcontractor.phone;
          if (contacts.length > 0) {
            return (
              <div className="mt-3 space-y-1.5">
                {contacts.map((c, idx) => (
                  <div key={idx} className="flex flex-wrap gap-x-4 gap-y-1 items-center">
                    {c.name && <span className="text-sm text-muted-foreground flex items-center gap-1"><UserCircle className="w-3.5 h-3.5" />{c.name}</span>}
                    {c.email && <a href={`mailto:${c.email}`} className="text-sm text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3.5 h-3.5" />{c.email}</a>}
                    {c.phone && <span className="text-sm text-muted-foreground flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{c.phone}</span>}
                  </div>
                ))}
                {subcontractor.address && <span className="text-sm text-muted-foreground flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{subcontractor.address}</span>}
              </div>
            );
          }
          if (hasLegacy) {
            return (
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
                {subcontractor.contact_person && <span className="text-sm text-muted-foreground flex items-center gap-1"><UserCircle className="w-3.5 h-3.5" />{subcontractor.contact_person}</span>}
                {subcontractor.email && <a href={`mailto:${subcontractor.email}`} className="text-sm text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3.5 h-3.5" />{subcontractor.email}</a>}
                {subcontractor.phone && <span className="text-sm text-muted-foreground flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{subcontractor.phone}</span>}
                {subcontractor.address && <span className="text-sm text-muted-foreground flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{subcontractor.address}</span>}
              </div>
            );
          }
          return null;
        })()}
        {/* Compliance quick-view — merges built-in fields with renewed credentials */}
        {(() => {
          const wsib = effectiveWsib(subcontractor, credentials);
          const liability = effectiveLiability(subcontractor, credentials);
          const hasAny = liability.expiry || wsib.expiry || subcontractor.license_number || subcontractor.hst_number;
          if (!hasAny) return null;
          return (
            <div className="mt-2 pt-2 border-t">
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1"><ShieldCheck className="w-3 h-3" />Compliance</p>
                <button
                  onClick={() => setRequestDocs({})}
                  className="text-xs font-medium text-primary hover:underline flex items-center gap-1"
                >
                  <Send className="w-3 h-3" /> Request expired
                </button>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {liability.expiry && (() => {
                  const d = new Date(liability.expiry);
                  const daysLeft = Math.ceil((d - new Date()) / 86400000);
                  const expired = daysLeft < 0;
                  const soon = daysLeft >= 0 && daysLeft <= 30;
                  return (
                    <span className={`text-xs flex items-center gap-1 ${expired ? 'text-red-600 font-medium' : soon ? 'text-amber-600 font-medium' : 'text-muted-foreground'}`}>
                      <CalendarClock className="w-3 h-3" />
                      Liability Ins: {d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
                      {expired && ' (Expired)'}
                      {soon && ` (${daysLeft}d)`}
                    </span>
                  );
                })()}
                {wsib.expiry && (() => {
                  const d = new Date(wsib.expiry);
                  const daysLeft = Math.ceil((d - new Date()) / 86400000);
                  const expired = daysLeft < 0;
                  const soon = daysLeft >= 0 && daysLeft <= 30;
                  return (
                    <span className={`text-xs flex items-center gap-1 ${expired ? 'text-red-600 font-medium' : soon ? 'text-amber-600 font-medium' : 'text-muted-foreground'}`}>
                      <CalendarClock className="w-3 h-3" />
                      WSIB: {d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
                      {expired && ' (Expired)'}
                      {soon && ` (${daysLeft}d)`}
                    </span>
                  );
                })()}
                {subcontractor.license_number && <span className="text-xs text-muted-foreground">License: {subcontractor.license_number}</span>}
                {subcontractor.hst_number && <span className="text-xs text-muted-foreground">HST: {subcontractor.hst_number}</span>}
              </div>
            </div>
          );
        })()}
        {subcontractor.installer_name && (
          <div className="mt-2 pt-2 border-t">
            <p className="text-xs font-semibold text-muted-foreground mb-1 flex items-center gap-1"><UserCircle className="w-3 h-3" />Primary Installer</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span className="text-xs text-foreground font-semibold">{subcontractor.installer_name}</span>
              {subcontractor.installer_trade && (
                <span className={`text-xs font-medium px-1.5 py-0 rounded ${TRADE_COLORS[subcontractor.installer_trade] || TRADE_COLORS.General}`}>{subcontractor.installer_trade}</span>
              )}
              {subcontractor.installer_email && <a href={`mailto:${subcontractor.installer_email}`} className="text-xs text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3 h-3" />{subcontractor.installer_email}</a>}
              {subcontractor.installer_phone && <span className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" />{subcontractor.installer_phone}</span>}
            </div>
          </div>
        )}
        {subcontractor.notes && <p className="text-xs text-muted-foreground mt-2 pt-2 border-t">{subcontractor.notes}</p>}

        {/* Child subcontractors - enhanced view */}
        {children.length > 0 && (
          <div className="mt-3 pt-3 border-t">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                <GitBranch className="w-3 h-3" /> Branches / Locations ({children.length})
              </p>
            </div>
            <div className="space-y-1.5">
              {children.map(child => {
                const childTradeCls = TRADE_COLORS[child.trade] || TRADE_COLORS.General;
                return (
                  <button
                    key={child.id}
                    onClick={() => onEdit(child)}
                    className="w-full flex items-center gap-2 p-2 rounded-lg border bg-card/50 hover:bg-card hover:border-primary/30 transition-all text-left group"
                  >
                    <CornerDownRight className="w-3.5 h-3.5 text-muted-foreground/60 group-hover:text-primary" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{child.name}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        {child.trade && <span className={`text-xs px-1.5 py-0 rounded ${childTradeCls}`}>{child.trade}</span>}
                        {child.region && <span className="text-xs text-muted-foreground">{child.region}</span>}
                      </div>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-primary" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Tabs */}
      <Tabs defaultValue={subcontractor.onboarding_status === 'Onboarding' ? 'onboarding' : 'installer'} className="flex-1 flex flex-col overflow-hidden">
        <TabsList className="mx-5 mt-4 mb-0 shrink-0 flex-wrap h-auto gap-1">
          {subcontractor.onboarding_status === 'Onboarding' && (
            <TabsTrigger value="onboarding" className="gap-1.5 bg-blue-50 text-blue-700 data-[state=active]:bg-blue-100">
              <ClipboardList className="w-3.5 h-3.5" />Onboarding
            </TabsTrigger>
          )}
          <InstallerCountTab subcontractorId={subcontractor.id} embeddedCount={(subcontractor.installers || []).length} />
          <TabsTrigger value="calendar" className="gap-1.5"><CalendarClock className="w-3.5 h-3.5" />Calendar</TabsTrigger>
          <TabsTrigger value="compliance_docs" className="gap-1.5"><ShieldCheck className="w-3.5 h-3.5" />Compliance & Documents ({credentials.length + (subcontractor.documents || []).length})</TabsTrigger>
          <TabsTrigger value="notes" className="gap-1.5"><MessageSquare className="w-3.5 h-3.5" />Notes {(subcontractor.notes_log || []).length > 0 && `(${(subcontractor.notes_log || []).length})`}</TabsTrigger>
        </TabsList>

        {subcontractor.onboarding_status === 'Onboarding' && (
          <TabsContent value="onboarding" className="flex-1 overflow-y-auto p-5 mt-0">
            <OnboardingChecklist subcontractor={subcontractor} />
          </TabsContent>
        )}

        <TabsContent value="all_installers" className="flex-1 overflow-y-auto p-5 mt-0">
          <InstallerRoster subcontractor={subcontractor} updateMutation={updateMutation} onBulkUpload={() => setBulkDialog(true)} />
        </TabsContent>

        <TabsContent value="calendar" className="flex-1 overflow-y-auto p-5 mt-0">
          <InstallerCalendar subcontractor={subcontractor} />
        </TabsContent>

        <TabsContent value="compliance_docs" className="flex-1 overflow-y-auto p-5 mt-0 space-y-6">
          <ComplianceSection
            subcontractor={subcontractor}
            credentials={credentials}
            onRequestDocuments={(preselectId) => setRequestDocs({ preselectId })}
          />

          <HomeDepotBadgesSection subcontractor={subcontractor} />

          <div className="pt-6 border-t">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold flex items-center gap-2">
                <FileText className="w-4 h-4" />
                Company Documents
              </h4>
            </div>
            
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
            <div className="flex gap-2 pt-3">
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
          </div>
        </TabsContent>

        <TabsContent value="notes" className="flex-1 overflow-y-auto p-5 mt-0">
          <NotesLog subcontractor={subcontractor} updateMutation={updateMutation} />
        </TabsContent>
      </Tabs>

      <RequestDocumentsDialog
        open={!!requestDocs}
        onClose={() => setRequestDocs(null)}
        subcontractor={subcontractor}
        credentials={credentials}
        preselectId={requestDocs?.preselectId}
      />

      <BulkInstallersUploadDialog
        open={bulkDialog}
        onClose={() => setBulkDialog(false)}
        subcontractorName={subcontractor.name}
        isSaving={bulkSaveMutation.isPending}
        allSubcontractors={allSubcontractors}
        onSave={(newInstallers) => {
          bulkSaveMutation.mutate(newInstallers, {
            onSuccess: () => { toast.success(`${newInstallers.length} installer(s) added`); setBulkDialog(false); },
            onError: (err) => { toast.error('Import failed: ' + (err?.message || 'Unknown error')); }
          });
        }}
      />
    </div>
  );
}