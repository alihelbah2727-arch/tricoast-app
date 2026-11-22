import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Plane, Plus, Trash2, X, CalendarDays, Clock, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  getLeaveStatus,
  isActiveLeave,
  formatDateRange,
  getLeaveDays,
  LEAVE_TYPE_COLORS,
  LEAVE_STATUS_COLORS,
} from '@/lib/timeOffUtils';

const LEAVE_TYPES = [
  'Vacation', 'PTO', 'Sick Leave', 'Personal Leave',
  'Bereavement', 'Unpaid Leave', 'Maternity/Paternity', 'Other',
];

function AddLeaveForm({ employee, onSaved }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    leave_type: 'Vacation',
    start_date: '',
    end_date: '',
    reason: '',
    coverage_notes: '',
  });
  const [saving, setSaving] = useState(false);

  const todayStr = new Date().toISOString().slice(0, 10);

  const handleSave = async () => {
    if (!form.leave_type || !form.start_date || !form.end_date) {
      toast.error('Leave type and dates are required.');
      return;
    }
    if (form.end_date < form.start_date) {
      toast.error('End date cannot be before start date.');
      return;
    }
    setSaving(true);
    try {
      const computedStatus = getLeaveStatus(form.start_date, form.end_date);
      await base44.entities.TimeOffRecord.create({
        employee_id: employee.id,
        employee_name: employee.full_name,
        employee_email: employee.email,
        department: employee.department,
        region: employee.region,
        leave_type: form.leave_type,
        start_date: form.start_date,
        end_date: form.end_date,
        status: computedStatus === 'Completed' ? 'Completed' : computedStatus === 'Active' ? 'Active' : 'Scheduled',
        reason: form.reason,
        coverage_notes: form.coverage_notes,
      });

      // Only mark the employee "On Leave" when the leave is active today. A
      // future (Scheduled) leave keeps them Active until the start date arrives;
      // the daily Sync Employee Leave Status job flips the status on that day.
      if (computedStatus === 'Active') {
        await base44.entities.Employee.update(employee.id, { status: 'On Leave' });
      }

      queryClient.invalidateQueries({ queryKey: ['timeOff', employee.id] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['timeOff-all'] });
      // Sync to RepCapacityConfig so lead auto-assignment skips this rep
      base44.functions.invoke('syncTimeOffToRepCapacity', { employee_email: employee.email }).catch(() => {});
      toast.success(`${employee.full_name} placed on ${form.leave_type}.`);
      onSaved?.();
      setForm({ leave_type: 'Vacation', start_date: '', end_date: '', reason: '', coverage_notes: '' });
    } catch (err) {
      toast.error('Failed to save time-off record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 bg-muted/40 rounded-lg p-4 border border-border">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Plus className="w-4 h-4 text-primary" /> New Time-Off Entry
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Leave Type *</Label>
          <select
            className="w-full h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none"
            value={form.leave_type}
            onChange={e => setForm(p => ({ ...p, leave_type: e.target.value }))}
          >
            {LEAVE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Start Date *</Label>
          <Input type="date" className="h-9 text-sm" value={form.start_date} min={todayStr} onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">End Date *</Label>
          <Input type="date" className="h-9 text-sm" value={form.end_date} min={form.start_date || todayStr} onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))} />
        </div>
        {form.start_date && form.end_date && form.end_date >= form.start_date && (
          <div className="flex items-end">
            <div className="text-xs text-muted-foreground">
              <CalendarDays className="w-3.5 h-3.5 inline mr-1" />
              {getLeaveDays(form.start_date, form.end_date)} day{getLeaveDays(form.start_date, form.end_date) !== 1 ? 's' : ''}
            </div>
          </div>
        )}
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Reason / Notes</Label>
        <Input className="h-9 text-sm" value={form.reason} onChange={e => setForm(p => ({ ...p, reason: e.target.value }))} placeholder="Optional" />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Coverage / Handoff</Label>
        <Input className="h-9 text-sm" value={form.coverage_notes} onChange={e => setForm(p => ({ ...p, coverage_notes: e.target.value }))} placeholder="Who covers while away?" />
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Add Leave'}
        </Button>
      </div>
    </div>
  );
}

