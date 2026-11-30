import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/lib/AuthContext';

export default function ReportingPanel({ report, setReport, readOnly = false, bookingId = '' }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isFinance = user?.role === 'finance' || user?.role === 'contract_admin';
  const canEditCommission = isAdmin || isFinance;
  const set = (field, value) => { if (!readOnly) setReport(prev => ({ ...prev, [field]: value })); };

  return (
    <div className="space-y-6">
      {/* Cost Breakdown — Admin Only */}
      {isAdmin && (
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Cost Breakdown</h4>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Labour Cost</Label>
              <Input type="number" min="0" step="0.01" value={report.labour_cost || ''} onChange={e => set('labour_cost', parseFloat(e.target.value) || 0)} placeholder="0.00" readOnly={readOnly} disabled={readOnly} />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Plumbing Cost</Label>
              <Input type="number" min="0" step="0.01" value={report.plumbing_cost || ''} onChange={e => set('plumbing_cost', parseFloat(e.target.value) || 0)} placeholder="0.00" readOnly={readOnly} disabled={readOnly} />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Electrical Cost</Label>
              <Input type="number" min="0" step="0.01" value={report.electrical_cost || ''} onChange={e => set('electrical_cost', parseFloat(e.target.value) || 0)} placeholder="0.00" readOnly={readOnly} disabled={readOnly} />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">HVAC Cost</Label>
              <Input type="number" min="0" step="0.01" value={report.hvac_cost || ''} onChange={e => set('hvac_cost', parseFloat(e.target.value) || 0)} placeholder="0.00" readOnly={readOnly} disabled={readOnly} />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Disposal Fee</Label>
              <Input type="number" min="0" step="0.01" value={report.disposal_fee ?? 350} onChange={e => set('disposal_fee', parseFloat(e.target.value) || 0)} placeholder="350.00" readOnly={readOnly} disabled={readOnly} />
            </div>
          </div>
        </div>
      )}

      {/* Booking ID — mirrors the Booking ID shown in Customer Information (lead.booking_id) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Booking ID No.</Label>
          <Input value={bookingId || ''} readOnly placeholder="—" className="bg-muted/50 font-mono" />
        </div>
      </div>

      {/* Payments */}
      <div>
        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Payment Schedule</h4>
        <div className="space-y-3">
          {[1, 2, 3].map(n => {
            const isVerified = report[`payment_${n}_verified`];
            return (
              <div key={n} className="space-y-2">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">{n === 1 ? '1st' : n === 2 ? '2nd' : '3rd'} Payment ($)</Label>
                    <Input
                      type="number" min="0" step="0.01"
                      value={report[`payment_${n}_amount`] || ''}
                      onChange={e => set(`payment_${n}_amount`, parseFloat(e.target.value) || 0)}
                      placeholder="0.00"
                      readOnly={readOnly} disabled={readOnly}
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Date Paid</Label>
                    <Input
                      type="date"
                      value={report[`payment_${n}_date`] || ''}
                      onChange={e => set(`payment_${n}_date`, e.target.value)}
                      readOnly={readOnly} disabled={readOnly}
                    />
                  </div>
                </div>
                {canEditCommission && isVerified && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs text-emerald-600 mb-1.5 block font-medium">Commission Paid ($)</Label>
                      <Input
                        type="number" min="0" step="0.01"
                        value={report[`commission_paid_${n}`] || ''}
                        onChange={e => set(`commission_paid_${n}`, parseFloat(e.target.value) || 0)}
                        placeholder="0.00"
                        className="border-emerald-200 focus:border-emerald-400"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Comments */}
      <div>
        <Label className="text-xs text-muted-foreground mb-1.5 block">Comments</Label>
        <Textarea value={report.comments || ''} onChange={e => set('comments', e.target.value)} placeholder="Internal comments..." rows={3} readOnly={readOnly} disabled={readOnly} />
      </div>
    </div>
  );
}