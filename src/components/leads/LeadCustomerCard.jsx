// New UI: the customer's details at the top of a lead, edited in place.
// Click a value to change it. It saves when you press Enter or click away; Esc cancels.
// There is no separate "Edit Info" screen and no Save button: each field saves by itself,
// and only that field is written.
import React, { useEffect, useRef, useState } from 'react';
import { MapPin, Hammer, Calendar, Lock, Sparkles, Mail, Phone, User, KeyRound, Pencil, Loader2, ChevronDown, UserCheck, Building2, StickyNote, Tag } from 'lucide-react';
import LeadAddressLink from '@/components/leads/LeadAddressLink';
import { formatPersonName } from '@/lib/displayName';
import { SOURCES } from '@/lib/leadFormConfig';

const inputClass = 'mt-1.5 mb-1 block w-full rounded-md border border-primary/60 bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40';

function Shell({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-2 py-1.5">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="mb-0.5 text-[10px] uppercase leading-tight tracking-wide text-muted-foreground">{label}</p>
        {children}
      </div>
    </div>
  );
}

/** One value that turns into an input (or a list) when clicked. */
// linkLabel + a tel / email field: also shows a Call / Email link beside the value (the old lead
// header had tap-to-call and tap-to-email; this keeps them on phones).
function Field({ icon, label, value, display, onSave, type = 'text', options = [], placeholder = 'Add', readOnly = false, readOnlyHint, field, linkLabel }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value || '');
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(null); // what was just saved, until the lead reloads
  const cancelled = useRef(false);

  useEffect(() => { setShown(null); }, [value]);
  const current = shown !== null ? shown : (value || '');

  const start = () => { if (readOnly || busy) return; cancelled.current = false; setDraft(current); setEditing(true); };
  const commit = async (next) => {
    if (cancelled.current) return;
    const v = typeof next === 'string' ? next : draft;
    setEditing(false);
    if (String(v).trim() === String(current).trim()) return;
    setBusy(true);
    const ok = await onSave(type === 'textarea' ? v : String(v).trim());
    setBusy(false);
    if (ok) setShown(String(v).trim());
  };
  const cancel = () => { cancelled.current = true; setEditing(false); };
  const keys = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); cancel(); }
    else if (e.key === 'Enter' && type !== 'textarea') { e.preventDefault(); e.currentTarget.blur(); }
  };

  return (
    <Shell icon={icon} label={label}>
      {editing ? (
        type === 'select' ? (
          <select autoFocus value={draft} onChange={(e) => commit(e.target.value)} onBlur={() => setEditing(false)} onKeyDown={keys} className={inputClass} data-field={field}>
            <option value="">{placeholder === 'Add' ? 'Not set' : placeholder}</option>
            {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
          </select>
        ) : type === 'textarea' ? (
          <textarea autoFocus rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => commit()} onKeyDown={keys} className={inputClass} data-field={field} />
        ) : (
          <input autoFocus type={type} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => commit()} onKeyDown={keys} className={inputClass} data-field={field} />
        )
      ) : (
        <button
          type="button"
          onClick={start}
          disabled={readOnly}
          title={readOnly ? readOnlyHint : 'Click to change'}
          data-field={field}
          className={`group -mx-1 flex max-w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-sm leading-snug ${readOnly ? 'cursor-default' : 'hover:bg-muted'} ${current ? 'text-foreground' : 'text-muted-foreground/70'}`}
        >
          <span className="min-w-0 break-words">{shown === null && display && current ? display : (current || placeholder)}</span>
          {busy ? <Loader2 className="h-3 w-3 shrink-0 animate-spin text-muted-foreground" /> : !readOnly && <Pencil className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />}
        </button>
      )}
      {!editing && linkLabel && current && (type === 'tel' || type === 'email') && (
        <a
          href={type === 'tel' ? `tel:${String(current).replace(/[^\d+]/g, '')}` : `mailto:${current}`}
          className="ml-1 inline-block rounded px-1 py-0.5 text-xs font-medium text-primary hover:underline"
          data-testid={`${field}-link`}
        >
          {linkLabel}
        </a>
      )}
    </Shell>
  );
}

// How the enquiry reached the company. The app's own list, plus the two other values staff
// use on live, plus whatever this lead already holds so an unusual value is never lost.
const SOURCE_LIST = [...SOURCES.filter((x) => x !== 'Other'), 'Private Lead', 'Repeat Customer', 'Other'];
const sourceOptions = (current) => (current && !SOURCE_LIST.includes(current) ? [current, ...SOURCE_LIST] : SOURCE_LIST);

