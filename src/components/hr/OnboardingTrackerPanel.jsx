import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import OnboardingStepActionDialog from './OnboardingStepActionDialog';
import {
  UserCheck, FileSignature, CreditCard, Receipt, ShieldCheck,
  BookOpen, Monitor, GraduationCap, CheckCircle2, Circle, Save,
  Smartphone, Laptop, BadgeCheck, Camera, Mail, HardDrive, Network,
  BriefcaseBusiness, Shirt, DollarSign, Settings, Users, FileText
} from 'lucide-react';

// ── Sales Consultant Checklist (from SalesConsultantOnboardingChecklist.docx) ──
export const SALES_ONBOARDING_STEPS = [
  // Pre-Start
  { key: 'sc_contract_received',       label: 'Signed Employment Contract Received',        icon: FileSignature,    section: 'Pre-Start',              description: 'Signed employment contract received (Tamara)' },
  { key: 'sc_backcheck_requested',     label: 'BackCheck Requested',                        icon: ShieldCheck,      section: 'Pre-Start',              description: 'BackCheck requested (Tamara)' },
  { key: 'sc_contact_details',         label: 'Candidate Contact Details Confirmed',         icon: UserCheck,        section: 'Pre-Start',              description: 'Mailing address, phone, email collected (Aaishah)' },
  { key: 'sc_backcheck_completed',     label: 'BackCheck Completed & Confirmed',             icon: ShieldCheck,      section: 'Pre-Start',              description: 'Result confirmed to Tamara (Aaishah)' },
  { key: 'sc_headshot_obtained',       label: 'Headshot Obtained',                          icon: Camera,           section: 'Pre-Start',              description: 'Headshot obtained (Aaishah)' },
  { key: 'sc_badge_sent_marketing',    label: 'Photo & Details Sent to Marketing',          icon: BadgeCheck,       section: 'Pre-Start',              description: 'Photo + details sent for badge creation (Aaishah)' },
  // Systems & Access
  { key: 'sc_email_account',           label: 'Email Account Created',                      icon: Mail,             section: 'Systems & Access',       description: 'Help Desk ticket submitted for email account (Tamara)' },
  { key: 'sc_onedrive_access',         label: 'OneDrive Access Granted',                    icon: HardDrive,        section: 'Systems & Access',       description: 'Help Desk ticket submitted for OneDrive (Tamara)' },
  { key: 'sc_network_access',          label: 'Network Access Granted',                     icon: Network,          section: 'Systems & Access',       description: 'Help Desk ticket submitted for network access (Tamara)' },
  // Equipment
  { key: 'sc_equipment_confirmed',     label: 'Required Equipment Confirmed',               icon: Laptop,           section: 'Equipment / Assets',     description: 'Confirmed required items with National Operations Manager (Tamara)' },
  { key: 'sc_finance_request_sent',    label: 'Purchase Requests Sent to Finance',          icon: DollarSign,       section: 'Equipment / Assets',     description: 'Fulfillment requests sent to Finance (Tamara → Manager of Finance)' },
  { key: 'sc_laptop_to_it',           label: 'Laptop Delivered to IT',                     icon: Settings,         section: 'Equipment / Assets',     description: 'Laptop delivered to IT for setup/configuration' },
  // Training
  { key: 'sc_training_plan_created',   label: 'Onboarding/Training Plan Created',           icon: BookOpen,         section: 'Training',               description: 'Plan created (RSM / Training Host) including BuilderTrend & Pricing Program' },
  { key: 'sc_store_visits',           label: 'Store Visits Completed',                     icon: BriefcaseBusiness, section: 'Training',              description: 'Store visits with RSM' },
  { key: 'sc_buddy_assigned',         label: 'Buddy/Shadow Assigned',                      icon: Users,            section: 'Training',               description: 'Buddy or shadowing program assigned' },
  { key: 'sc_product_training',       label: 'Product & Pricing Training Completed',        icon: GraduationCap,    section: 'Training',               description: 'Product knowledge and pricing program training done' },
  // Admin & Compliance
  { key: 'sc_tax_forms',              label: 'Tax Forms Submitted',                        icon: Receipt,          section: 'Admin & Compliance',     description: 'TD1 and relevant tax documents completed' },
  { key: 'sc_id_verified',            label: 'ID Verified',                               icon: CreditCard,       section: 'Admin & Compliance',     description: 'Government-issued ID reviewed and recorded' },
  { key: 'sc_branded_apparel',        label: 'Branded Apparel Ordered',                    icon: Shirt,            section: 'Admin & Compliance',     description: 'Branded apparel ordered or issued' },
  { key: 'sc_business_cards',         label: 'Business Cards Ordered',                     icon: FileText,         section: 'Admin & Compliance',     description: 'Business cards ordered' },
];

