import React from 'react';
import { SOPQuickReference, SOPAlert, SOPChecklist, SOPWorkflowDiagram } from '@/components/sop/SOPComponents';

export default function SOPRoleFinance() {
  return (
    <div>
      <SOPQuickReference items={[
        { icon: 'clock', label: 'Daily Time Commitment', value: '5-7 hours' },
        { icon: 'email', label: 'Key Email', value: 'finance@tricoastrenos.com' },
        { icon: 'user', label: 'Reports To', value: 'Business Owner' },
        { icon: 'calendar', label: 'Peak Hours', value: '9-11 AM (payment verification)' },
      ]} />

      <SOPAlert type="info" title="What you own">
        Money in and money out on every sold job: verifying customer payments, monitoring contracts, paying consultant commissions and subcontractors, and reconciling invoices.
      </SOPAlert>

      <SOPWorkflowDiagram
        title="Payment and payout cycle"
        steps={[
          { title: 'Verify payment', description: 'Enter the received amount and mark the milestone verified', trigger: 'When a customer pays', outcome: 'Commission is calculated and the team is notified' },
          { title: 'Track the balance', description: 'Work overdue payments and payment holds', trigger: 'Daily', outcome: 'Late accounts are chased' },
          { title: 'Pay subcontractors', description: 'Review invoices and payouts against the job', trigger: 'Per pay cycle', outcome: 'Subcontractor paid and recorded' },
          { title: 'Pay commissions', description: 'Confirm commission figures and mark them paid', trigger: 'Per pay cycle', outcome: 'Consultant commission recorded with its date' },
        ]}
      />

      <SOPChecklist
        title="Finance Daily Checklist"
        items={[
          'Check the Finance Hub for payments awaiting verification',
          'Verify each received payment with the correct amount and date',
          'Review overdue payments and payment holds',
          'Match subcontractor invoices to their jobs before paying',
          'Check credits applied and commission deductions for the period',
          'Review commission figures for sold jobs before marking them paid',
          'Confirm signed contracts are recorded for every sold job',
          'Escalate anything that does not reconcile instead of adjusting a total',
        ]}
      />

      <SOPAlert type="warning" title="Locked contract values">
        Once a job is sold its contract value is frozen. A correction is made through a change order or credit, never by editing the sold totals — that keeps the customer contract and the job record identical.
      </SOPAlert>
    </div>
  );
}