/** The address is four boxes, so it opens as a small group and saves together. */
function AddressField({ lead, onSave }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({});
  const has = lead.address || lead.city || lead.postal_code;
  const start = () => { setDraft({ address: lead.address || '', city: lead.city || '', region: lead.region || '', postal_code: lead.postal_code || '' }); setEditing(true); };
  const save = async () => {
    const patch = {};
    for (const k of Object.keys(draft)) if ((draft[k] || '').trim() !== (lead[k] || '').trim()) patch[k] = draft[k].trim();
    setEditing(false);
    if (!Object.keys(patch).length) return;
    setBusy(true); await onSave(patch); setBusy(false);
  };
  const box = (k, ph, extra = '') => (
    <input value={draft[k] || ''} placeholder={ph} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { e.stopPropagation(); setEditing(false); } }} className={`${inputClass} ${extra}`} data-field={`address-${k}`} />
  );
  return (
    <Shell icon={MapPin} label="Address">
      {editing ? (
        <div className="space-y-0.5">
          {box('address', 'Street address')}
          <div className="flex gap-2">{box('city', 'City')}{box('region', 'Province', 'w-28')}{box('postal_code', 'Postal code', 'w-28')}</div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="text-xs text-muted-foreground hover:text-foreground">Cancel</button>
            <button type="button" onClick={save} className="rounded bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground" data-field="address-done">Done</button>
          </div>
        </div>
      ) : (
        <div className="group flex items-start gap-1.5 py-0.5 text-sm">
          {has ? <LeadAddressLink address={lead.address} city={lead.city} region={lead.region} postalCode={lead.postal_code} /> : <span className="text-muted-foreground/70">Add</span>}
          <button type="button" onClick={start} title="Change the address" data-field="address" className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Pencil className="h-3 w-3" />}
          </button>
        </div>
      )}
    </Shell>
  );
}

export default function LeadCustomerCard({ lead, createdLabel, onSave, leadTypes = [], renovationTypesFor = () => [], reps = [], canAssignRep = false, accessOpen = false, onToggleAccess }) {
  const [more, setMore] = useState(false);
  if (!lead) return null;
  const set = (key) => (v) => onSave({ [key]: v });
  // Buzz code, lockbox, parking and so on: for the crew once a job is sold.
  const accessCount = [lead.buzz_code, lead.lockbox_code, lead.secondary_contact, lead.parking_instructions, lead.concierge_info].filter(Boolean).length + (lead.has_concierge ? 1 : 0);
  const repName = formatPersonName(lead.assigned_to_name) || lead.assigned_to_email || '';

  return (
    <div className="rounded-lg border bg-card p-4" data-testid="lead-customer-card" data-inline-edit>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <User className="h-4 w-4 text-primary" /> Customer
          <span className="text-xs font-normal text-muted-foreground">· click any detail to change it</span>
        </p>
        {onToggleAccess && (
          <button type="button" onClick={onToggleAccess} aria-expanded={accessOpen} data-testid="lead-access-link" title="Buzz code, lockbox, parking and a second contact, for the crew once the job is sold" className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
            <KeyRound className="h-3.5 w-3.5" />
            {accessOpen ? 'Hide access details' : accessCount ? `Access details · ${accessCount} entered` : 'Add access details'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-x-10 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field field="customer_name" icon={User} label="Name" value={lead.customer_name} onSave={set('customer_name')} />
        <Field field="phone" icon={Phone} label="Phone" type="tel" value={lead.phone} onSave={set('phone')} linkLabel="Call" />
        <Field field="email" icon={Mail} label="Email" type="email" value={lead.email} onSave={set('email')} linkLabel="Email" />
        <AddressField lead={lead} onSave={onSave} />
        <Field field="renovation_type" icon={Hammer} label="Asked for" type="select" options={renovationTypesFor(lead.lead_type)} value={lead.renovation_type} onSave={set('renovation_type')} />
        <Field field="source" icon={Sparkles} label="Came from" type="select" options={sourceOptions(lead.source)} value={lead.source} display={[lead.source, [lead.store_number, lead.store_name].filter(Boolean).join(' · ')].filter(Boolean).join(' · ')} onSave={set('source')} />
        <Field icon={Calendar} label="Enquiry received" value={createdLabel} readOnly readOnlyHint="Set when the lead came in" />
        <Field field="booking_id" icon={Lock} label="Booking ID No." value={lead.booking_id} onSave={set('booking_id')} />
      </div>

      <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} data-testid="lead-more-details" className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${more ? 'rotate-180' : ''}`} /> {more ? 'Fewer details' : 'More details: consultant, store, lead type, notes'}
      </button>
      {more && (
        <div className="mt-2 grid grid-cols-1 gap-x-10 gap-y-3 border-t pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            field="assigned_to_email" icon={UserCheck} label="Assigned consultant" type="select" placeholder="Unassigned"
            options={reps.map((u) => ({ value: u.email, label: `${formatPersonName(u.full_name) || u.email}${u.role && u.role !== 'user' ? ` (${u.role})` : ''}` }))}
            value={lead.assigned_to_email} display={repName}
            readOnly={!canAssignRep} readOnlyHint="Only a manager or admin can change the assigned consultant"
            onSave={set('assigned_to_email')}
          />
          <Field field="lead_type" icon={Tag} label="Lead type" type="select" options={leadTypes} value={lead.lead_type} onSave={set('lead_type')} />
          <Field field="project_type" icon={Hammer} label="Service name" value={lead.project_type} placeholder="e.g. Supply & Install" onSave={set('project_type')} />
          <Field field="store_number" icon={Building2} label="Store number" value={lead.store_number} onSave={set('store_number')} />
          <Field field="store_name" icon={Building2} label="Store name" value={lead.store_name} onSave={set('store_name')} />
          <Field field="district" icon={MapPin} label="District" value={lead.district} onSave={set('district')} />
          <div className="sm:col-span-2">
            <Field field="notes" icon={StickyNote} label="Notes" type="textarea" value={lead.notes} onSave={set('notes')} />
          </div>
        </div>
      )}
    </div>
  );
}
