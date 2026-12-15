import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Combobox } from '@/components/ui/combobox';
import AddressAutocompleteInput from '@/components/scheduling/AddressAutocompleteInput';
import SiteVisitTimeWindowDialog, { formatSiteVisitWindow } from '@/components/quote/SiteVisitTimeWindowDialog';
import { AlertTriangle, Hammer } from 'lucide-react';
import { LEAD_TYPES, renovationTypesForLeadType } from '@/lib/leadTypeMap';
import { useAllUsers } from '@/lib/useAllUsers';
import { DEFAULT_RENOVATION_TYPES, SOURCES, LEAD_STATUSES, CANADIAN_REGIONS, generatePrivateLeadNumber } from '@/lib/leadFormConfig';
import { canAssignLeads } from '@/lib/leadAssignment';
import { closingReasonsFor, requiresClosingReason, needsCheckBack } from '@/lib/closingReasons';
import CheckBackField from '@/components/leads/CheckBackField';
import { formatPersonName } from '@/lib/displayName';

/**
 * The lead fields shared by every "add a lead" surface — the Leads page's Add Lead
 * dialog and the New Quote dialog's "Create a New Lead & Quote" step. Both render
 * this component so the two forms stay identical: same fields, same inputs
 * (address autocomplete, lead-type-filtered renovation types, searchable store and
 * rep pickers, site visit time window) and the same defaults.
 *
 * `form` / `setForm` are the caller's state; everything else the form needs is
 * fetched here. The optional `autoAssign(region, store, renovationType)` rule lets
 * the Leads page keep rep routing on region / store / renovation-type changes.
 */
// Wide layout (Leads page): each section in its own box, with room between boxes and fields.
const SECTION_BOX = 'rounded-lg border bg-muted/30 p-4';
const SECTION_TITLE = 'mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground';
const SECTION_GRID = 'grid grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4';

