import React from 'react';
import { SOPQuickReference, SOPAlert, SOPChecklist, SOPWorkflowDiagram } from '@/components/sop/SOPComponents';

export default function SOPRoleAdmin() {
  return (
    <div>
      <SOPQuickReference items={[
        { icon: 'clock', label: 'Daily Time Commitment', value: '2-3 hours' },
        { icon: 'email', label: 'Key Email', value: 'tricoastos@tricoastrenos.com' },
        { icon: 'user', label: 'Reports To', value: 'Business Owner' },
        { icon: 'calendar', label: 'Peak Hours', value: '8-10 AM (daily review)' },
      ]} />

      <SOPAlert type="info" title="Access level">
        Unrestricted access to every page, record and backend action. Admins are the only role that can manage users, approve custom line items, override a locked contract value and restore archived records.
      </SOPAlert>

      <SOPWorkflowDiagram
        title="Core Admin Workflow"
        steps={[
          { title: 'Daily Operations Review', description: 'Read the daily summary email and the notification bell', trigger: 'Every morning', outcome: 'Pending approvals and overdue payments identified' },
          { title: 'Custom Line Item Approval', description: 'Approve or reject pending custom items in Approvals', trigger: 'As notified', outcome: 'Consultant is notified automatically' },
          { title: 'Payment Verification', description: 'Enter payment details and mark it Verified in the Finance Hub', trigger: 'When a customer pays', trigger_note: '', outcome: 'Commission is calculated and the team is notified' },
          { title: 'System Maintenance', description: 'User changes, quote cleanup, backup checks', trigger: 'Weekly', outcome: 'Data and access stay clean' },
        ]}
      />

      <SOPChecklist
        title="Admin Daily Checklist"
        items={[
          'Read the Daily Ops Summary email — pending approvals and overdue payments',
          'Clear the Approvals queue: custom line items, quote approvals, reactivation requests, QA sign-offs',
          'Verify customer payments in Finance Hub and confirm contract completion',
          'Review documentation flags on sold quotes before commissions release',
          'Check Scheduling readiness alerts and unaccepted contractor jobs',
          'Review the notification bell for escalations and support tickets',
          'Weekly: review auto-archived and trashed quotes, restore anything still live',
          'Weekly: confirm the database backup completed and verified',
        ]}
      />

      <SOPWorkflowDiagram
        title="Approval Chain"
        titleLabel="Approval flow"
        steps={[
          { title: 'Request raised', description: 'A consultant submits a custom item, quote approval or reactivation', trigger: 'Consultant action', outcome: 'Request appears in Approvals' },
          { title: 'Admin review', description: 'Check pricing, scope and documentation before deciding', trigger: 'Within one business day', outcome: 'Approved or rejected with a note' },
          { title: 'Requester notified', description: 'The consultant receives the decision automatically', trigger: 'On decision', outcome: 'Work continues or is corrected' },
        ]}
      />

      <SOPAlert type="warning" title="Guardrails">
        <ul className="list-disc list-inside space-y-1 text-sm">
          <li>Never edit a sold contract value directly — raise a change order or use the correction flow so the change is logged.</li>
          <li>Do not reassign a lead without the sales manager knowing — every reassignment is logged and notified.</li>
          <li>Documentation overrides and commission unlocks must have a written reason on the quote.</li>
        </ul>
      </SOPAlert>
    </div>
  );
}