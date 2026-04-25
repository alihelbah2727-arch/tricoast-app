import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/lib/AuthContext';

export default function ReportingPanel({ report, setReport }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const set = (field, value) => setReport(prev => ({ ...prev, [field]: value }));

  return (
    <div className="space-y-6">
      {/* Cost Breakdown — Admin Only */}
      {isAdmin && (
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Cost Breakdown</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Labour Cost</Label>
              <Input type="number" min="0" step="0.01" value={report.labour_cost || ''} onChange={e => set('labour_cost', parseFloat(e.target.value) || 0)} placeholder="0.00" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Plumbing Cost</Label>
              <Input type="number" min="0" step="0.01" value={report.plumbing_cost || ''} onChange={e => set('plumbing_cost', parseFloat(e.target.value) || 0)} placeholder="0.00" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Electrical Cost</Label>
              <Input type="number" min="0" step="0.01" value={report.electrical_cost || ''} onChange={e => set('electrical_cost', parseFloat(e.target.value) || 0)} placeholder="0.00" />
            </div>
          </div>
        </div>
      )}

      {/* Payments */}
      <div>
        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Payment Schedule</h4>
        <div className="space-y-3">
          {[1, 2, 3].map(n => (
            <div key={n} className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">{n === 1 ? '1st' : n === 2 ? '2nd' : '3rd'} Payment ($)</Label>
                <Input
                  type="number" min="0" step="0.01"
                  value={report[`payment_${n}_amount`] || ''}
                  onChange={e => set(`payment_${n}_amount`, parseFloat(e.target.value) || 0)}
                  placeholder="0.00"
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Date Paid</Label>
                <Input
                  type="date"
                  value={report[`payment_${n}_date`] || ''}
                  onChange={e => set(`payment_${n}_date`, e.target.value)}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Site Visit & Lead ID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Lead ID</Label>
          <Input value={report.lead_id || ''} onChange={e => set('lead_id', e.target.value)} placeholder="Lead reference ID" />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Site Visit Date <span className="text-destructive">*</span></Label>
          <Input type="date" value={report.site_visit_date || ''} onChange={e => set('site_visit_date', e.target.value)} required />
        </div>
      </div>

      {/* Comments */}
      <div>
        <Label className="text-xs text-muted-foreground mb-1.5 block">Comments</Label>
        <Textarea value={report.comments || ''} onChange={e => set('comments', e.target.value)} placeholder="Internal comments..." rows={3} />
      </div>
    </div>
  );
}