export default function LeadFormFields({
  form,
  setForm,
  editingLead = null,
  isPrivateLead = false,
  onPrivateLeadChange,
  duplicateWarning = null,
  onClearWarning,
  autoAssign,
  reasonError = false,
  wide = false, // New UI: the Leads page edits in a wide window, fields grouped in sections
}) {
  const { user: currentUser } = useAuth();
  const [privateLeadNumber, setPrivateLeadNumber] = useState('');
  const [showSiteVisitTimePrompt, setShowSiteVisitTimePrompt] = useState(false);

  const { data: stores = [] } = useQuery({
    queryKey: ['stores'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 2000),
  });

  // Full user directory for the Assign To dropdown. useAllUsers uses the
  // server-side listAllUsers helper (service role), so data_admin and other
  // non-admin roles see every assignable user instead of just their own
  // record (which is all User.list() returns under RLS for non-admins).
  const { data: allUsers = [] } = useAllUsers();

  const { data: renoSettings = [] } = useQuery({
    queryKey: ['appSettings', 'renovation_types'],
    queryFn: () => base44.entities.AppSettings.filter({ key: 'renovation_types' }),
  });

  const RENOVATION_TYPES = renoSettings.length > 0
    ? (() => { try { return JSON.parse(renoSettings[0].value); } catch { return DEFAULT_RENOVATION_TYPES; } })()
    : DEFAULT_RENOVATION_TYPES;

  // Everyone selectable in the "Assign To" dropdown — includes admins, so a lead
  // can be handed to any user regardless of role.
  const assignableUsers = useMemo(() => {
    const list = [...allUsers];
    if (currentUser?.email && !list.some(u => u.email === currentUser.email)) {
      list.push(currentUser);
    }
    return list.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers, currentUser]);

  // Consultants never choose the rep — the field is read-only for them, and the
  // auto-assign rule must not move ownership either.
  const canAssign = canAssignLeads(currentUser);
  const assignedLabel = form.assigned_to_email
    ? (formatPersonName(assignableUsers.find(u => u.email === form.assigned_to_email)?.full_name) || form.assigned_to_email)
    : 'Unassigned';

  // Apply a change and, when the page supplies an auto-assign rule, re-run it so
  // the assigned rep follows the region / store / renovation type.
  const applyChange = (patch) => {
    setForm(prev => {
      const next = { ...prev, ...patch };
      const assigned = autoAssign && canAssign ? autoAssign(next.region, next.store_number, next.renovation_type) : null;
      if (!assigned) return next;
      return { ...next, assigned_to_email: assigned.email, assigned_to_name: assigned.name };
    });
  };

  const handleStoreChange = (storeNum) => {
    const store = stores.find(s => s.store_number === storeNum);
    applyChange({ store_number: storeNum, store_name: store?.store_name || '' });
  };

  const handleRegionChange = (region) => applyChange({ region });

  const handleRenoTypeChange = (renovationType) => applyChange({ renovation_type: renovationType });

  return (
    <>
      <div className="space-y-3">
        {/* In the narrow layout the sections are 'contents', so every field sits in the one two-column grid as before. */}
        <div className={wide ? 'space-y-4' : 'grid grid-cols-2 gap-3'}>
          <section className={wide ? SECTION_BOX : 'contents'}>
          {wide && <h3 className={SECTION_TITLE}>Customer</h3>}
          <div className={wide ? SECTION_GRID : 'contents'}>
          <div className="col-span-2">
            <Label>Customer Name *</Label>
            <Input value={form.customer_name} onChange={e => { onClearWarning?.(); setForm(p => ({ ...p, customer_name: e.target.value })); }} placeholder="Full name" />
          </div>
          <div>
            <Label>Lead ID *</Label>
            {isPrivateLead ? (
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Auto-generated"
                  value={privateLeadNumber || generatePrivateLeadNumber()}
                  disabled
                  className="bg-muted/50 font-mono"
                />
              </div>
            ) : (
              <Input value={form.booking_id} onChange={e => setForm(p => ({ ...p, booking_id: e.target.value }))} placeholder="e.g. 701697076" />
            )}
          </div>
          <div>
            <Label>Phone</Label>
            <Input value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="(555) 555-5555" />
          </div>
          <div className="col-span-2">
            <Label>Email *</Label>
            <Input type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="email@example.com" />
          </div>
          <div className="col-span-2">
            <Label>Address *</Label>
            <AddressAutocompleteInput
              value={form.address}
              onChange={(v) => { onClearWarning?.(); setForm(p => ({ ...p, address: v })); }}
              onSelect={(s) => { onClearWarning?.(); setForm(p => ({ ...p, address: s.label, city: s.city || p.city, postal_code: s.postcode || p.postal_code })); }}
              placeholder="Full address"
              inputClassName="h-9 text-sm pl-8 pr-8 w-full"
            />
          </div>
          <div>
            <Label>City *</Label>
            <Input value={form.city} onChange={e => setForm(p => ({ ...p, city: e.target.value }))} placeholder="City" />
          </div>
          <div>
            <Label>Postal Code *</Label>
            <Input value={form.postal_code} onChange={e => setForm(p => ({ ...p, postal_code: e.target.value.toUpperCase() }))} placeholder="A1A 1A1" />
          </div>
          <div>
            <Label>Region</Label>
            <Select value={form.region} onValueChange={handleRegionChange}>
              <SelectTrigger><SelectValue placeholder="Select region" /></SelectTrigger>
              <SelectContent>
                {CANADIAN_REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Source</Label>
            <Select value={form.source} onValueChange={v => setForm(p => ({ ...p, source: v }))}>
              <SelectTrigger><SelectValue placeholder="Lead source" /></SelectTrigger>
              <SelectContent>
                {SOURCES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          </div>
          </section>
          <section className={wide ? SECTION_BOX : 'contents'}>
          {wide && <h3 className={SECTION_TITLE}>Job</h3>}
          <div className={wide ? SECTION_GRID : 'contents'}>
          <div>
            <Label>Lead Type *</Label>
            <Select
              value={form.lead_type || ''}
              onValueChange={v => {
                const renoOptions = renovationTypesForLeadType(v);
                setForm(p => ({
                  ...p,
                  lead_type: v,
                  renovation_type: renoOptions.includes(p.renovation_type) ? p.renovation_type : '',
                }));
              }}
            >
              <SelectTrigger><SelectValue placeholder="Select lead type" /></SelectTrigger>
              <SelectContent>
                {LEAD_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Renovation Type</Label>
            <Select value={form.renovation_type} onValueChange={handleRenoTypeChange}>
              <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
              <SelectContent>
                {(form.lead_type ? renovationTypesForLeadType(form.lead_type) : RENOVATION_TYPES).map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Label>Store {!isPrivateLead && '*'}</Label>
            <Combobox
              value={form.store_number}
              onValueChange={handleStoreChange}
              options={stores.map(s => ({ value: s.store_number, label: `${s.store_number} – ${s.store_name}` }))}
              placeholder="Select store"
              searchPlaceholder="Search store number or name…"
              emptyText="No store found."
            />
          </div>
          </div>
          </section>
          <section className={wide ? SECTION_BOX : 'contents'}>
          {wide && <h3 className={SECTION_TITLE}>Consultant and status</h3>}
          <div className={wide ? SECTION_GRID : 'contents'}>
          <div>
            <Label>Assign To (auto)</Label>
            {canAssign ? (
              <Combobox
                value={form.assigned_to_email}
                onValueChange={v => {
                  const rep = assignableUsers.find(r => r.email === v);
                  setForm(p => ({ ...p, assigned_to_email: v, assigned_to_name: rep?.full_name || '' }));
                }}
                options={assignableUsers.map(r => ({ value: r.email, label: formatPersonName(r.full_name) || r.email }))}
                placeholder="Sales rep"
                searchPlaceholder="Search rep name or email…"
                emptyText="No rep found."
              />
            ) : (
              <div className="flex items-center h-9 px-3 rounded-md border border-input bg-muted/40 text-sm truncate">
                {assignedLabel}
              </div>
            )}
            {canAssign && form.assigned_to_email && (
              <p className="text-xs text-muted-foreground mt-1">Auto-assigned based on region</p>
            )}
            {!canAssign && (
              <p className="text-xs text-muted-foreground mt-1">Only a manager or admin can change the assigned rep.</p>
            )}
          </div>
          <div>
            <Label>Status</Label>
            <Select value={form.status} onValueChange={v => setForm(p => (
              // a reason belongs to its status: switching status clears one that is not on the new list
              requiresClosingReason(v) && p.closing_reason_category && !closingReasonsFor(v).includes(p.closing_reason_category)
                ? { ...p, status: v, closing_reason_category: '', closing_reason_notes: '' }
                : { ...p, status: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {LEAD_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Site Visit Date</Label>
            <Input
              type="date"
              value={form.site_visit_date}
              onChange={e => {
                const d = e.target.value;
                setForm(p => ({ ...p, site_visit_date: d, ...(d ? {} : { site_visit_time_window: '', site_visit_start_time: '', site_visit_end_time: '' }) }));
                if (d) setShowSiteVisitTimePrompt(true);
              }}
            />
            {form.site_visit_date && (
              <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                <Hammer className="w-3 h-3" /> Create the quote from the lead details when you're ready
              </p>
            )}
            {form.site_visit_time_window && (
              <p className="text-xs text-muted-foreground mt-1">
                Time: {formatSiteVisitWindow(form.site_visit_time_window, form.site_visit_start_time, form.site_visit_end_time)}{' '}
                <button type="button" onClick={() => setShowSiteVisitTimePrompt(true)} className="text-primary hover:underline">edit</button>
              </p>
            )}
          </div>
          {wide && <div className="hidden lg:block" />}
          {requiresClosingReason(form.status) && (
            <div className={wide ? 'col-span-2 lg:col-span-4' : 'col-span-2'}>
              <Label>Reason *</Label>
              <Select
                value={form.closing_reason_category || ''}
                onValueChange={v => setForm(p => ({ ...p, closing_reason_category: v }))}
              >
                <SelectTrigger className={reasonError && !form.closing_reason_category ? 'border-destructive' : ''}>
                  <SelectValue placeholder="Select a reason..." />
                </SelectTrigger>
                <SelectContent>
                  {closingReasonsFor(form.status).map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
              {reasonError && !form.closing_reason_category && (
                <p className="text-xs text-destructive mt-1">A reason is required when the status is {form.status}.</p>
              )}
              <Input
                className="mt-2"
                value={form.closing_reason_notes || ''}
                onChange={e => setForm(p => ({ ...p, closing_reason_notes: e.target.value }))}
                placeholder={form.closing_reason_category === 'Other' ? 'Please specify the reason...' : 'Add notes (optional)...'}
              />
              {needsCheckBack(form.status) && (
                <CheckBackField
                  className="mt-3"
                  value={form}
                  error={reasonError}
                  onChange={(v) => setForm(p => ({ ...p, ...v }))}
                />
              )}
            </div>
          )}
          </div>
          </section>
          <section className={wide ? SECTION_BOX : 'contents'}>
          {wide && <h3 className={SECTION_TITLE}>Notes</h3>}
          <div className={wide ? SECTION_GRID : 'contents'}>
          <div className={wide ? 'col-span-2 lg:col-span-4' : 'col-span-2'}>
            <Label>Notes</Label>
            <textarea
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 min-h-[100px] resize-y"
              value={form.notes}
              onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
              placeholder="Additional notes..."
            />
          </div>
          {!editingLead && (
            <div className={wide ? 'col-span-2 lg:col-span-4 flex items-center gap-2 pt-2' : 'col-span-2 flex items-center gap-2 pt-2'}>
              <Switch
                checked={isPrivateLead}
                onCheckedChange={(val) => {
                  onPrivateLeadChange?.(val);
                  setPrivateLeadNumber(val ? generatePrivateLeadNumber() : '');
                }}
                id="private-lead-toggle"
              />
              <label htmlFor="private-lead-toggle" className="text-sm font-medium cursor-pointer">
                Private Lead (auto-generate Lead ID#)
              </label>
            </div>
          )}
          </div>
          </section>
        </div>
      </div>

      {duplicateWarning && (
        <div className="flex items-start gap-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm">
          <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold text-red-700">Duplicate lead detected</p>
            <p className="text-red-600 text-xs mt-0.5">
              A lead for <strong>{duplicateWarning.customer_name}</strong> already exists (Lead ID: {duplicateWarning.booking_id}, Status: {duplicateWarning.status}). Please create a new quote under the existing lead instead.
            </p>
          </div>
        </div>
      )}

      <SiteVisitTimeWindowDialog
        open={showSiteVisitTimePrompt}
        date={form.site_visit_date}
        initialWindow={form.site_visit_time_window}
        initialStart={form.site_visit_start_time}
        initialEnd={form.site_visit_end_time}
        onClose={() => setShowSiteVisitTimePrompt(false)}
        onConfirm={({ site_visit_time_window, site_visit_start_time, site_visit_end_time }) => {
          setForm(p => ({ ...p, site_visit_time_window, site_visit_start_time, site_visit_end_time }));
          setShowSiteVisitTimePrompt(false);
        }}
      />
    </>
  );
}