import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { UserCheck, FilePlus, Search, Loader2, ArrowLeft, Calendar, Hammer, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import LeadFormFields from '@/components/leads/LeadFormFields';
import { EMPTY_FORM } from '@/lib/leadFormConfig';
import { customerMatchEmail } from '@/lib/genericEmail';
import { canWriteLeadAssignment, isSalesConsultant, withoutLeadAssignment, claimLeadForSelf } from '@/lib/leadAssignment';
import { requiresClosingReason, needsCheckBack, checkBackAnswered } from '@/lib/closingReasons';

// Any message that means "the app could not get its data right now" is shown as
// the friendly busy notice instead of the technical wording behind it — a rate
// limit, or the read guard giving up after it waited out that limit.
const BUSY_ERROR_PATTERN = /rate limit|limit exceeded|traffic volume|recovery window|429/i;

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const emptyNewLeadForm = (user) => ({
  ...EMPTY_FORM,
  region: user?.region || '',
  // A lead created here always comes with a quote, so it starts as work in
  // progress rather than an untouched New lead (which the AI caller may pick up).
  status: 'In Progress',
  assigned_to_email: user?.email || '',
  assigned_to_name: user?.full_name || '',
});

export default function NewQuoteDialog({ open, onOpenChange }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState(null); // 'existing' | 'new'
  const [leadSearch, setLeadSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLead, setSelectedLead] = useState(null);
  const [siteVisitDate, setSiteVisitDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdQuoteId, setCreatedQuoteId] = useState(null);
  const [isPrivateLead, setIsPrivateLead] = useState(false);
  // City / postal code collected for an existing lead that is missing them
  const [existingLocation, setExistingLocation] = useState({ city: '', postal_code: '' });

  // New lead form — the same field set as the Add Lead form
  const [form, setForm] = useState(() => emptyNewLeadForm(user));

  const generatePrivateLeadNumber = () => {
    const num = Math.floor(100000 + Math.random() * 900000);
    return `PL-${num}`;
  };

  // Debounce the search box so a typed name becomes one server-side search.
  useEffect(() => {
    const t = setTimeout(() => setSearchTerm(leadSearch.trim()), 250);
    return () => clearTimeout(t);
  }, [leadSearch]);

  // Recent leads, used only by the new-lead flow's duplicate / parent lookup.
  const { data: leads = [] } = useQuery({
    queryKey: ['leads-for-quote-dialog', user?.email, user?.role],
    queryFn: () => base44.entities.Lead.filter({}, '-created_date', 200),
    enabled: open && mode === 'new',
  });

  // Existing-lead search: filtered server-side across every lead the signed-in
  // user is allowed to see, so a lead shown on the Leads page is always findable
  // here — not only the newest 200 records.
  const { data: leadResults = [], isLoading: leadsLoading } = useQuery({
    queryKey: ['leads-for-quote-search', user?.email, searchTerm],
    queryFn: () => {
      const query = {};
      if (searchTerm) {
        const rx = { $regex: escapeRegex(searchTerm), $options: 'i' };
        query.$or = [
          { customer_name: rx },
          { email: rx },
          { address: rx },
          { booking_id: rx },
          { lead_number: rx },
          { phone: { $regex: escapeRegex(searchTerm) } },
        ];
      }
      return base44.entities.Lead.filter(query, '-created_date', 50);
    },
    enabled: open && mode === 'existing',
  });

  const reset = () => {
    setMode(null);
    setLeadSearch('');
    setSearchTerm('');
    setSelectedLead(null);
    setSiteVisitDate('');
    setError('');
    setSubmitting(false);
    setCreatedQuoteId(null);
    setIsPrivateLead(false);
    setForm(emptyNewLeadForm(user));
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
      // Fill in any missing city / postal code. The site visit date is written by
      // createQuoteFromLead together with the quote, so the site-visit automation
      // can't create a second quote alongside this one.
      const leadUpdate = {};
      if (!selectedLead.city) leadUpdate.city = city;
      if (!selectedLead.postal_code) leadUpdate.postal_code = postal;
      if (Object.keys(leadUpdate).length > 0) await base44.entities.Lead.update(selectedLead.id, leadUpdate);
      // Each action creates its own quote for the lead — never an existing one
      const res = await base44.functions.invoke('createQuoteFromLead', {
        lead_id: selectedLead.id,
        site_visit_date: siteVisitDate,
        force: true,
      });
      const quoteId = res?.data?.quote_id;
      if (!quoteId) throw new Error(res?.data?.message || 'Could not create quote');
      setCreatedQuoteId(quoteId);
    } catch (e) {
      const backendErr = e?.response?.data?.error || e?.data?.error || e?.message || 'Failed to create quote';
      const isRateLimit = BUSY_ERROR_PATTERN.test(String(backendErr));
      setError(isRateLimit
        ? 'The system is busy right now — please wait a few seconds and try again.'
        : backendErr);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFromNewLead = async () => {
    const bookingIdValue = isPrivateLead && !form.booking_id ? generatePrivateLeadNumber() : form.booking_id;
    if (!form.customer_name.trim() || !bookingIdValue || !form.email.trim() || !form.address.trim() || !form.city.trim() || !form.postal_code.trim() || !form.lead_type || (!isPrivateLead && !form.store_number) || !form.renovation_type || !form.site_visit_date) {
      setError('Customer name, Lead ID #, email, address, city, postal code, lead type, store, renovation type, and site visit date are required.');
      return;
    }

    // Duplicate check: same booking_id or same name+email
    const nameLower = form.customer_name.toLowerCase().trim();
    // Generic inboxes (info@homedepot.com, na@noname.com, 123@email.com) are
    // never used to detect a duplicate — they identify no one.
    const emailLower = customerMatchEmail(form.email);
    const dupe = leads.find(l => {
      if (bookingIdValue && l.booking_id === bookingIdValue) return true;
      if (emailLower && customerMatchEmail(l.email) === emailLower && l.customer_name?.toLowerCase().trim() === nameLower) return true;
      return false;
    });
    if (dupe) {
      setError(`A lead for ${dupe.customer_name} already exists (Lead ID: ${dupe.booking_id}). Please use "From an Existing Lead" to create a quote under it.`);
      return;
    }


    // Lost and No Opportunity may never be saved without a reason code.
    if (needsCheckBack(form.status) && !checkBackAnswered(form)) {
      setError(`A check-back date (or "Not sure") is required when the lead status is ${form.status}.`);
      return;
    }
    if (requiresClosingReason(form.status) && !form.closing_reason_category) {
      setError(`A reason is required when the lead status is ${form.status}.`);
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
          setError(`A lead for ${form.customer_name} already exists (Lead ID: ${bookingIdValue}). Please use "From an Existing Lead" to create a quote under it.`);
          setSubmitting(false);
          return;
        }
      }

      // Find existing parent lead for same customer (same name or email)
      const parentLead = leads.find(l =>
        !l.parent_lead_id && (
          (emailLower && customerMatchEmail(l.email) === emailLower) ||
          l.customer_name?.toLowerCase().trim() === nameLower
        )
      );

      // Create lead (linked as child if customer already exists). Consultants
      // cannot write the assignment fields: the lead is created unassigned and
      // claimed for them server-side before the quote is generated.
      const leadPayload = {
        ...form,
        ...(requiresClosingReason(form.status) && form.closing_reason_category
          ? { closing_reason_updated_at: new Date().toISOString() }
          : {}),
        customer_name: form.customer_name.trim(),
        email: (form.email || '').trim().toLowerCase(),
        phone: (form.phone || '').trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        postal_code: form.postal_code.trim(),
        booking_id: bookingIdValue,
        source: isPrivateLead ? 'Private Lead' : (form.source || undefined),
        is_private: isPrivateLead,
        assigned_to_email: form.assigned_to_email || user?.email,
        assigned_to_name: form.assigned_to_name || user?.full_name,
        date_lead_captured: new Date().toISOString().split('T')[0],
        parent_lead_id: parentLead ? parentLead.id : undefined,
      };
      // Only the roles the Lead entity allows may send the assignment fields;
      // everyone else saves without them (a consultant then claims the lead).
      const canAssign = canWriteLeadAssignment(user);
      const claimSelf = !canAssign && isSalesConsultant(user);
      const lead = await base44.entities.Lead.create(canAssign ? leadPayload : withoutLeadAssignment(leadPayload));
      if (claimSelf) await claimLeadForSelf(lead.id);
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
      const isRateLimit = BUSY_ERROR_PATTERN.test(String(backendErr));
      setError(isRateLimit
        ? 'The system is busy right now — please wait a few seconds and try again.'
        : backendErr);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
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
              ) : leadResults.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">No leads found</p>
              ) : leadResults.map(lead => (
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

        {/* Step 2b: New lead + quote — the same form as the Add Lead dialog */}
        {!createdQuoteId && mode === 'new' && (
          <div className="space-y-4">
            <LeadFormFields
              form={form}
              setForm={setForm}
              isPrivateLead={isPrivateLead}
              onPrivateLeadChange={setIsPrivateLead}
              onClearWarning={() => setError('')}
            />

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className="flex gap-2 pt-1">
              <Button variant="outline" className="flex-1" onClick={() => handleClose(false)}>Cancel</Button>
              <Button
                className="flex-1 gap-2"
                onClick={handleFromNewLead}
                disabled={!form.customer_name.trim() || (!isPrivateLead && !form.booking_id.trim()) || !form.email.trim() || !form.address.trim() || !form.city.trim() || !form.postal_code.trim() || !form.lead_type || (!isPrivateLead && !form.store_number) || !form.renovation_type || !form.site_visit_date || submitting}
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