// ── Office Staff & Management Checklist (from OfficeStaffManagementOnboardingChecklist.docx) ──
export const OFFICE_ONBOARDING_STEPS = [
  // Pre-Start
  { key: 'os_contract_received',       label: 'Signed Employment Contract Received',        icon: FileSignature,    section: 'Pre-Start',              description: 'Signed employment contract received (Tamara)' },
  { key: 'os_backcheck_requested',     label: 'BackCheck Requested',                        icon: ShieldCheck,      section: 'Pre-Start',              description: 'BackCheck requested (Tamara)' },
  { key: 'os_contact_details',         label: 'Candidate Contact Details Confirmed',         icon: UserCheck,        section: 'Pre-Start',              description: 'Mailing address, phone, email collected (Aaishah)' },
  { key: 'os_backcheck_completed',     label: 'BackCheck Completed & Confirmed',             icon: ShieldCheck,      section: 'Pre-Start',              description: 'Result confirmed to Tamara (Aaishah)' },
  { key: 'os_headshot_obtained',       label: 'Headshot Obtained',                          icon: Camera,           section: 'Pre-Start',              description: 'Headshot obtained (Aaishah)' },
  { key: 'os_badge_sent_marketing',    label: 'Photo & Details Sent to Marketing',          icon: BadgeCheck,       section: 'Pre-Start',              description: 'Photo + details sent for badge creation (Aaishah)' },
  // Systems & Access
  { key: 'os_email_account',           label: 'Email Account Created',                      icon: Mail,             section: 'Systems & Access',       description: 'Help Desk ticket submitted for email account (Tamara)' },
  { key: 'os_onedrive_access',         label: 'OneDrive Access Granted',                    icon: HardDrive,        section: 'Systems & Access',       description: 'Help Desk ticket submitted for OneDrive (Tamara)' },
  { key: 'os_network_access',          label: 'Network Access Granted',                     icon: Network,          section: 'Systems & Access',       description: 'Help Desk ticket submitted for network access (Tamara)' },
  // Equipment
  { key: 'os_equipment_confirmed',     label: 'Required Equipment Confirmed',               icon: Laptop,           section: 'Equipment / Assets',     description: 'Confirmed required items with National Operations Manager (Tamara)' },
  { key: 'os_finance_request_sent',    label: 'Purchase Requests Sent to Finance',          icon: DollarSign,       section: 'Equipment / Assets',     description: 'Fulfillment requests sent to Finance (Tamara → Manager of Finance)' },
  { key: 'os_laptop_to_it',           label: 'Laptop Delivered to IT',                     icon: Settings,         section: 'Equipment / Assets',     description: 'Laptop delivered to IT for setup/configuration' },
  // Training
  { key: 'os_training_plan_created',   label: 'Onboarding/Training Plan Created',           icon: BookOpen,         section: 'Training',               description: 'Plan created by Training Host / National Operations Manager' },
  { key: 'os_training_sessions',      label: 'Training Sessions Completed',                icon: GraduationCap,    section: 'Training',               description: 'All role-specific training sessions attended' },
  { key: 'os_systems_training',       label: 'Systems & Software Training Done',           icon: Monitor,          section: 'Training',               description: 'Training on internal tools and software completed' },
  { key: 'os_team_intro',             label: 'Team Introduction Completed',                icon: Users,            section: 'Training',               description: 'Formal introduction to team and manager done' },
  // Admin & Compliance
  { key: 'os_tax_forms',              label: 'Tax Forms Submitted',                        icon: Receipt,          section: 'Admin & Compliance',     description: 'TD1 and relevant tax documents completed' },
  { key: 'os_id_verified',            label: 'ID Verified',                               icon: CreditCard,       section: 'Admin & Compliance',     description: 'Government-issued ID reviewed and recorded' },
  { key: 'os_policies_acknowledged',  label: 'Company Policies Acknowledged',              icon: FileText,         section: 'Admin & Compliance',     description: 'Employee has read and signed off on company policies' },
  { key: 'os_branded_apparel',        label: 'Branded Apparel Ordered',                    icon: Shirt,            section: 'Admin & Compliance',     description: 'Branded apparel ordered or issued (if applicable)' },
];

