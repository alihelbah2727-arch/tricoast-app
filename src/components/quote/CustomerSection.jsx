import { fetchCompleteRecords } from '@/lib/kpiFetch';
import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { UserPlus, User, Lock } from 'lucide-react';
import { toast } from 'sonner';
import AddressAutocompleteInput from '@/components/scheduling/AddressAutocompleteInput';
import { useLanguage } from '@/lib/LanguageContext';
import { canWriteLeadAssignment, isSalesConsultant, withoutLeadAssignment, claimLeadForSelf } from '@/lib/leadAssignment';

const RING = 'ring-2 ring-destructive border-destructive bg-destructive/5';
export default function CustomerSection({ quote, setQuote, readOnly = false, lead = null, setLead, missingFields }) {
  const { t } = useLanguage();
  const miss = (key) => (missingFields && missingFields.has(key)) ? RING : '';
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCust, setNewCust] = useState({ name: '', email: '', phone: '', address: '', region: '', lead_id: '' });
  const [isPrivateLead, setIsPrivateLead] = useState(false);
  const [privateLeadNumber, setPrivateLeadNumber] = useState('');

  // Booking ID is editable in the Quote Builder (including post-sale corrections)
  const isSold = ['Sold', 'Sold Paid in Full'].includes(quote.status);
  const canEditBookingId = !readOnly || isSold;
  const [bookingIdDraft, setBookingIdDraft] = useState(lead?.booking_id || '');
  const [savingBookingId, setSavingBookingId] = useState(false);

  useEffect(() => {
    setBookingIdDraft(lead?.booking_id || '');
  }, [lead?.booking_id]);

  const commitBookingId = async () => {
    const newValue = bookingIdDraft.trim();
    if (!quote.lead_id) return;
    if (newValue === (lead?.booking_id || '').trim()) return;
    setSavingBookingId(true);
    try {
      await base44.entities.Lead.update(quote.lead_id, { booking_id: newValue });
      if (setLead) setLead(prev => (prev ? { ...prev, booking_id: newValue } : prev));
      toast.success('Booking ID updated');
    } catch (e) {
      toast.error('Failed to update Booking ID');
      setBookingIdDraft(lead?.booking_id || '');
    } finally {
      setSavingBookingId(false);
    }
  };

  const generatePrivateLeadNumber = () => {
    const num = Math.floor(100000 + Math.random() * 900000);
    return `PL-${num}`;
  };

  const openNewCustomer = () => {
    setNewCust({ name: '', email: '', phone: '', address: '', region: currentUser?.region || '', lead_id: '' });
    setIsPrivateLead(false);
    setPrivateLeadNumber('');
    setShowNewCustomer(true);
  };

  const CANADIAN_REGIONS = [
    'Alberta', 'Calgary', 'Edmonton', 'Red Deer', 'British Columbia', 'Vancouver - Mainland', 'Victoria', 'Kelowna', 'Manitoba', 'New Brunswick',
    'Newfoundland and Labrador', 'Northwest Territories', 'Nova Scotia',
    'Nunavut', 'Ontario', 'GTA', 'Ottawa', 'Prince Edward Island', 'Quebec', 'Montreal', 'Quebec City', 'Saskatchewan', 'Yukon',
  ];
  const { user: currentUser } = useAuth();
  // New UI: once a quote belongs to a lead, moving it to another customer or store is for a
  // sales manager or admin. A quote started blank can still be given its customer and store.
  // Only consultants (role 'user') are locked to the lead's customer and store (O4/O5).
  const isManager = !!currentUser && currentUser.role !== 'user';
  const lockToLead = !readOnly && !isManager && !!quote.lead_id && !!quote.customer_id && !!(quote.id || quote.created_date);
  const managerNote = lockToLead ? <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground" data-testid="manager-only">Manager or admin only</p> : null;

  const [extraCustomers, setExtraCustomers] = useState([]);

  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [debouncedCustomerSearch, setDebouncedCustomerSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedCustomerSearch(customerSearch.trim()), 350);
    return () => clearTimeout(timer);
  }, [customerSearch]);
  const { data: customers = [], refetch } = useQuery({
    queryKey: ['customer-picker', currentUser?.email, currentUser?.role, debouncedCustomerSearch],
    queryFn: () => {
      const query = {};
      if (currentUser.role === 'user') {
        query.$or = [{ assigned_to_email: currentUser.email }, { created_by: currentUser.email }];
      }
      if (debouncedCustomerSearch) {
        const escaped = Array.from(debouncedCustomerSearch, c => /[a-z0-9 ]/i.test(c) ? c : String.fromCharCode(92) + c).join('');
        query.name = { $regex: escaped, $options: 'i' };
      }
      return base44.entities.Customer.filter(query, 'name', 50);
    },
    enabled: !!currentUser && customerPickerOpen && !readOnly,
    staleTime: 60000,
    retry: false,
  });

  const { data: stores = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => fetchCompleteRecords('StoreCatalog', {}, { sort: 'store_name', fields: ['id', 'created_date', 'store_number', 'store_name', 'district', 'address', 'status'] }),
    select: (items) => items.filter(item => item.store_number).map(item => ({
      store_number: String(item.store_number),
      store_name: String(item.store_name || ''),
      district: String(item.district || ''),
    })).sort((a, b) => a.store_number.localeCompare(b.store_number, undefined, { numeric: true })),
    staleTime: 5 * 60 * 1000,
  });

  // Always include the current quote's customer so the name shows even before the full list loads
  const currentCustomerStub = quote.customer_id && quote.customer_name
    ? [{ id: quote.customer_id, name: quote.customer_name, email: quote.customer_email, phone: quote.customer_phone, address: quote.customer_address, region: quote.region, lead_id: quote.lead_id }]
    : [];
  const allCustomers = [
    ...customers,
    ...extraCustomers.filter(e => !customers.find(c => c.id === e.id)),
    ...currentCustomerStub.filter(s => !customers.find(c => c.id === s.id) && !extraCustomers.find(c => c.id === s.id)),
  ];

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
        region: c.region || prev.region || '',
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

    // Create a linked Lead record
    const leadData = {
      customer_name: custData.name,
      email: custData.email || '',
      phone: custData.phone || '',
      address: custData.address || '',
      region: custData.region || '',
      customer_id: created.id,
      status: 'New',
      source: isPrivateLead ? 'Private Lead' : 'Manual Entry',
      assigned_to_email: currentUser?.email || '',
      assigned_to_name: currentUser?.full_name || '',
    };
    if (isPrivateLead && privateLeadNumber) {
      leadData.booking_id = privateLeadNumber;
    }
    // Only the roles the Lead entity allows may send the assignment fields;
    // everyone else saves without them (a consultant then claims the lead).
    const canAssign = canWriteLeadAssignment(currentUser);
    const claimSelf = !canAssign && isSalesConsultant(currentUser);
    const lead = await base44.entities.Lead.create(canAssign ? leadData : withoutLeadAssignment(leadData));
    if (claimSelf) await claimLeadForSelf(lead.id);

    setExtraCustomers(prev => [...prev, created]);
    setQuote(prev => ({
      ...prev,
      customer_id: created.id,
      customer_name: created.name,
      customer_email: created.email || '',
      customer_phone: created.phone || '',
      customer_address: created.address || '',
      lead_id: newCust.lead_id || lead.id || prev.lead_id || '',
      is_private_lead: isPrivateLead ? true : prev.is_private_lead,
    }));
    setShowNewCustomer(false);
    setNewCust({ name: '', email: '', phone: '', address: '', region: '', lead_id: '' });
    setIsPrivateLead(false);
    setPrivateLeadNumber('');
    refetch();
  };

  return (
    <>
      <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Label className="text-[11px] text-muted-foreground mb-1 block leading-none">{t('builder.field.customer')}</Label>
          <div className="flex gap-2">
             {readOnly || lockToLead ? (
               <Input value={quote.customer_name || ''} readOnly title={lockToLead ? 'Only a sales manager or admin can move a quote to another customer' : undefined} className="bg-muted/50 flex-1" />
             ) : (
               <>
                <Combobox
                    className={`flex-1 ${miss('customer_name')}`}
                    options={allCustomers.map(c => ({ value: c.id, label: c.name }))}
                    value={quote.customer_id || ''}
                    onValueChange={selectCustomer}
                    onOpenChange={setCustomerPickerOpen}
                    onSearchChange={setCustomerSearch}
                    placeholder={quote.customer_name || "Select customer"}
                    searchPlaceholder="Search customers..."
                    emptyText="No customers found."
                  />
                <Button data-tour="add-customer-btn" variant="outline" size="icon" onClick={openNewCustomer} className="shrink-0">
                  <UserPlus className="w-4 h-4" />
                </Button>
               </>
             )}
           </div>
           {managerNote}
        </div>

        <div>
          <Label className="text-[11px] text-muted-foreground mb-1 block leading-none">{t('builder.field.email')}</Label>
          <Input type="email" value={quote.customer_email || ''} onChange={e => setQuote(p => ({ ...p, customer_email: e.target.value }))} placeholder="customer@email.com" readOnly={readOnly} disabled={readOnly} className="h-8 text-xs" />
        </div>

        <div>
          <Label className="text-[11px] text-muted-foreground mb-1 block leading-none">{t('builder.field.phone')}</Label>
          <Input value={quote.customer_phone || ''} onChange={e => setQuote(p => ({ ...p, customer_phone: e.target.value }))} placeholder="(555) 555-5555" readOnly={readOnly} disabled={readOnly} className="h-8 text-xs" />
        </div>

        <div>
          <Label className="text-[11px] text-muted-foreground mb-1 block leading-none">{canEditBookingId ? t('builder.field.bookingIdEditable') : t('builder.field.bookingId')}</Label>
          {canEditBookingId ? (
            <Input
              value={bookingIdDraft}
              onChange={e => setBookingIdDraft(e.target.value)}
              onBlur={commitBookingId}
              disabled={savingBookingId}
              placeholder="—"
              className="h-8 text-xs"
            />
          ) : (
            <Input value={lead?.booking_id || ''} readOnly className="h-8 text-xs bg-muted/50" placeholder="—" />
          )}
        </div>

        <div className="sm:col-span-2">
          <Label className="text-[11px] text-muted-foreground mb-1 block leading-none">{t('builder.field.address')}</Label>
          <AddressAutocompleteInput
            value={quote.customer_address || ''}
            onChange={(v) => setQuote(p => ({ ...p, customer_address: v }))}
            onSelect={(s) => setQuote(p => ({ ...p, customer_address: s.label, customer_city: s.city || p.customer_city, customer_postal_code: s.postcode || p.customer_postal_code }))}
            placeholder="Full address"
            inputClassName="h-8 text-xs pl-8 pr-8 w-full"
          />
        </div>

        {!quote.is_private_lead && (
        <div>
          <Label className="text-[11px] text-muted-foreground mb-1 block leading-none">{t('builder.field.store')} <span className="text-destructive">*</span></Label>
          {readOnly || (lockToLead && !!quote.store_number) ? (
            <>
              <Input value={quote.store_number ? `${quote.store_number} – ${quote.store_name}` : ''} readOnly title={lockToLead ? 'Only a sales manager or admin can change the store' : undefined} className="bg-muted/50" />
              {managerNote}
            </>
          ) : (
            <Combobox
               className={miss('store_number') || undefined}
               options={[{ value: '__blank__', label: '— None —' }, ...stores.map(s => ({ value: s.store_number, label: `${s.store_number} – ${s.store_name}` }))]}
               value={quote.store_number || ''}
               onValueChange={val => {
                if (val === '__blank__') {
                  setQuote(p => ({ ...p, store_number: '', store_name: '', district: '' }));
                  return;
                }
                const match = stores.find(s => s.store_number === val);
                if (match) {
                  setQuote(p => ({ ...p, store_number: match.store_number, store_name: match.store_name, district: match.district }));
                }
              }}
              placeholder="Select store..."
              searchPlaceholder="Search by number or name..."
              emptyText="No stores found."
            />
          )}
        </div>
        )}

        {/* New UI: a private lead has no store, so an empty district box is not shown for it */}
        {(!quote.is_private_lead || quote.district) && (
        <div>
          <Label className="text-[11px] text-muted-foreground mb-1 block leading-none">{t('builder.field.district')}</Label>
          <Input value={quote.district || ''} readOnly className="h-8 text-xs bg-muted/50" placeholder="Auto-filled from store" />
        </div>
        )}
      </div>

      <Dialog open={showNewCustomer} onOpenChange={setShowNewCustomer}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><User className="w-5 h-5 text-primary" /> {t('builder.field.customer')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>{t('builder.field.name')} *</Label>
              <Input value={newCust.name} onChange={e => setNewCust(p => ({ ...p, name: e.target.value }))} />
            </div>
            <div>
              <Label>{t('builder.field.email')} *</Label>
              <Input type="email" value={newCust.email} onChange={e => setNewCust(p => ({ ...p, email: e.target.value }))} placeholder="customer@email.com" />
            </div>
            <div>
              <Label>{t('builder.field.phone')} *</Label>
              <Input value={newCust.phone} onChange={e => setNewCust(p => ({ ...p, phone: e.target.value }))} placeholder="(555) 555-5555" />
            </div>
            <div>
              <Label>{t('builder.field.address')}</Label>
              <AddressAutocompleteInput
                value={newCust.address}
                onChange={(v) => setNewCust(p => ({ ...p, address: v }))}
                onSelect={(s) => setNewCust(p => ({ ...p, address: s.label }))}
                placeholder="Full address"
                inputClassName="h-9 text-sm pl-8 pr-8 w-full"
              />
            </div>
            <div>
              <Label>{t('builder.field.region')}</Label>
              <Select value={newCust.region} onValueChange={v => setNewCust(p => ({ ...p, region: v }))}>
                <SelectTrigger><SelectValue placeholder="Select region" /></SelectTrigger>
                <SelectContent>
                  {CANADIAN_REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-lg border border-border p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-muted-foreground" />
                  <Label className="cursor-pointer">{t('builder.field.privateLead')}</Label>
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
                  <span className="text-xs text-muted-foreground">{t('builder.field.leadNumber')}</span>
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
            <div>
              <Label>{t('builder.field.leadId')} <span className="text-destructive">*</span></Label>
              <Input value={newCust.lead_id} onChange={e => setNewCust(p => ({ ...p, lead_id: e.target.value }))} placeholder="Lead ID" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewCustomer(false)}>Cancel</Button>
            <Button onClick={createCustomer} disabled={!newCust.name.trim() || !newCust.email.trim() || !newCust.phone.trim() || !newCust.lead_id.trim()}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}