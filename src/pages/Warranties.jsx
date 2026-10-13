import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Plus, ShieldCheck, Search, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useAllUsers } from '@/lib/useAllUsers';
import WarrantySourcePicker from '@/components/warranties/WarrantySourcePicker';
import { format } from 'date-fns';

const WARRANTY_TYPES = ['Workmanship', 'Materials', 'Full'];
const STATUSES = ['Active', 'Claimed', 'Expired', 'Void'];
const CLAIM_CATEGORIES = ['Unassigned', 'Workmanship', 'Materials', 'Installation', 'Other'];
const CLAIM_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
const CLASSIFICATIONS = ['Defective Material', 'Workmanship Issue', 'Installation Error', 'Scope Issue', 'Other'];
const ORIG_ITEM_OPTIONS = ['N/A', 'Material', 'Fixture', 'Labour', 'Appliance', 'Other'];

const STATUS_COLORS = {
  Active: 'bg-emerald-50 text-emerald-700',
  Claimed: 'bg-amber-50 text-amber-700',
  Expired: 'bg-slate-100 text-slate-600',
  Void: 'bg-red-50 text-red-700',
};

const EMPTY_FORM = {
  customer_name: '',
  quote_number: '',
  customer_address: '',
  customer_phone: '',
  customer_email: '',
  renovation_type: '',
  warranty_type: 'Workmanship',
  status: 'Active',
  start_date: new Date().toISOString().split('T')[0],
  end_date: '',
  notes: '',
  claim_description: '',
  claim_date: '',
  resolved_by: '',
  linked_quote_id: '',
  linked_lead_id: '',
  claim_title: '',
  claim_number: '',
  claim_category: 'Unassigned',
  claim_priority: 'Low',
  problem_description: '',
  internal_comments: '',
  service_coordinator: 'All',
  classification: '',
  added_cost: 0,
  show_client: true,
  orig_item_user: 'N/A',
  follow_up_date: '',
};

