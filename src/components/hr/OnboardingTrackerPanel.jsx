import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import {
  UserCheck, FileSignature, CreditCard, Receipt, ShieldCheck,
  BookOpen, Monitor, GraduationCap, CheckCircle2, Circle, Save
} from 'lucide-react';

export const ONBOARDING_STEPS = [
  { key: 'system_account',    label: 'System Account Created',   icon: Monitor,       description: 'App login credentials issued and confirmed.' },
  { key: 'offer_letter',      label: 'Offer Letter Signed',      icon: FileSignature, description: 'Signed offer letter received and filed.' },
  { key: 'id_verified',       label: 'ID Verified',              icon: CreditCard,    description: 'Government-issued ID reviewed and recorded.' },
  { key: 'tax_forms',         label: 'Tax Forms Submitted',      icon: Receipt,       description: 'TD1 and relevant tax documents completed.' },
  { key: 'background_check',  label: 'Background Check Done',    icon: ShieldCheck,   description: 'Background check request submitted and cleared.' },
  { key: 'orientation',       label: 'Orientation Completed',    icon: BookOpen,      description: 'Company orientation session attended.' },
  { key: 'equipment_issued',  label: 'Equipment Issued',         icon: Monitor,       description: 'Laptop, phone, or tools provided and signed off.' },
  { key: 'training',          label: 'Training Completed',       icon: GraduationCap, description: 'Role-specific training or shadowing done.' },
  { key: 'manager_intro',     label: 'Manager Introduction',     icon: UserCheck,     description: 'Formal introduction to team and direct manager.' },
];

function getProgress(checklist) {
  const done = ONBOARDING_STEPS.filter(s => checklist?.[s.key]).length;
  return { done, total: ONBOARDING_STEPS.length, pct: Math.round((done / ONBOARDING_STEPS.length) * 100) };
}

export function OnboardingProgressMini({ checklist }) {
  const { done, total, pct } = getProgress(checklist);
  if (done === 0 && total === 0) return null;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Onboarding</span>
        <span className={`font-semibold ${pct === 100 ? 'text-emerald-600' : 'text-amber-600'}`}>{done}/{total}</span>
      </div>
      <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${pct === 100 ? 'bg-emerald-500' : 'bg-amber-400'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function OnboardingTrackerPanel({ employee, onUpdated }) {
  const [checklist, setChecklist] = useState(employee?.onboarding_checklist || {});
  const [notes, setNotes] = useState(employee?.onboarding_notes || '');
  const [saving, setSaving] = useState(false);

  const { done, total, pct } = getProgress(checklist);
  const allDone = done === total;

  const toggle = (key) => setChecklist(prev => ({ ...prev, [key]: !prev[key] }));

  const handleSave = async () => {
    setSaving(true);
    await base44.entities.Employee.update(employee.id, {
      onboarding_checklist: checklist,
      onboarding_notes: notes,
      // Auto-promote to Active if all steps done and currently Pending Onboarding
      ...(allDone && employee.status === 'Pending Onboarding' ? { status: 'Active' } : {}),
    });
    toast.success(allDone && employee.status === 'Pending Onboarding'
      ? 'Onboarding complete! Employee marked as Active.'
      : 'Onboarding progress saved.');
    setSaving(false);
    onUpdated?.();
  };

  return (
    <div className="space-y-5">
      {/* Progress Header */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-semibold text-sm">{employee.full_name}</p>
            <p className="text-xs text-muted-foreground">{employee.job_title || 'Employee'} · {employee.department || '—'}</p>
          </div>
          <span className={`text-sm font-bold px-3 py-1 rounded-full ${
            allDone ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
          }`}>
            {pct}%
          </span>
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{done} of {total} steps completed</span>
            {allDone && <span className="text-emerald-600 font-medium flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> All Done</span>}
          </div>
          <div className="h-2.5 w-full bg-muted rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${allDone ? 'bg-emerald-500' : 'bg-amber-400'}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Checklist */}
      <div className="space-y-2">
        {ONBOARDING_STEPS.map(step => {
          const Icon = step.icon;
          const checked = !!checklist[step.key];
          return (
            <button
              key={step.key}
              onClick={() => toggle(step.key)}
              className={`w-full flex items-start gap-3 rounded-xl border p-3 text-left transition-all hover:shadow-sm ${
                checked
                  ? 'border-emerald-200 bg-emerald-50/60'
                  : 'border-border bg-card hover:bg-muted/40'
              }`}
            >
              <div className={`mt-0.5 shrink-0 ${checked ? 'text-emerald-600' : 'text-muted-foreground'}`}>
                {checked ? <CheckCircle2 className="w-5 h-5" /> : <Circle className="w-5 h-5" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium ${checked ? 'text-emerald-800 line-through decoration-emerald-400' : 'text-foreground'}`}>
                  {step.label}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">{step.description}</p>
              </div>
              <div className={`shrink-0 mt-1 ${checked ? 'text-emerald-500' : 'text-muted/50'}`}>
                <Icon className="w-4 h-4" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Notes */}
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Onboarding Notes</p>
        <textarea
          className="w-full min-h-[80px] px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring resize-y"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="Add any notes about this employee's onboarding process..."
        />
      </div>

      <Button className="w-full gap-2" onClick={handleSave} disabled={saving}>
        <Save className="w-4 h-4" />
        {saving ? 'Saving...' : 'Save Progress'}
      </Button>
    </div>
  );
}