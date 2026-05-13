import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { UserPlus, User } from 'lucide-react';

export default function CustomerSection({ quote, setQuote, readOnly = false }) {
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCust, setNewCust] = useState({ name: '', email: '', phone: '', address: '', region: '', lead_id: '' });

  const CANADIAN_REGIONS = [
    'Alberta', 'British Columbia', 'Manitoba', 'New Brunswick',
    'Newfoundland and Labrador', 'Northwest Territories', 'Nova Scotia',
    'Nunavut', 'Ontario', 'Prince Edward Island', 'Quebec', 'Saskatchewan', 'Yukon',
  ];
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    base44.auth.me().then(setCurrentUser);
  }, []);

  const [extraCustomers, setExtraCustomers] = useState([]);

  const { data: customers = [], refetch } = useQuery({
    queryKey: ['customers', currentUser?.email],
    queryFn: async () => {
      if (!currentUser) return [];
      const allCustomers = await base44.entities.Customer.list('name', 500);
      if (currentUser.role === 'user') {
        return allCustomers.filter(c =>
          c.assigned_to_email === currentUser.email ||
          c.created_by === currentUser.email
        );
      }
      return allCustomers;
    },
    enabled: !!currentUser,
  });

  const { data: stores = [] } = useQuery({
    queryKey: ['sharepointStores'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getSharePointStores', {});
      return (res.data.items || [])
        .filter(item => item.StoreNumber && item.StoreName)
        .map(item => ({
          store_number: String(item.StoreNumber),
          store_name: String(item.StoreName),
          district: String(item.District || ''),
        }))
        .sort((a, b) => a.store_number.localeCompare(b.store_number));
    },
    staleTime: 0,
  });

  const allCustomers = [...customers, ...extraCustomers.filter(e => !customers.find(c => c.id === e.id))];

  const selectCustomer = (custId) => {
    const c = allCustomers.find(x => x.id === custId);
    if (c) {
      setQuote(prev => ({
        ...prev,
        customer_id: c.id,
        customer_name: c.name,
        customer_email: c.email || '',
        customer_phone: c.phone || '',
        customer_address: c.address || '',
        lead_id: c.lead_id || prev.lead_id || '',
      }));
    }
  };

  const createCustomer = async () => {
    const custData = { ...newCust };
    if (currentUser?.role === 'user') {
      custData.assigned_to_email = currentUser.email;
      custData.assigned_to_name = currentUser.full_name || '';
    }
    const created = await base44.entities.Customer.create(custData);
    setExtraCustomers(prev => [...prev, created]);
    setQuote(prev => ({
      ...prev,
      customer_id: created.id,
      customer_name: created.name,
      customer_email: created.email || '',
      customer_phone: created.phone || '',
      customer_address: created.address || '',
      lead_id: created.lead_id || prev.lead_id || '',
    }));
    setShowNewCustomer(false);
    setNewCust({ name: '', email: '', phone: '', address: '', region: '', lead_id: '' });
    refetch();
  };

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Customer</Label>
          <div className="flex gap-2">
             {readOnly ? (
               <Input value={quote.customer_name || ''} readOnly className="bg-muted/50 flex-1" />
             ) : (
               <>
                 <Select value={quote.customer_id || ''} onValueChange={selectCustomer}>
                   <SelectTrigger className="flex-1">
                     <SelectValue placeholder="Select customer" />
                   </SelectTrigger>
                   <SelectContent>
                     {allCustomers.map(c => (
                       <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                     ))}
                   </SelectContent>
                 </Select>
                 <Button data-tour="add-customer-btn" variant="outline" size="icon" onClick={() => setShowNewCustomer(true)} className="shrink-0">
                   <UserPlus className="w-4 h-4" />
                 </Button>
               </>
             )}
           </div>
        </div>

        <div>
          <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Email</Label>
          <Input value={quote.customer_email || ''} onChange={e => setQuote(p => ({ ...p, customer_email: e.target.value }))} placeholder="customer@email.com" readOnly={readOnly} disabled={readOnly} />
        </div>

        <div>
          <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Phone</Label>
          <Input value={quote.customer_phone || ''} onChange={e => setQuote(p => ({ ...p, customer_phone: e.target.value }))} placeholder="(555) 555-5555" readOnly={readOnly} disabled={readOnly} />
        </div>

        <div className="md:col-span-2 lg:col-span-3">
          <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Address</Label>
          <Input value={quote.customer_address || ''} onChange={e => setQuote(p => ({ ...p, customer_address: e.target.value }))} placeholder="Full address" readOnly={readOnly} disabled={readOnly} />
        </div>

        <div>
          <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Store Number</Label>
          <Input
            value={quote.store_number || ''}
            onChange={e => {
              const val = e.target.value;
              setQuote(p => ({ ...p, store_number: val }));
              const match = stores.find(s => s.store_number === val);
              if (match) {
                setQuote(p => ({ ...p, store_number: match.store_number, store_name: match.store_name, district: match.district }));
              }
            }}
            placeholder="e.g. 7002"
            list="store-list"
            readOnly={readOnly}
            disabled={readOnly}
          />
          <datalist id="store-list">
            {stores.map(s => (
              <option key={s.store_number} value={s.store_number}>{s.store_number} - {s.store_name}</option>
            ))}
          </datalist>
        </div>

        <div>
          <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Store Name</Label>
          <Input value={quote.store_name || ''} onChange={e => setQuote(p => ({ ...p, store_name: e.target.value }))} placeholder="Store name" readOnly={readOnly} disabled={readOnly} />
        </div>

        <div>
          <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">District</Label>
          <Input value={quote.district || ''} onChange={e => setQuote(p => ({ ...p, district: e.target.value }))} placeholder="District" readOnly={readOnly} disabled={readOnly} />
        </div>

        <div>
          <Label className="text-xs font-medium text-muted-foreground mb-1.5 block">Lead ID</Label>
          <Input value={quote.lead_id || ''} onChange={e => setQuote(p => ({ ...p, lead_id: e.target.value }))} placeholder="Lead ID" readOnly={readOnly} disabled={readOnly} />
        </div>
      </div>

      <Dialog open={showNewCustomer} onOpenChange={setShowNewCustomer}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><User className="w-5 h-5 text-primary" /> New Customer</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name *</Label>
              <Input value={newCust.name} onChange={e => setNewCust(p => ({ ...p, name: e.target.value }))} />
            </div>
            <div>
              <Label>Email</Label>
              <Input value={newCust.email} onChange={e => setNewCust(p => ({ ...p, email: e.target.value }))} />
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={newCust.phone} onChange={e => setNewCust(p => ({ ...p, phone: e.target.value }))} />
            </div>
            <div>
              <Label>Address</Label>
              <Input value={newCust.address} onChange={e => setNewCust(p => ({ ...p, address: e.target.value }))} />
            </div>
            <div>
              <Label>Region</Label>
              <Select value={newCust.region} onValueChange={v => setNewCust(p => ({ ...p, region: v }))}>
                <SelectTrigger><SelectValue placeholder="Select region" /></SelectTrigger>
                <SelectContent>
                  {CANADIAN_REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Lead ID</Label>
              <Input value={newCust.lead_id} onChange={e => setNewCust(p => ({ ...p, lead_id: e.target.value }))} placeholder="Lead ID" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewCustomer(false)}>Cancel</Button>
            <Button onClick={createCustomer} disabled={!newCust.name}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}