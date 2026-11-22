import React, { useState, useEffect, useMemo, memo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { useAllUsers } from '@/lib/useAllUsers';
import { Combobox } from '@/components/ui/combobox';
import { toast } from 'sonner';

const EMPTY = {
  full_name: '', email: '', phone: '', job_title: '', department: '',
  employment_type: 'Full-Time', status: 'Active', start_date: '', end_date: '',
  region: '', store_number: '', manager_name: '', manager_email: '',
  emergency_contact_name: '', emergency_contact_phone: '', address: '', notes: '', user_id: '',
};

const Field = ({ label, children }) => (
  <div className="space-y-1">
    <Label className="text-xs">{label}</Label>
    {children}
  </div>
);

const Sel = ({ field, value, onChange, options, placeholder }) => (
  <select
    className="w-full h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none"
    value={value || ''}
    onChange={e => onChange(field, e.target.value)}
  >
    <option value="">{placeholder || '— Select —'}</option>
    {options.map(o => <option key={o} value={o}>{o}</option>)}
  </select>
);

function EmployeeFormDialog({ open, onOpenChange, employee, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const set = (field, val) => setForm(prev => ({ ...prev, [field]: val }));

  // Full workspace directory regardless of the caller's role — admins get it
  // directly from User.list(); non-admin roles (e.g. data_admin) fall back to
  // the listAllUsers backend function so the dropdown isn't limited to their
  // own record. See src/lib/useAllUsers.js.
  const { data: users = [] } = useAllUsers(undefined, { enabled: open });
  const sortedUsers = useMemo(
    () => [...users].sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')),
    [users]
  );
  const userOptions = useMemo(
    () => sortedUsers.map(u => ({ value: u.id, label: `${u.full_name || '(no name)'} (${u.email || ''})` })),
    [sortedUsers]
  );

  const { data: stores = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list(),
    enabled: open,
  });

  useEffect(() => {
    if (employee) setForm({ ...EMPTY, ...employee });
    else setForm(EMPTY);
  }, [employee, open]);

  const handleSave = async () => {
    if (!form.full_name || !form.email) { toast.error('Name and email are required.'); return; }
    setSaving(true);
    if (employee?.id) {
      await base44.entities.Employee.update(employee.id, form);
      toast.success('Employee updated.');
    } else {
      await base44.entities.Employee.create(form);
      toast.success('Employee added.');
    }
    setSaving(false);
    onSaved();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={true}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{employee?.id ? 'Edit Employee' : 'Add Employee'}</DialogTitle>
        </DialogHeader>
        <div className="overflow-y-auto flex-1 pr-1 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Full Name *">
              <Input className="h-9 text-sm" value={form.full_name} onChange={e => set('full_name', e.target.value)} placeholder="Jane Doe" />
            </Field>
            <Field label="Work Email *">
              <Input className="h-9 text-sm" value={form.email} onChange={e => set('email', e.target.value)} placeholder="jane@company.com" />
            </Field>
            <Field label="Phone">
              <Input className="h-9 text-sm" value={form.phone} onChange={e => set('phone', e.target.value)} />
            </Field>
            <Field label="Job Title">
              <Input className="h-9 text-sm" value={form.job_title} onChange={e => set('job_title', e.target.value)} placeholder="Sales Representative" />
            </Field>
            <Field label="Department">
              <Sel field="department" value={form.department} onChange={set} options={['Sales','Operations','Finance','HR','Management','Admin']} />
            </Field>
            <Field label="Employment Type">
              <Sel field="employment_type" value={form.employment_type} onChange={set} options={['Full-Time','Part-Time','Contract','Seasonal']} />
            </Field>
            <Field label="Status">
              <Sel field="status" value={form.status} onChange={set} options={['Active','On Leave','Terminated','Pending Onboarding']} />
            </Field>
            <Field label="Region">
              <Sel field="region" value={form.region} onChange={set} options={['Ontario','British Columbia','Calgary','Edmonton','National']} />
            </Field>
            <Field label="Store">
              <select
                className="w-full h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none"
                value={form.store_number || ''}
                onChange={e => set('store_number', e.target.value)}
              >
                <option value="">— No store —</option>
                {stores.map(s => <option key={s.id} value={s.store_number}>{s.store_number} – {s.store_name}</option>)}
              </select>
            </Field>
            <Field label="Linked System User">
              <div className="flex items-center gap-2">
                {form.user_id && (
                  <button
                    type="button"
                    onClick={() => set('user_id', '')}
                    className="shrink-0 h-9 px-2 text-xs text-muted-foreground border border-input rounded-md hover:bg-muted/50"
                    title="Clear"
                  >
                    Clear
                  </button>
                )}
                <Combobox
                  options={userOptions}
                  value={form.user_id || ''}
                  onValueChange={(v) => set('user_id', v || '')}
                  placeholder="— None —"
                  searchPlaceholder="Search users…"
                  emptyText="No users found."
                />
              </div>
            </Field>
            <Field label="Start Date">
              <Input type="date" className="h-9 text-sm" value={form.start_date || ''} onChange={e => set('start_date', e.target.value)} />
            </Field>
            <Field label="End Date">
              <Input type="date" className="h-9 text-sm" value={form.end_date || ''} onChange={e => set('end_date', e.target.value)} />
            </Field>
          </div>

          <div className="border-t border-border pt-3 space-y-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Manager</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Manager Name">
                <Input className="h-9 text-sm" value={form.manager_name || ''} onChange={e => set('manager_name', e.target.value)} />
              </Field>
              <Field label="Manager Email">
                <Input className="h-9 text-sm" value={form.manager_email || ''} onChange={e => set('manager_email', e.target.value)} />
              </Field>
            </div>
          </div>

          <div className="border-t border-border pt-3 space-y-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Emergency Contact</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Contact Name">
                <Input className="h-9 text-sm" value={form.emergency_contact_name || ''} onChange={e => set('emergency_contact_name', e.target.value)} />
              </Field>
              <Field label="Contact Phone">
                <Input className="h-9 text-sm" value={form.emergency_contact_phone || ''} onChange={e => set('emergency_contact_phone', e.target.value)} />
              </Field>
            </div>
          </div>

          <div className="border-t border-border pt-3">
            <Field label="Home Address">
              <Input className="h-9 text-sm" value={form.address || ''} onChange={e => set('address', e.target.value)} />
            </Field>
          </div>

          <div className="border-t border-border pt-3">
            <Field label="Internal HR Notes">
              <textarea
                className="w-full min-h-[4rem] px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring resize-y"
                value={form.notes || ''}
                onChange={e => set('notes', e.target.value)}
                placeholder="Private notes for HR use only"
              />
            </Field>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-3 border-t border-border">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save Employee'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default memo(EmployeeFormDialog);