import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Plus, Search, User, Phone, Mail, MapPin, Pencil, Trash2, UserCheck, Lock } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import CustomerProfileDialog from '@/components/customers/CustomerProfileDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNavigate } from 'react-router-dom';

export default function Customers() {
  const [search, setSearch] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const navigate = useNavigate();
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

  useEffect(() => {
    base44.auth.me().then(u => {
      setCurrentUser(u);
      if (u?.role === 'user') navigate('/leads', { replace: true });
    });
  }, []);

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
    select: (users) => users.filter(u => u.role === 'user'),
  });



  const createMutation = useMutation({
    mutationFn: async (data) => {
      const customer = await base44.entities.Customer.create(data);
      // Auto-create a linked Lead record
      await base44.entities.Lead.create({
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
      });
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

  const filtered = customers.filter(c =>
    !search ||
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.email?.toLowerCase().includes(search.toLowerCase()) ||
    c.phone?.includes(search)
  );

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

      {/* Search */}
      <Card className="p-4 mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by name, email or phone..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(c => (
            <div
              key={c.id}
              className="relative rounded-xl cursor-pointer hover:shadow-lg transition-all duration-200 overflow-hidden group"
              style={{ background: 'linear-gradient(135deg, #dde3f0 0%, #eef0f8 40%, #f8f9ff 100%)', boxShadow: '0 2px 12px 0 rgba(100,110,160,0.08)' }}
              onClick={() => setProfileCustomer(c)}
            >
              <div className="flex items-stretch gap-0 p-3">
                {/* Avatar */}
                <div className="flex items-center justify-center shrink-0 mr-3">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #b0b8d8 0%, #8a90b8 100%)', boxShadow: '0 0 0 2px rgba(255,255,255,0.6)' }}>
                    <User className="w-5 h-5 text-white" />
                  </div>
                </div>
                {/* Content */}
                <div className="flex-1 min-w-0">
                  {/* Name + assignment chip */}
                  <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
                    <p className="font-semibold text-[13px] text-slate-800 truncate">{c.name}</p>
                    {isAdmin && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-white" style={{ background: '#6b7280' }}>
                        → {c.assigned_to_name || 'Unassigned'}
                      </span>
                    )}
                  </div>
                  {/* Contact details */}
                  <div className="space-y-0.5 text-[11px] text-slate-700">
                    {c.email && (
                      <div className="flex items-center gap-1.5">
                        <Mail className="w-3 h-3 shrink-0 text-blue-500" />
                        <span className="truncate">{c.email}</span>
                      </div>
                    )}
                    {c.phone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3 h-3 shrink-0 text-green-500" />
                        <span className="truncate">{c.phone}</span>
                      </div>
                    )}
                    {c.address && (
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3 h-3 shrink-0 text-red-500" />
                        <span className="truncate">{c.address}</span>
                      </div>
                    )}
                    {c.region && (
                      <p className="text-slate-500 text-[10px] pt-0.5">{c.region}</p>
                    )}
                  </div>
                </div>
                {/* Action buttons */}
                <div className="flex flex-col gap-0.5 ml-1.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                  <button className="p-1 rounded-lg hover:bg-white/60 text-slate-500 hover:text-slate-800 transition-colors" onClick={() => openEdit(c)}>
                    <Pencil className="w-3 h-3" />
                  </button>
                  {isAdmin && (
                    <button className="p-1 rounded-lg hover:bg-white/60 text-slate-500 hover:text-slate-800 transition-colors" onClick={() => openAssign(c)}>
                      <UserCheck className="w-3 h-3" />
                    </button>
                  )}
                  {(isAdmin || c.created_by === currentUser.email) && (
                    <button className="p-1 rounded-lg hover:bg-white/60 text-red-400 hover:text-red-600 transition-colors" onClick={() => deleteMutation.mutate(c.id)}>
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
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
              <Input value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="email@example.com" />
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