export default function Warranties({ embedded = false }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const queryClient = useQueryClient();
  const { data: allUsers = [] } = useAllUsers();

  const { data: warranties = [], isLoading } = useQuery({
    queryKey: ['warranties'],
    queryFn: () => base44.entities.Warranty.list('-created_date', 200),
  });

  const coordinatorOptions = ['All', ...allUsers.map(u => u.full_name || u.email).filter(Boolean)];

  const saveMutation = useMutation({
    mutationFn: (data) => editing
      ? base44.entities.Warranty.update(editing.id, data)
      : base44.entities.Warranty.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['warranties'] });
      setShowForm(false);
      setEditing(null);
      setForm(EMPTY_FORM);
    },
  });

  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); };
  const openEdit = (w) => {
    setEditing(w);
    setForm({
      customer_name: w.customer_name || '', quote_number: w.quote_number || '',
      customer_address: w.customer_address || '', customer_phone: w.customer_phone || '',
      customer_email: w.customer_email || '', renovation_type: w.renovation_type || '',
      warranty_type: w.warranty_type || 'Workmanship', status: w.status || 'Active',
      start_date: w.start_date || '', end_date: w.end_date || '', notes: w.notes || '',
      claim_description: w.claim_description || '', claim_date: w.claim_date || '',
      resolved_by: w.resolved_by || '',
      linked_quote_id: w.linked_quote_id || '', linked_lead_id: w.linked_lead_id || '',
      claim_title: w.claim_title || '', claim_number: w.claim_number || '',
      claim_category: w.claim_category || 'Unassigned', claim_priority: w.claim_priority || 'Low',
      problem_description: w.problem_description || '', internal_comments: w.internal_comments || '',
      service_coordinator: w.service_coordinator || 'All', classification: w.classification || '',
      added_cost: w.added_cost ?? 0, show_client: w.show_client !== false,
      orig_item_user: w.orig_item_user || 'N/A', follow_up_date: w.follow_up_date || '',
    });
    setShowForm(true);
  };

  const handleSave = () => {
    const payload = { ...form };
    if (!editing && !payload.claim_number) {
      const seq = String(Date.now()).slice(-6);
      payload.claim_number = `WC-${seq}`;
    }
    saveMutation.mutate(payload);
  };

  const filtered = warranties.filter(w => {
    const matchSearch = !search || w.customer_name?.toLowerCase().includes(search.toLowerCase()) || w.quote_number?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'All' || w.status === statusFilter;
    return matchSearch && matchStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          {embedded ? (
            <p className="text-sm text-muted-foreground">Manage customer warranties and claims</p>
          ) : (
            <>
              <h1 className="text-2xl font-bold">Warranties</h1>
              <p className="text-sm text-muted-foreground mt-1">Manage customer warranties and claims</p>
            </>
          )}
        </div>
        <Button onClick={openCreate} className="gap-2">
          <Plus className="w-4 h-4" /> New Warranty
        </Button>
      </div>

      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search by customer or quote number..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {['All', ...STATUSES].map(s => (
              <button key={s} onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${statusFilter === s ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
                {s}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <ShieldCheck className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No warranties found</p>
        </Card>
      ) : (
        <div className="grid gap-3">
          {filtered.map(w => (
            <Card key={w.id} className="p-4 hover:shadow-md transition-shadow cursor-pointer" onClick={() => openEdit(w)}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[w.status] || 'bg-muted text-muted-foreground'}`}>{w.status}</span>
                    <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">{w.warranty_type}</span>
                    {w.quote_number && <span className="text-xs font-mono text-primary">{w.quote_number}</span>}
                  </div>
                  <h3 className="font-semibold text-sm">{w.customer_name}</h3>
                  {w.customer_address && <p className="text-xs text-muted-foreground mt-0.5">{w.customer_address}</p>}
                  {w.renovation_type && <p className="text-xs text-muted-foreground">{w.renovation_type}</p>}
                </div>
                <div className="text-right text-xs text-muted-foreground shrink-0">
                  {w.start_date && <p>Start: {format(new Date(w.start_date), 'MMM d, yyyy')}</p>}
                  {w.end_date && <p>Expires: {format(new Date(w.end_date), 'MMM d, yyyy')}</p>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Warranty' : 'New Warranty'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label>Customer Name *</Label>
                <Input value={form.customer_name} onChange={e => setForm(p => ({ ...p, customer_name: e.target.value }))} placeholder="Customer full name" />
              </div>
              <div className="col-span-2">
                <Label>Attach to Quote / Lead</Label>
                <WarrantySourcePicker
                  value={form.linked_quote_id ? `Quote ${form.quote_number}` : form.linked_lead_id ? 'Lead attached' : ''}
                  onSelect={(payload) => setForm(p => ({ ...p, ...payload }))}
                />
              </div>
              <div>
                <Label>Quote Number</Label>
                <Input value={form.quote_number} onChange={e => setForm(p => ({ ...p, quote_number: e.target.value }))} placeholder="Auto-filled from quote, or type manually" />
              </div>
              <div>
                <Label>Renovation Type</Label>
                <Input value={form.renovation_type} onChange={e => setForm(p => ({ ...p, renovation_type: e.target.value }))} placeholder="e.g. 3PC Bathroom" />
              </div>
              <div>
                <Label>Warranty Type</Label>
                <Select value={form.warranty_type} onValueChange={v => setForm(p => ({ ...p, warranty_type: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{WARRANTY_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Status</Label>
                <Select value={form.status} onValueChange={v => setForm(p => ({ ...p, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Start Date</Label>
                <Input type="date" value={form.start_date} onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))} />
              </div>
              <div>
                <Label>End Date</Label>
                <Input type="date" value={form.end_date} onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))} />
              </div>
              <div>
                <Label>Phone</Label>
                <Input value={form.customer_phone} onChange={e => setForm(p => ({ ...p, customer_phone: e.target.value }))} placeholder="Customer phone" />
              </div>
              <div>
                <Label>Email</Label>
                <Input type="email" value={form.customer_email} onChange={e => setForm(p => ({ ...p, customer_email: e.target.value }))} placeholder="Customer email" />
              </div>
              <div className="col-span-2">
                <Label>Address</Label>
                <Input value={form.customer_address} onChange={e => setForm(p => ({ ...p, customer_address: e.target.value }))} placeholder="Project address" />
              </div>
            </div>
            {/* Claim Details */}
            <div className="pt-2">
              <div className="flex items-center gap-2 mb-1">
                <h4 className="text-sm font-semibold">Claim Details</h4>
                <div className="flex-1 border-t" />
              </div>
              <div className="space-y-3">
                <div>
                  <Label>Claim Title</Label>
                  <Input value={form.claim_title} onChange={e => setForm(p => ({ ...p, claim_title: e.target.value }))} placeholder="Add claim title" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="flex items-center gap-1">Claim # <Info className="w-3 h-3 text-muted-foreground" /></Label>
                    <Input value={form.claim_number} disabled placeholder="(Auto assign)" className="bg-muted/40 text-muted-foreground" />
                  </div>
                  <div>
                    <Label>Category</Label>
                    <Select value={form.claim_category} onValueChange={v => setForm(p => ({ ...p, claim_category: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{CLAIM_CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Priority</Label>
                    <Select value={form.claim_priority} onValueChange={v => setForm(p => ({ ...p, claim_priority: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{CLAIM_PRIORITIES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div />
                  <div className="col-span-2">
                    <Label>Problem Description</Label>
                    <Textarea value={form.problem_description} onChange={e => setForm(p => ({ ...p, problem_description: e.target.value }))} placeholder="Describe the reported problem..." rows={3} />
                  </div>
                  <div className="col-span-2">
                    <Label>Internal Comments</Label>
                    <Textarea value={form.internal_comments} onChange={e => setForm(p => ({ ...p, internal_comments: e.target.value }))} placeholder="Internal notes (hidden from client unless Show client is on)..." rows={2} />
                  </div>
                </div>
              </div>
            </div>

            {/* Assigned Information */}
            <div className="pt-2">
              <div className="flex items-center gap-2 mb-1">
                <h4 className="text-sm font-semibold">Assigned information</h4>
                <div className="flex-1 border-t" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="flex items-center gap-1">Service Coordinator <Info className="w-3 h-3 text-muted-foreground" /></Label>
                  <Select value={form.service_coordinator} onValueChange={v => setForm(p => ({ ...p, service_coordinator: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{coordinatorOptions.map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="flex items-center gap-1">Classification <span className="text-destructive">*</span> <Info className="w-3 h-3 text-muted-foreground" /></Label>
                  <Select value={form.classification} onValueChange={v => setForm(p => ({ ...p, classification: v }))}>
                    <SelectTrigger><SelectValue placeholder="Please Select one" /></SelectTrigger>
                    <SelectContent>{CLASSIFICATIONS.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Added Cost</Label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                    <Input type="number" min="0" step="0.01" value={form.added_cost} onChange={e => setForm(p => ({ ...p, added_cost: parseFloat(e.target.value) || 0 }))} className="pl-6" />
                  </div>
                </div>
                <div>
                  <Label>Follow-up Date</Label>
                  <Input type="date" value={form.follow_up_date} onChange={e => setForm(p => ({ ...p, follow_up_date: e.target.value }))} />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Checkbox id="show-client" checked={!!form.show_client} onCheckedChange={v => setForm(p => ({ ...p, show_client: !!v }))} />
                  <Label htmlFor="show-client" className="cursor-pointer font-normal">Show client?</Label>
                </div>
                <div>
                  <Label className="flex items-center gap-1">Orig. Item/User <Info className="w-3 h-3 text-muted-foreground" /></Label>
                  <Select value={form.orig_item_user} onValueChange={v => setForm(p => ({ ...p, orig_item_user: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{ORIG_ITEM_OPTIONS.map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div>
              <Label>Notes</Label>
              <Textarea value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Additional warranty notes..." rows={2} />
            </div>
            {(form.status === 'Claimed') && (
              <>
                <div>
                  <Label>Claim Date</Label>
                  <Input type="date" value={form.claim_date} onChange={e => setForm(p => ({ ...p, claim_date: e.target.value }))} />
                </div>
                <div>
                  <Label>Claim Description</Label>
                  <Textarea value={form.claim_description} onChange={e => setForm(p => ({ ...p, claim_description: e.target.value }))} placeholder="Describe the warranty claim..." rows={3} />
                </div>
                <div>
                  <Label>Resolved By</Label>
                  <Input value={form.resolved_by} onChange={e => setForm(p => ({ ...p, resolved_by: e.target.value }))} placeholder="Who resolved this claim?" />
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={!form.customer_name || !form.classification || saveMutation.isPending}>
              {editing ? 'Save Changes' : 'Create Warranty'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}