export default function TimeOffPanel({ employee, onUpdated }) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);

  const { data: records = [], isLoading } = useQuery({
    queryKey: ['timeOff', employee.id],
    queryFn: () => base44.entities.TimeOffRecord.filter({ employee_id: employee.id }),
  });

  const sorted = useMemo(() => {
    return [...records].sort((a, b) => new Date(b.start_date || 0) - new Date(a.start_date || 0));
  }, [records]);

  const activeRecord = sorted.find(r => isActiveLeave(r));
  const upcoming = sorted.filter(r => r.status !== 'Cancelled' && r.status !== 'Completed' && !isActiveLeave(r));

  const handleCancel = async (record) => {
    if (!confirm(`Cancel this ${record.leave_type} (${formatDateRange(record.start_date, record.end_date)})?`)) return;
    try {
      await base44.entities.TimeOffRecord.update(record.id, { status: 'Cancelled' });

      // If no other active/upcoming leave remains, restore employee status to Active
      const remaining = sorted.filter(r => r.id !== record.id && r.status !== 'Cancelled' && r.status !== 'Completed');
      if (remaining.length === 0) {
        await base44.entities.Employee.update(employee.id, { status: 'Active' });
      }

      queryClient.invalidateQueries({ queryKey: ['timeOff', employee.id] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['timeOff-all'] });
      // Re-sync RepCapacityConfig — may clear on_leave if no other active leaves remain
      base44.functions.invoke('syncTimeOffToRepCapacity', { employee_email: employee.email }).catch(() => {});
      toast.success('Leave cancelled.');
      onUpdated?.();
    } catch {
      toast.error('Failed to cancel leave.');
    }
  };

  const handleDelete = async (record) => {
    if (!confirm('Permanently delete this time-off record?')) return;
    try {
      await base44.entities.TimeOffRecord.delete(record.id);
      queryClient.invalidateQueries({ queryKey: ['timeOff', employee.id] });
      queryClient.invalidateQueries({ queryKey: ['timeOff-all'] });
      toast.success('Record deleted.');
    } catch {
      toast.error('Failed to delete record.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Status banner */}
      {activeRecord ? (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg p-3">
          <Plane className="w-5 h-5 text-amber-600 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold text-amber-800">Currently on {activeRecord.leave_type}</p>
            <p className="text-xs text-amber-700">Until {formatDateRange(activeRecord.start_date, activeRecord.end_date).split('–').pop()?.trim()}</p>
          </div>
        </div>
      ) : upcoming.length > 0 ? (
        <div className="flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-lg p-3">
          <CalendarDays className="w-5 h-5 text-blue-600 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold text-blue-800">Upcoming {upcoming[0].leave_type}</p>
            <p className="text-xs text-blue-700">{formatDateRange(upcoming[0].start_date, upcoming[0].end_date)}</p>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
          <UserCheck className="w-5 h-5 text-emerald-600 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold text-emerald-800">No active or upcoming leave</p>
            <p className="text-xs text-emerald-700">Available for assignments</p>
          </div>
        </div>
      )}

      {/* Add button / form */}
      {showForm ? (
        <AddLeaveForm employee={employee} onSaved={() => { setShowForm(false); onUpdated?.(); }} />
      ) : (
        <Button size="sm" className="w-full gap-2" onClick={() => setShowForm(true)}>
          <Plus className="w-4 h-4" /> Place on Leave / PTO
        </Button>
      )}

      {/* History */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" /> Leave History
        </p>
        {isLoading ? (
          <div className="text-center py-6 text-sm text-muted-foreground">Loading...</div>
        ) : sorted.length === 0 ? (
          <div className="text-center py-6 text-sm text-muted-foreground">No time-off records yet.</div>
        ) : (
          <div className="space-y-2">
            {sorted.map(rec => {
              const status = rec.status === 'Cancelled' ? 'Cancelled' : getLeaveStatus(rec.start_date, rec.end_date);
              return (
                <div key={rec.id} className={`border rounded-lg p-3 space-y-1.5 ${rec.status === 'Cancelled' ? 'opacity-50 border-dashed' : 'border-border'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-medium rounded-full px-2 py-0.5 border ${LEAVE_TYPE_COLORS[rec.leave_type] || LEAVE_TYPE_COLORS['Other']}`}>
                        {rec.leave_type}
                      </span>
                      <span className={`text-xs font-medium rounded-full px-2 py-0.5 ${LEAVE_STATUS_COLORS[status] || ''}`}>
                        {status}
                      </span>
                      <span className="text-xs text-muted-foreground">{getLeaveDays(rec.start_date, rec.end_date)}d</span>
                    </div>
                    {rec.status !== 'Cancelled' && status !== 'Completed' && (
                      <Button variant="ghost" size="sm" className="h-7 text-xs text-amber-600" onClick={() => handleCancel(rec)}>
                        Cancel
                      </Button>
                    )}
                    {status === 'Completed' && (
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleDelete(rec)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                  <p className="text-sm font-medium">{formatDateRange(rec.start_date, rec.end_date)}</p>
                  {rec.reason && <p className="text-xs text-muted-foreground">{rec.reason}</p>}
                  {rec.coverage_notes && (
                    <p className="text-xs text-muted-foreground"><span className="font-medium">Coverage:</span> {rec.coverage_notes}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}