// Legacy fallback (used by OnboardingProgressMini when no type is set)
export const ONBOARDING_STEPS = OFFICE_ONBOARDING_STEPS;

function getStepsForEmployee(employee) {
  if (employee?.department === 'Sales') return SALES_ONBOARDING_STEPS;
  return OFFICE_ONBOARDING_STEPS;
}

function getProgress(checklist, steps) {
  const done = steps.filter(s => checklist?.[s.key]).length;
  return { done, total: steps.length, pct: Math.round((done / steps.length) * 100) };
}

export function OnboardingProgressMini({ employee, checklist }) {
  const steps = getStepsForEmployee(employee);
  const { done, total, pct } = getProgress(checklist, steps);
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
  const [actionStep, setActionStep] = useState(null);

  const steps = getStepsForEmployee(employee);
  const { done, total, pct } = getProgress(checklist, steps);
  const allDone = done === total;

  // Group steps by section
  const sections = steps.reduce((acc, step) => {
    if (!acc[step.section]) acc[step.section] = [];
    acc[step.section].push(step);
    return acc;
  }, {});

  const toggle = (key) => setChecklist(prev => ({ ...prev, [key]: !prev[key] }));

  const handleSave = async () => {
    setSaving(true);
    await base44.entities.Employee.update(employee.id, {
      onboarding_checklist: checklist,
      onboarding_notes: notes,
      ...(allDone && employee.status === 'Pending Onboarding' ? { status: 'Active' } : {}),
    });
    toast.success(allDone && employee.status === 'Pending Onboarding'
      ? 'Onboarding complete! Employee marked as Active.'
      : 'Onboarding progress saved.');
    setSaving(false);
    onUpdated?.();
  };

  const checklistType = employee?.department === 'Sales' ? 'Sales Consultant' : 'Office Staff & Management';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-semibold text-sm">{employee.full_name}</p>
            <p className="text-xs text-muted-foreground">{employee.job_title || 'Employee'} · {employee.department || '—'}</p>
            <span className="inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-secondary/10 text-secondary border border-secondary/20">
              {checklistType} Checklist
            </span>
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

      {/* Checklist grouped by section */}
      {Object.entries(sections).map(([sectionName, sectionSteps]) => {
        const sectionDone = sectionSteps.filter(s => checklist[s.key]).length;
        return (
          <div key={sectionName} className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wide">{sectionName}</p>
              <span className="text-xs text-muted-foreground">{sectionDone}/{sectionSteps.length}</span>
            </div>
            {sectionSteps.map(step => {
              const Icon = step.icon;
              const checked = !!checklist[step.key];
              return (
                <div
                  key={step.key}
                  className={`flex items-start gap-3 rounded-xl border p-3 transition-all hover:shadow-sm ${
                    checked
                      ? 'border-emerald-200 bg-emerald-50/60'
                      : 'border-border bg-card hover:bg-muted/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggle(step.key)}
                    className={`mt-0.5 shrink-0 ${checked ? 'text-emerald-600' : 'text-muted-foreground'}`}
                    title={checked ? 'Mark as not done' : 'Mark as done'}
                  >
                    {checked ? <CheckCircle2 className="w-5 h-5" /> : <Circle className="w-5 h-5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggle(step.key)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className={`text-sm font-medium ${checked ? 'text-emerald-800 line-through decoration-emerald-400' : 'text-foreground'}`}>
                      {step.label}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">{step.description}</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionStep(step)}
                    title="Send onboarding email for this step"
                    className={`shrink-0 mt-0.5 inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-md border transition-colors ${
                      checked ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-100' : 'border-border text-primary hover:bg-primary/10'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" /> Action
                  </button>
                  <div className={`shrink-0 mt-1 ${checked ? 'text-emerald-500' : 'text-muted/50'}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}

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

      <OnboardingStepActionDialog
        open={!!actionStep}
        step={actionStep}
        employee={employee}
        onOpenChange={(o) => !o && setActionStep(null)}
        onSent={() => {
          if (actionStep) setChecklist(prev => ({ ...prev, [actionStep.key]: true }));
        }}
      />
    </div>
  );
}