import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import {
  DollarSign, Users, CheckCircle, Clock, Plus, Pencil, Loader2,
  TrendingUp, ChevronDown, Download, RefreshCw, CircleDollarSign
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';

const MONTHS = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December'
];

const STATUS_COLORS = {
  Draft: 'bg-slate-100 text-slate-700',
  Approved: 'bg-blue-100 text-blue-700',
  Paid: 'bg-emerald-100 text-emerald-700',
};

function formatCurrency(v) {
  return '$' + (v || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const currentDate = new Date();
const DEFAULT_MONTH = currentDate.getMonth() + 1;
const DEFAULT_YEAR = currentDate.getFullYear();

function PayrollFormDialog({ open, onClose, record, employees, payPeriodMonth, payPeriodYear }) {
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    employee_id: '',
    base_salary: '',
    commission_amount: '',
    bonuses: '',
    deductions: '',
    notes: '',
  });

  const selectedEmployee = employees.find(e => e.id === form.employee_id);

  useEffect(() => {
    if (record) {
      setForm({
        employee_id: record.employee_id || '',
        base_salary: record.base_salary ?? '',
        commission_amount: record.commission_amount ?? '',
        bonuses: record.bonuses ?? '',
        deductions: record.deductions ?? '',
        notes: record.notes || '',
      });
    } else {
      setForm({ employee_id: '', base_salary: '', commission_amount: '', bonuses: '', deductions: '', notes: '' });
    }
  }, [record, open]);

  const gross = (parseFloat(form.base_salary) || 0) + (parseFloat(form.commission_amount) || 0) + (parseFloat(form.bonuses) || 0);
  const net = gross - (parseFloat(form.deductions) || 0);

  const { mutate: save, isPending } = useMutation({
    mutationFn: async () => {
      const emp = employees.find(e => e.id === form.employee_id);
      const data = {
        employee_id: form.employee_id,
        employee_name: emp?.full_name || '',
        employee_email: emp?.email || '',
        department: emp?.department || '',
        pay_period_month: payPeriodMonth,
        pay_period_year: payPeriodYear,
        base_salary: parseFloat(form.base_salary) || 0,
        commission_amount: parseFloat(form.commission_amount) || 0,
        bonuses: parseFloat(form.bonuses) || 0,
        deductions: parseFloat(form.deductions) || 0,
        gross_pay: gross,
        net_pay: net,
        notes: form.notes,
      };
      if (record) {
        return base44.entities.PayrollRecord.update(record.id, data);
      }
      return base44.entities.PayrollRecord.create({ ...data, status: 'Draft' });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      toast.success(record ? 'Payroll record updated' : 'Payroll record created');
      onClose();
    },
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{record ? 'Edit Payroll Record' : 'New Payroll Record'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Employee</Label>
            <Select value={form.employee_id} onValueChange={v => setForm(p => ({ ...p, employee_id: v }))}>
              <SelectTrigger>
                <SelectValue placeholder="Select employee..." />
              </SelectTrigger>
              <SelectContent>
                {employees.filter(e => e.status === 'Active').map(e => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.full_name} — {e.department || e.job_title || ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Base Salary ($)</Label>
              <Input type="number" value={form.base_salary} onChange={e => setForm(p => ({ ...p, base_salary: e.target.value }))} placeholder="0.00" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Commission Earned ($)</Label>
              <Input type="number" value={form.commission_amount} onChange={e => setForm(p => ({ ...p, commission_amount: e.target.value }))} placeholder="0.00" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Bonuses ($)</Label>
              <Input type="number" value={form.bonuses} onChange={e => setForm(p => ({ ...p, bonuses: e.target.value }))} placeholder="0.00" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Deductions ($)</Label>
              <Input type="number" value={form.deductions} onChange={e => setForm(p => ({ ...p, deductions: e.target.value }))} placeholder="0.00" />
            </div>
          </div>

          {/* Live totals */}
          <div className="bg-muted/40 rounded-xl p-4 flex justify-between text-sm">
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Gross Pay</p>
              <p className="font-bold text-base">{formatCurrency(gross)}</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Deductions</p>
              <p className="font-bold text-base text-red-600">- {formatCurrency(parseFloat(form.deductions) || 0)}</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Net Pay</p>
              <p className="font-bold text-base text-emerald-600">{formatCurrency(net)}</p>
            </div>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
            <Textarea value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Internal payroll notes..." rows={2} />
          </div>

          <div className="flex gap-2 justify-end pt-1">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={() => save()} disabled={isPending || !form.employee_id}>
              {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {record ? 'Save Changes' : 'Create Record'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Payroll() {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(DEFAULT_MONTH);
  const [year, setYear] = useState(DEFAULT_YEAR);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editRecord, setEditRecord] = useState(null);

  const { data: employees = [] } = useQuery({
    queryKey: ['employees-payroll'],
    queryFn: () => base44.entities.Employee.filter({ is_archived: false }, 'full_name', 200),
  });

  const { data: records = [], isLoading } = useQuery({
    queryKey: ['payroll', month, year],
    queryFn: () => base44.entities.PayrollRecord.filter({ pay_period_month: month, pay_period_year: year }, 'employee_name', 200),
  });

  const { mutate: updateStatus } = useMutation({
    mutationFn: ({ id, status, extra }) => base44.entities.PayrollRecord.update(id, { status, ...extra }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      toast.success('Status updated');
    },
  });

  const handleApprove = (rec) => {
    updateStatus({ id: rec.id, status: 'Approved', extra: { approved_by: '', approved_at: new Date().toISOString() } });
  };

  const handleMarkPaid = (rec) => {
    updateStatus({ id: rec.id, status: 'Paid', extra: { paid_date: format(new Date(), 'yyyy-MM-dd') } });
  };

  const totalGross = records.reduce((s, r) => s + (r.gross_pay || 0), 0);
  const totalNet = records.reduce((s, r) => s + (r.net_pay || 0), 0);
  const totalCommission = records.reduce((s, r) => s + (r.commission_amount || 0), 0);
  const paidCount = records.filter(r => r.status === 'Paid').length;

  const years = [DEFAULT_YEAR - 1, DEFAULT_YEAR, DEFAULT_YEAR + 1];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Payroll</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Track monthly staff payments, base salaries, and commissions</p>
        </div>
        <Button onClick={() => { setEditRecord(null); setDialogOpen(true); }} className="gap-2">
          <Plus className="w-4 h-4" /> Add Record
        </Button>
      </div>

      {/* Period selector */}
      <div className="flex items-center gap-3 flex-wrap">
        <Select value={String(month)} onValueChange={v => setMonth(Number(v))}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MONTHS.map((m, i) => (
              <SelectItem key={i + 1} value={String(i + 1)}>{m}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={String(year)} onValueChange={v => setYear(Number(v))}>
          <SelectTrigger className="w-28">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {years.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground font-medium">
          {MONTHS[month - 1]} {year}
        </span>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Gross Pay', value: formatCurrency(totalGross), icon: <DollarSign className="w-5 h-5" />, color: 'text-primary' },
          { label: 'Total Net Pay', value: formatCurrency(totalNet), icon: <CircleDollarSign className="w-5 h-5" />, color: 'text-emerald-600' },
          { label: 'Total Commissions', value: formatCurrency(totalCommission), icon: <TrendingUp className="w-5 h-5" />, color: 'text-blue-600' },
          { label: 'Paid Records', value: `${paidCount} / ${records.length}`, icon: <CheckCircle className="w-5 h-5" />, color: 'text-teal-600' },
        ].map(card => (
          <Card key={card.label}>
            <CardContent className="p-4 flex items-center gap-3">
              <div className={`${card.color} shrink-0`}>{card.icon}</div>
              <div>
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="text-lg font-bold">{card.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Records table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Payroll Records — {MONTHS[month - 1]} {year}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : records.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Users className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No payroll records for this period.</p>
              <p className="text-xs mt-1">Click "Add Record" to create entries for each employee.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/30">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Employee</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Department</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Base Salary</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Commission</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Bonuses</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Deductions</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Gross Pay</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Net Pay</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground">Status</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((rec, i) => (
                    <tr key={rec.id} className={`border-b last:border-0 hover:bg-muted/20 ${i % 2 === 0 ? '' : 'bg-muted/5'}`}>
                      <td className="px-4 py-3 font-medium">{rec.employee_name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{rec.department || '—'}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(rec.base_salary)}</td>
                      <td className="px-4 py-3 text-right text-blue-600 font-medium">{formatCurrency(rec.commission_amount)}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(rec.bonuses)}</td>
                      <td className="px-4 py-3 text-right text-red-500">- {formatCurrency(rec.deductions)}</td>
                      <td className="px-4 py-3 text-right font-semibold">{formatCurrency(rec.gross_pay)}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-600">{formatCurrency(rec.net_pay)}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`text-xs font-semibold px-2 py-1 rounded-full ${STATUS_COLORS[rec.status]}`}>
                          {rec.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={() => { setEditRecord(rec); setDialogOpen(true); }}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          {rec.status === 'Draft' && (
                            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => handleApprove(rec)}>
                              Approve
                            </Button>
                          )}
                          {rec.status === 'Approved' && (
                            <Button size="sm" className="h-7 px-2 text-xs bg-emerald-600 hover:bg-emerald-700" onClick={() => handleMarkPaid(rec)}>
                              Mark Paid
                            </Button>
                          )}
                          {rec.status === 'Paid' && rec.paid_date && (
                            <span className="text-xs text-muted-foreground">Paid {format(new Date(rec.paid_date), 'MMM d')}</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t bg-muted/30 font-semibold">
                    <td className="px-4 py-3" colSpan={2}>Totals</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(records.reduce((s,r) => s + (r.base_salary||0), 0))}</td>
                    <td className="px-4 py-3 text-right text-blue-600">{formatCurrency(totalCommission)}</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(records.reduce((s,r) => s + (r.bonuses||0), 0))}</td>
                    <td className="px-4 py-3 text-right text-red-500">- {formatCurrency(records.reduce((s,r) => s + (r.deductions||0), 0))}</td>
                    <td className="px-4 py-3 text-right">{formatCurrency(totalGross)}</td>
                    <td className="px-4 py-3 text-right text-emerald-600">{formatCurrency(totalNet)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <PayrollFormDialog
        open={dialogOpen}
        onClose={() => { setDialogOpen(false); setEditRecord(null); }}
        record={editRecord}
        employees={employees}
        payPeriodMonth={month}
        payPeriodYear={year}
      />
    </div>
  );
}