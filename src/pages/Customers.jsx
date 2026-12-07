import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Plus, Search, User, Phone, Mail, MapPin, Pencil, Trash2, UserCheck, Lock } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import CustomerProfileDialog from '@/components/customers/CustomerProfileDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { canWriteLeadAssignment, isSalesConsultant, withoutLeadAssignment, claimLeadForSelf } from '@/lib/leadAssignment';
import { fetchNextLeadNumber } from '@/lib/leadNumberClient';

export default function Customers() {
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('All');
  const [assignedRepFilter, setAssignedRepFilter] = useState('All');
  const { user: currentUser } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', address: '', region: '', lead_id: '' });
  const [isPrivateLead, setIsPrivateLead] = useState(false);
  const [privateLeadNumber, setPrivateLeadNumber] = useState('');
  const [showAssignDialog, setShowAssignDialog] = useState(false);
  const [assigningCustomer, setAssigningCustomer] = useState(null);
  const [selectedRep, setSelectedRep] = useState('');
  const [profileCustomer, setProfileCustomer] = useState(null);
  const queryClient = useQueryClient();

  const isAdmin = currentUser?.role === 'admin';
  const isSalesManager = currentUser?.role === 'sales_manager';
  const isScheduling = currentUser?.role === 'scheduling';

  const { data: customers = [], isLoading } = useQuery({
    queryKey: ['customers', currentUser?.email],
    queryFn: () => {
      if (!currentUser) return [];
      if (isAdmin || isSalesManager || isScheduling) {
        return base44.entities.Customer.list('name', 500);
      }
      // Sales reps only see customers they created
      return base44.entities.Customer.filter({ created_by: currentUser.email }, 'name', 500);
    },
    enabled: !!currentUser,
  });

  const { data: salesReps = [] } = useQuery({
    queryKey: ['salesReps'],
    queryFn: () => base44.entities.User.list('-created_date', 200),
    select: (users) => users.filter(u => u.role === 'user').sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
  });



  const createMutation = useMutation({
    mutationFn: async (data) => {
      const customer = await base44.entities.Customer.create(data);
      // Auto-create a linked Lead record
      const leadPayload = {
        customer_name: data.name,
        email: data.email || '',
        phone: data.phone || '',
        address: data.address || '',
        region: data.region || '',
        customer_id: customer.id,
        status: 'New',
        source: data._isPrivateLead ? 'Private Lead' : 'Manual Entry',
        ...(data._privateLeadNumber ? { booking_id: data._privateLeadNumber } : {}),
        assigned_to_email: currentUser?.email || '',
        assigned_to_name: currentUser?.full_name || '',
      };
      // L19: number the lead when it is created (it used to be saved with none)
      const leadNumber = await fetchNextLeadNumber(base44);
      if (leadNumber) leadPayload.lead_number = leadNumber;
      // Only the roles the Lead entity allows may send the assignment fields;
      // everyone else saves without them (a consultant then claims the lead).
      const canAssign = canWriteLeadAssignment(currentUser);
      const claimSelf = !canAssign && isSalesConsultant(currentUser);
      const lead = await base44.entities.Lead.create(canAssign ? leadPayload : withoutLeadAssignment(leadPayload));
      if (claimSelf) await claimLeadForSelf(lead.id);
      return customer;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      closeForm();
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Customer.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      closeForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Customer.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['customers'] }),
  });

  const assignMutation = useMutation({
    mutationFn: ({ customerId, repEmail, repName }) =>
      base44.entities.Customer.update(customerId, {
        assigned_to_email: repEmail,
        assigned_to_name: repName,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      setShowAssignDialog(false);
      setAssigningCustomer(null);
      setSelectedRep('');
    },
  });

  const generatePrivateLeadNumber = () => {
    const num = Math.floor(100000 + Math.random() * 900000);
    return `PL-${num}`;
  };

  const openCreate = () => {
    setEditingCustomer(null);
    setForm({ name: '', email: '', phone: '', address: '', region: currentUser?.region || '', lead_id: '' });
    setIsPrivateLead(false);
    setPrivateLeadNumber('');
    setShowForm(true);
  };

  const openEdit = (customer) => {
    setEditingCustomer(customer);
    setForm({ name: customer.name, email: customer.email || '', phone: customer.phone || '', address: customer.address || '', region: customer.region || '', lead_id: customer.lead_id || '' });
    setShowForm(true);
  };

  const openAssign = (customer) => {
    setAssigningCustomer(customer);
    setSelectedRep(customer.assigned_to_email || '');
    setShowAssignDialog(true);
  };

  const handleAssignSubmit = () => {
    if (!selectedRep || !assigningCustomer) return;
    const rep = salesReps.find(r => r.email === selectedRep);
    assignMutation.mutate({
      customerId: assigningCustomer.id,
      repEmail: selectedRep,
      repName: rep?.full_name || '',
    });
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingCustomer(null);
  };

  const handleSubmit = () => {
    if (!form.name.trim() || !form.email.trim() || !form.phone.trim() || !form.lead_id.trim()) return;
    if (editingCustomer) {
      updateMutation.mutate({ id: editingCustomer.id, data: form });
    } else {
      createMutation.mutate({ ...form, _isPrivateLead: isPrivateLead, _privateLeadNumber: privateLeadNumber });
    }
  };

  const filtered = customers.filter(c => {
    const matchSearch = !search || c.name?.toLowerCase().includes(search.toLowerCase()) || c.email?.toLowerCase().includes(search.toLowerCase()) || c.phone?.includes(search);
    const matchRegion = regionFilter === 'All' || c.region === regionFilter;
    const matchRep = assignedRepFilter === 'All' || (assignedRepFilter === 'unassigned' ? !c.assigned_to_email : c.assigned_to_email === assignedRepFilter);
    return matchSearch && matchRegion && matchRep;
  });

  if (!currentUser) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Customers</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {filtered.length} {isAdmin ? 'total' : 'your'} customers
          </p>
        </div>
        <Button onClick={openCreate} className="gap-2 shadow-lg shadow-primary/20">
          <Plus className="w-4 h-4" /> New Customer
        </Button>
      </div>

      {/* Search & Filters */}
      <Card className="p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, email or phone..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={regionFilter} onValueChange={setRegionFilter}>
            <SelectTrigger className="w-full sm:w-44 h-9 text-sm"><SelectValue placeholder="All Regions" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Regions</SelectItem>
              <SelectItem value="Ontario">Ontario</SelectItem>
              <SelectItem value="British Columbia">British Columbia</SelectItem>
              <SelectItem value="Calgary">Calgary</SelectItem>
              <SelectItem value="Edmonton">Edmonton</SelectItem>
            </SelectContent>
          </Select>
          {isAdmin && (
            <Select value={assignedRepFilter} onValueChange={setAssignedRepFilter}>
              <SelectTrigger className="w-full sm:w-48 h-9 text-sm"><SelectValue placeholder="All Reps" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All Reps</SelectItem>
                <SelectItem value="unassigned">Unassigned</SelectItem>
                {salesReps.map(rep => (
                  <SelectItem key={rep.email} value={rep.email}>{rep.full_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </Card>

      {/* Content */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <User className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No customers found</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full table-fixed min-w-[700px]">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="w-[180px] text-left text-xs font-semibold text-muted-foreground px-4 py-3">Name</th>
                  <th className="w-[180px] text-left text-xs font-semibold text-muted-foreground px-4 py-3">Email</th>
                  <th className="w-[130px] text-left text-xs font-semibold text-muted-foreground px-4 py-3">Phone</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Address</th>
                  <th className="w-[120px] text-left text-xs font-semibold text-muted-foreground px-4 py-3">Region</th>
                  {isAdmin && <th className="w-[140px] text-left text-xs font-semibold text-muted-foreground px-4 py-3">Assigned To</th>}
                  <th className="w-[90px] text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr key={c.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer" onClick={() => setProfileCustomer(c)}>
                    <td className="px-4 py-3 text-sm font-medium truncate">{c.name}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground truncate">{c.email || '—'}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground truncate">{c.phone || '—'}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground truncate">{c.address || '—'}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground truncate">{c.region || '—'}</td>
                    {isAdmin && <td className="px-4 py-3 text-sm text-muted-foreground truncate">{c.assigned_to_name || 'Unassigned'}</td>}
                    <td className="px-4 py-3 text-right" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        <button className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" onClick={() => openEdit(c)}>
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isAdmin && (
                          <button className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" onClick={() => openAssign(c)}>
                            <UserCheck className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(isAdmin || c.created_by === currentUser.email) && (
                          <button className="p-1.5 rounded hover:bg-muted text-red-400 hover:text-red-600 transition-colors" onClick={() => deleteMutation.mutate(c.id)}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Create / Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <User className="w-5 h-5 text-primary" />
              {editingCustomer ? 'Edit Customer' : 'New Customer'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name *</Label>
              <Input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="Full name" />
            </div>
            <div>
              <Label>Email *</Label>
              <Input type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="email@example.com" />
            </div>
            <div>
              <Label>Phone *</Label>
              <Input value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="(555) 555-5555" />
            </div>
            <div>
              <Label>Address</Label>
              <Input value={form.address} onChange={e => setForm(p => ({ ...p, address: e.target.value }))} placeholder="Full address" />
            </div>
            <div>
              <Label>Region</Label>
              <Select value={form.region} onValueChange={val => setForm(p => ({ ...p, region: val }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Select region..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Ontario">Ontario</SelectItem>
                  <SelectItem value="British Columbia">British Columbia</SelectItem>
                  <SelectItem value="Calgary">Calgary</SelectItem>
                  <SelectItem value="Edmonton">Edmonton</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {!editingCustomer && (
              <div className="rounded-lg border border-border p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-muted-foreground" />
                    <Label className="cursor-pointer">Private Lead</Label>
                  </div>
                  <Switch
                    checked={isPrivateLead}
                    onCheckedChange={(val) => {
                      setIsPrivateLead(val);
                      setPrivateLeadNumber(val ? generatePrivateLeadNumber() : '');
                    }}
                  />
                </div>
                {isPrivateLead && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-xs text-muted-foreground">Lead #:</span>
                    <span className="font-mono font-bold text-sm text-primary">{privateLeadNumber}</span>
                    <button
                      type="button"
                      className="text-xs text-muted-foreground underline ml-auto"
                      onClick={() => setPrivateLeadNumber(generatePrivateLeadNumber())}
                    >
                      Regenerate
                    </button>
                  </div>
                )}
              </div>
            )}
            <div>
              <Label>Lead ID <span className="text-destructive">*</span></Label>
              <Input value={form.lead_id} onChange={e => setForm(p => ({ ...p, lead_id: e.target.value }))} placeholder="Lead ID" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeForm}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={!form.name.trim() || !form.email.trim() || !form.phone.trim() || (!editingCustomer && !form.lead_id.trim()) || createMutation.isPending || updateMutation.isPending}>
              {editingCustomer ? 'Save Changes' : 'Create Customer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Customer Profile Dialog */}
      <CustomerProfileDialog
        customer={profileCustomer}
        onClose={() => setProfileCustomer(null)}
      />

      {/* Assign Sales Rep Dialog */}
      <Dialog open={showAssignDialog} onOpenChange={setShowAssignDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-primary" />
              Assign to Sales Rep
            </DialogTitle>
          </DialogHeader>
          {assigningCustomer && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-lg p-3 text-sm">
                <p className="font-semibold">{assigningCustomer.name}</p>
              </div>
              <div>
                <Label>Sales Rep</Label>
                <Select value={selectedRep} onValueChange={setSelectedRep}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a sales rep..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={null}>Unassigned</SelectItem>
                    {salesReps.map(rep => (
                      <SelectItem key={rep.email} value={rep.email}>
                        {rep.full_name} ({rep.email})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAssignDialog(false)}>Cancel</Button>
            <Button onClick={handleAssignSubmit} disabled={assignMutation.isPending}>
              Assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}