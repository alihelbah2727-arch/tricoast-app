import React, { useState } from 'react';
import {
  User, Mail, Phone, MapPin, Calendar, Wrench, ClipboardList,
  HardHat, Crown, Clock, Package, FileText, KeyRound, Car, ChevronDown
} from 'lucide-react';
import { format } from 'date-fns';

function fmtDate(value) {
  if (!value) return null;
  try {
    return format(new Date(value), 'MMM d, yyyy');
  } catch {
    return value;
  }
}

function Field({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="mt-0.5 shrink-0 text-muted-foreground">
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className="text-sm text-foreground break-words">{children || <span className="text-muted-foreground italic">—</span>}</div>
      </div>
    </div>
  );
}

export default function JobOverviewPanel({ quote, allMaterials = [], hideNotes = false }) {
  const [open, setOpen] = useState(true);
  const deliveryItems = allMaterials
    .filter(m => m.quote_id === quote.id && (m.eta || m.online_order_date))
    .sort((a, b) => {
      const da = a.eta || a.online_order_date || '';
      const db = b.eta || b.online_order_date || '';
      return da.localeCompare(db);
    });

  const notes = quote.after_sold_notes || quote.notes;

  return (
    <div className="border-b bg-muted/30">
      <button
        type="button"
        className="w-full px-5 py-3 flex items-center gap-2 text-left hover:bg-muted/40 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <ClipboardList className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-bold text-foreground">Job Overview</h3>
        <ChevronDown className={`w-4 h-4 text-muted-foreground ml-auto transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
      <div className="px-5 pb-4 space-y-4">

      {/* Project management & timing */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field icon={User} label="Project Manager">
          {quote.project_manager_name || null}
          {quote.project_manager_email && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
              <Mail className="w-3 h-3" />{quote.project_manager_email}
            </div>
          )}
        </Field>
        <Field icon={Crown} label="Senior Project Manager">
          {quote.senior_project_manager_name || null}
          {quote.senior_project_manager_email && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
              <Mail className="w-3 h-3" />{quote.senior_project_manager_email}
            </div>
          )}
        </Field>
        <Field icon={Calendar} label="Job Start Date">
          {fmtDate(quote.job_start_date)}
        </Field>
        <Field icon={Clock} label="Projected Duration">
          {quote.projected_duration || null}
        </Field>
      </div>

      {/* Customer & project info */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t">
        <Field icon={User} label="Customer">
          {quote.customer_name || null}
          {quote.customer_email && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
              <Mail className="w-3 h-3" />{quote.customer_email}
            </div>
          )}
          {quote.customer_phone && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Phone className="w-3 h-3" />{quote.customer_phone}
            </div>
          )}
        </Field>
        <Field icon={MapPin} label="Address">
          {quote.customer_address || null}
        </Field>
        <Field icon={KeyRound} label="Lockbox Code">
          {quote.lockbox_code || null}
        </Field>
        <Field icon={Car} label="Parking Instructions">
          {quote.parking_instructions || null}
        </Field>
        <Field icon={Wrench} label="Renovation Type">
          {quote.renovation_type || null}
        </Field>
        <Field icon={HardHat} label="Consultant">
          {quote.sales_rep_name || null}
          {quote.sales_rep_email && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
              <Mail className="w-3 h-3" />{quote.sales_rep_email}
            </div>
          )}
          {quote.sales_rep_phone && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Phone className="w-3 h-3" />{quote.sales_rep_phone}
            </div>
          )}
        </Field>
      </div>

      {/* Delivery dates from purchasing */}
      <div className="pt-2 border-t">
        <div className="flex items-center gap-2 mb-2">
          <Package className="w-4 h-4 text-muted-foreground" />
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Delivery Dates (Purchasing)</span>
        </div>
        {deliveryItems.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">No scheduled deliveries.</p>
        ) : (
          <div className="space-y-1.5">
            {deliveryItems.map(m => (
              <div key={m.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-foreground truncate">{m.material}</span>
                <span className="text-xs font-medium text-blue-600 shrink-0">
                  {m.eta ? `ETA ${fmtDate(m.eta)}` : `Ordered ${fmtDate(m.online_order_date)}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Notes */}
      {notes && !hideNotes && (
        <div className="pt-2 border-t">
          <Field icon={FileText} label="Notes">
            <span className="whitespace-pre-wrap">{notes}</span>
          </Field>
        </div>
      )}
      </div>
      )}
    </div>
  );
}