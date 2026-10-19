import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { UserCheck, FilePlus, Search, Loader2, ArrowLeft, Calendar, Hammer, FileText, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';

const RENOVATION_TYPES = [
  '3PC Bathroom', '4 Piece Bathroom', 'Powder Room',
  'Basement Bath New Build', 'Full Kitchen Renovation', 'Home Renos',
  'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install',
];

const REGIONS = ['Ontario', 'British Columbia', 'Calgary', 'Edmonton'];

export default function NewQuoteDialog({ open, onOpenChange }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState(null); // 'existing' | 'new'
  const [leadSearch, setLeadSearch] = useState('');
  const [selectedLead, setSelectedLead] = useState(null);
  const [siteVisitDate, setSiteVisitDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdQuoteId, setCreatedQuoteId] = useState(null);
  const [isPrivateLead, setIsPrivateLead] = useState(false);
  const [privateLeadNumber, setPrivateLeadNumber] = useState('');
  // City / postal code collected for an existing lead that is missing them
  const [existingLocation, setExistingLocation] = useState({ city: '', postal_code: '' });

  // New lead form
  const [newLead, setNewLead] = useState({
    customer_name: '', phone: '', email: '', address: '', city: '', postal_code: '',
    region: user?.region || '', renovation_type: '', site_visit_date: '',
    booking_id: '', store_number: '', store_name: '',
  });

  const generatePrivateLeadNumber = () => {
    const num = Math.floor(100000 + Math.random() * 900000);
    return `PL-${num}`;
  };

  const { data: stores = [] } = useQuery({
    queryKey: ['store-catalog'],
    queryFn: () => base44.entities.StoreCatalog.list(),
    enabled: open && mode === 'new',
  });

  const { data: leads = [], isLoading: leadsLoading } = useQuery({
    queryKey: ['leads-for-quote-dialog', user?.email, user?.role],
    queryFn: () => {
      const q = {};
      if (user?.role === 'user') q.assigned_to_email = user.email;
      return base44.entities.Lead.filter(q, '-created_date', 200);
    },
    enabled: open && (mode === 'existing' || mode === 'new'),
  });

  const filteredLeads = leads.filter(l => {
    if (!leadSearch) return true;
    const s = leadSearch.toLowerCase();
    return (
      l.customer_name?.toLowerCase().includes(s) ||
      l.phone?.includes(s) ||
      l.email?.toLowerCase().includes(s) ||
      l.address?.toLowerCase().includes(s)
    );
  });

  const reset = () => {
    setMode(null);
    setLeadSearch('');
    setSelectedLead(null);
    setSiteVisitDate('');
    setError('');
    setSubmitting(false);
    setCreatedQuoteId(null);
    setIsPrivateLead(false);
    setNewLead({ customer_name: '', phone: '', email: '', address: '', city: '', postal_code: '', region: user?.region || '', renovation_type: '', site_visit_date: '', booking_id: '', store_number: '', store_name: '' });
    setExistingLocation({ city: '', postal_code: '' });
  };

  const handleClose = (val) => {
    reset();
    onOpenChange(val);
  };

  const handleFromExistingLead = async () => {
    if (!selectedLead || !siteVisitDate) {
      setError('Please select a lead and enter a site visit date.');
      return;
    }
    // Backfill: leads missing city / postal code must have them entered before a quote is created
    const city = (selectedLead.city || existingLocation.city).trim();
    const postal = (selectedLead.postal_code || existingLocation.postal_code).trim();
    if (!city || !postal) {
      setError('City and postal code are required for this lead.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      // Update lead with site visit date (and fill in any missing city / postal code)
      const leadUpdate = { site_visit_date: siteVisitDate };
      if (!selectedLead.city) leadUpdate.city = city;
      if (!selectedLead.postal_code) leadUpdate.postal_code = postal;
      await base44.entities.Lead.update(selectedLead.id, leadUpdate);
      // Create quote from lead
      const res = await base44.functions.invoke('createQuoteFromLead', { lead_id: selectedLead.id, force: true });
      const quoteId = res?.data?.quote_id;
      if (!quoteId) throw new Error(res?.data?.message || 'Could not create quote');
      setCreatedQuoteId(quoteId);
    } catch (e) {
      const backendErr = e?.response?.data?.error || e?.data?.error || e?.message || 'Failed to create quote';
      const isRateLimit = /rate limit|limit exceeded|traffic volume|429/i.test(String(backendErr));
      setError(isRateLimit
        ? 'The system is busy right now — please wait a few seconds and try again.'
        : backendErr);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFromNewLead = async () => {
    const bookingIdValue = isPrivateLead && !newLead.booking_id ? generatePrivateLeadNumber() : newLead.booking_id;
    if (!newLead.customer_name || !newLead.site_visit_date || !bookingIdValue || !newLead.email || !newLead.renovation_type || !newLead.address.trim() || !newLead.city.trim() || !newLead.postal_code.trim()) {
      setError('Customer name, Lead ID#, email, address, city, postal code, renovation type, and site visit date are required.');
      return;
    }

    // Duplicate check: same booking_id or same name+email
    const nameLower = newLead.customer_name.toLowerCase().trim();
    const emailLower = newLead.email.toLowerCase().trim();
    const dupe = leads.find(l => {
      if (bookingIdValue && l.booking_id === bookingIdValue) return true;
      if (emailLower && l.email?.toLowerCase().trim() === emailLower && l.customer_name?.toLowerCase().trim() === nameLower) return true;
      return false;
    });
    if (dupe) {
      setError(`A lead for ${dupe.customer_name} already exists (Lead ID: ${dupe.booking_id}). Please use "From an Existing Lead" to create a quote under it.`);
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      // Server-side duplicate guard: the in-memory `leads` list above is a stale
      // snapshot and is NOT refreshed when a previous attempt created a lead but
      // then failed to create the quote. Without this live check, every retry
      // passed the stale dupe check and created another orphan lead (one user
      // produced 9 identical leads for the same booking_id in ~75s). Query the
      // DB fresh so a retry immediately sees the lead it just created.
      if (bookingIdValue) {
        const fresh = await base44.entities.Lead.filter({ booking_id: bookingIdValue }, '-created_date', 5);
        if (fresh && fresh.length > 0) {
          setError(`A lead for ${newLead.customer_name} already exists (Lead ID: ${bookingIdValue}). Please use "From an Existing Lead" to create a quote under it.`);
          setSubmitting(false);
          return;
        }
      }

      // Find existing parent lead for same customer (same name or email)
      const parentLead = leads.find(l =>
        !l.parent_lead_id && (
          (emailLower && l.email?.toLowerCase().trim() === emailLower) ||
          l.customer_name?.toLowerCase().trim() === nameLower
        )
      );

      // Create lead (linked as child if customer already exists)
      const lead = await base44.entities.Lead.create({
        customer_name: newLead.customer_name,
        phone: newLead.phone,
        email: newLead.email,
        address: newLead.address,
        city: newLead.city.trim(),
        postal_code: newLead.postal_code.trim(),
        region: newLead.region,
        renovation_type: newLead.renovation_type,
        site_visit_date: newLead.site_visit_date,
        booking_id: bookingIdValue,
        store_number: newLead.store_number || undefined,
        store_name: newLead.store_name || undefined,
        source: isPrivateLead ? 'Private Lead' : undefined,
        is_private: isPrivateLead,
        assigned_to_email: user?.email,
        assigned_to_name: user?.full_name,
        status: 'In Progress',
        date_lead_captured: new Date().toISOString().split('T')[0],
        parent_lead_id: parentLead ? parentLead.id : undefined,
      });
      // Refresh the leads cache the moment a lead is committed, even if the
      // quote creation below fails — otherwise the stale cache hides this lead
      // from the dupe check and a retry creates another orphan lead.
      queryClient.invalidateQueries({ queryKey: ['leads-for-quote-dialog'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });

      // Create quote from new lead
      const res = await base44.functions.invoke('createQuoteFromLead', { lead_id: lead.id });
      const quoteId = res?.data?.quote_id;
      if (!quoteId) throw new Error('Could not create quote from lead');
      setCreatedQuoteId(quoteId);
    } catch (e) {
      const backendErr = e?.response?.data?.error || e?.data?.error || e?.message || 'Failed to create quote';
      const isRateLimit = /rate limit|limit exceeded|traffic volume|429/i.test(String(backendErr));
      setError(isRateLimit
        ? 'The system is busy right now — please wait a few seconds and try again.'
        : backendErr);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {mode && (
              <button onClick={() => { setMode(null); setError(''); setSelectedLead(null); }} className="mr-1 text-muted-foreground hover:text-foreground">
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            Create New Quote
          </DialogTitle>
        </DialogHeader>

        {/* Step 1: Choose mode */}
        {!createdQuoteId && !mode && (
          <div className="flex flex-col gap-3 py-2">
            <p className="text-sm text-muted-foreground">How would you like to create this quote?</p>
            <button
              onClick={() => setMode('existing')}
              className="flex items-start gap-4 p-4 rounded-xl border-2 border-border hover:border-primary hover:bg-primary/5 transition-all text-left"
            >
              <div className="p-2 rounded-lg bg-blue-50 text-blue-600 mt-0.5">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-sm">From an Existing Lead</p>
                <p className="text-xs text-muted-foreground mt-0.5">Select a lead, set the site visit date, and the quote will be created automatically.</p>
              </div>
            </button>
            <button
              onClick={() => setMode('new')}
              className="flex items-start gap-4 p-4 rounded-xl border-2 border-border hover:border-primary hover:bg-primary/5 transition-all text-left"
            >
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 mt-0.5">
                <FilePlus className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-sm">Create a New Lead & Quote</p>
                <p className="text-xs text-muted-foreground mt-0.5">Enter customer details and site visit date to create a new lead and quote together.</p>
              </div>
            </button>
          </div>
        )}

        {/* Step 2a: From existing lead */}
        {!createdQuoteId && mode === 'existing' && (
          <div className="space-y-4">
            <div>
              <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">Search Leads</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Name, phone, email or address..."
                  value={leadSearch}
                  onChange={e => { setLeadSearch(e.target.value); setSelectedLead(null); }}
                  className="pl-9"
                  autoFocus
                />
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto border rounded-lg divide-y">
              {leadsLoading ? (
                <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
              ) : filteredLeads.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">No leads found</p>
              ) : filteredLeads.slice(0, 20).map(lead => (
                <button
                  key={lead.id}
                  onClick={() => { setSelectedLead(lead); setSiteVisitDate(lead.site_visit_date || ''); setExistingLocation({ city: '', postal_code: '' }); }}
                  className={`w-full text-left px-4 py-3 hover:bg-muted/50 transition-colors ${selectedLead?.id === lead.id ? 'bg-primary/5 border-l-2 border-primary' : ''}`}
                >
                  <p className="font-medium text-sm">{lead.customer_name}</p>
                  <p className="text-xs text-muted-foreground">{[lead.renovation_type, lead.region, lead.phone].filter(Boolean).join(' · ')}</p>
                </button>
              ))}
            </div>

            {selectedLead && (
              <div>
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" /> Site Visit Date
                </Label>
                <Input
                  type="date"
                  value={siteVisitDate}
                  onChange={e => setSiteVisitDate(e.target.value)}
                />
              </div>
            )}

            {selectedLead && (!selectedLead.city || !selectedLead.postal_code) && (
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="col-span-2 text-xs text-amber-700">This lead is missing location details. Please add them to continue.</p>
                {!selectedLead.city && (
                  <div>
                    <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">City *</Label>
                    <Input placeholder="City" value={existingLocation.city} onChange={e => setExistingLocation(p => ({ ...p, city: e.target.value }))} />
                  </div>
                )}
                {!selectedLead.postal_code && (
                  <div>
                    <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Postal Code *</Label>
                    <Input placeholder="A1A 1A1" value={existingLocation.postal_code} onChange={e => setExistingLocation(p => ({ ...p, postal_code: e.target.value.toUpperCase() }))} />
                  </div>
                )}
              </div>
            )}

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex gap-2 pt-1">
              <Button variant="outline" className="flex-1" onClick={() => handleClose(false)}>Cancel</Button>
              <Button
                className="flex-1 gap-2"
                onClick={handleFromExistingLead}
                disabled={!selectedLead || !siteVisitDate || submitting || (!(selectedLead.city || existingLocation.city.trim()) || !(selectedLead.postal_code || existingLocation.postal_code.trim()))}
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Create Quote
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Quote created — choose next action */}
        {createdQuoteId && (
          <div className="flex flex-col gap-3 py-2">
            <p className="text-sm text-muted-foreground">Quote created! What would you like to do next?</p>
            <Link to={`/quote/${createdQuoteId}`} onClick={() => handleClose(false)}>
              <button className="flex items-start gap-4 p-4 rounded-xl border-2 border-border hover:border-primary hover:bg-primary/5 transition-all text-left w-full">
                <div className="p-2 rounded-lg bg-orange-50 text-orange-600 mt-0.5">
                  <Hammer className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-semibold text-sm">Build Quote</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Go to the quote builder and start adding line items.</p>
                </div>
              </button>
            </Link>
            <Link to={`/quote/${createdQuoteId}?loadTemplate=true`} onClick={() => handleClose(false)}>
              <button className="flex items-start gap-4 p-4 rounded-xl border-2 border-border hover:border-primary hover:bg-primary/5 transition-all text-left w-full">
                <div className="p-2 rounded-lg bg-purple-50 text-purple-600 mt-0.5">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-semibold text-sm">Load from Template</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Pre-fill the quote from a saved template.</p>
                </div>
              </button>
            </Link>
            <Button variant="ghost" className="w-full" onClick={() => handleClose(false)}>Maybe Later</Button>
          </div>
        )}

        {/* Step 2b: New lead + quote */}
        {!createdQuoteId && mode === 'new' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Customer Name *</Label>
                <Input placeholder="Full name" value={newLead.customer_name} onChange={e => setNewLead(p => ({ ...p, customer_name: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Lead ID # (Booking ID) *</Label>
                {isPrivateLead ? (
                  <div className="flex items-center gap-2">
                    <Input
                      placeholder="Auto-generated"
                      value={generatePrivateLeadNumber()}
                      disabled
                      className="bg-muted/50 font-mono"
                    />
                  </div>
                ) : (
                  <Input placeholder="e.g. 701697076" value={newLead.booking_id} onChange={e => setNewLead(p => ({ ...p, booking_id: e.target.value }))} />
                )}
              </div>
              <div>
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Phone</Label>
                <Input placeholder="Phone number" value={newLead.phone} onChange={e => setNewLead(p => ({ ...p, phone: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Email *</Label>
                <Input type="email" placeholder="Email" value={newLead.email} onChange={e => setNewLead(p => ({ ...p, email: e.target.value }))} />
              </div>
              <div className="col-span-2">
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Address *</Label>
                <Input placeholder="Property address" value={newLead.address} onChange={e => setNewLead(p => ({ ...p, address: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">City *</Label>
                <Input placeholder="City" value={newLead.city} onChange={e => setNewLead(p => ({ ...p, city: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Postal Code *</Label>
                <Input placeholder="A1A 1A1" value={newLead.postal_code} onChange={e => setNewLead(p => ({ ...p, postal_code: e.target.value.toUpperCase() }))} />
              </div>
              <div>
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Region</Label>
                <Select value={newLead.region} onValueChange={v => setNewLead(p => ({ ...p, region: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select region" /></SelectTrigger>
                  <SelectContent>
                    {REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Store</Label>
                <Select
                  value={newLead.store_number}
                  onValueChange={v => {
                    const store = stores.find(s => s.store_number === v);
                    setNewLead(p => ({ ...p, store_number: v, store_name: store?.store_name || store?.name || '' }));
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Select store" /></SelectTrigger>
                  <SelectContent>
                    {stores.sort((a, b) => String(a.store_number).localeCompare(String(b.store_number))).map(s => (
                      <SelectItem key={s.store_number} value={s.store_number}>
                        {s.store_number}{s.store_name || s.name ? ` – ${s.store_name || s.name}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block">Renovation Type *</Label>
                <Select value={newLead.renovation_type} onValueChange={v => setNewLead(p => ({ ...p, renovation_type: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                  <SelectContent>
                    {RENOVATION_TYPES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2">
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1 block flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" /> Site Visit Date *
                </Label>
                <Input type="date" value={newLead.site_visit_date} onChange={e => setNewLead(p => ({ ...p, site_visit_date: e.target.value }))} />
              </div>
              <div className="col-span-2 flex items-center gap-2 pt-2">
                <Switch
                  checked={isPrivateLead}
                  onCheckedChange={setIsPrivateLead}
                  id="private-lead-toggle"
                />
                <label htmlFor="private-lead-toggle" className="text-sm font-medium cursor-pointer">
                  Private Lead (auto-generate Lead ID#)
                </label>
              </div>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex gap-2 pt-1">
              <Button variant="outline" className="flex-1" onClick={() => handleClose(false)}>Cancel</Button>
              <Button
                className="flex-1 gap-2"
                onClick={handleFromNewLead}
                disabled={!newLead.customer_name || !newLead.site_visit_date || !newLead.address.trim() || !newLead.city.trim() || !newLead.postal_code.trim() || submitting}
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Create Lead & Quote
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}