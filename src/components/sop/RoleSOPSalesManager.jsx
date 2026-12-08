import React from 'react';
import { SOPQuickReference, SOPAlert, SOPChecklist, SOPWorkflowDiagram } from '@/components/sop/SOPComponents';

export default function RoleSOPSalesManager() {
  return (
    <div>
      <SOPQuickReference items={[
        { icon: 'clock', label: 'Daily Time Commitment', value: '4-6 hours' },
        { icon: 'email', label: 'Key Email', value: 'Your Outlook account' },
        { icon: 'user', label: 'Reports To', value: 'Business Owner' },
        { icon: 'calendar', label: 'Peak Hours', value: '9 AM - 11 AM (pipeline review)' },
      ]} />

      <SOPAlert type="info" title="What you own">
        The sales team's pipeline: lead routing and coverage, quote approvals, quote quality, VOC reviews and consultant coaching.
        You can see every consultant's leads and quotes, and you can reassign a lead — consultants cannot.
      </SOPAlert>

      <SOPWorkflowDiagram
        title="Weekly Sales Manager Loop"
        title="Sales manager review cycle"
        steps={[
          { title: 'Pipeline review', description: 'Open the Sales Manager Dashboard and review lead volume, quote conversion and stale leads', trigger: 'Daily', outcome: 'At-risk leads and quotes identified' },
          { title: 'Routing check', description: 'Confirm every new lead has an assigned consultant and coverage is in place for anyone on leave', trigger: 'Daily', outcome: 'No unassigned or uncovered leads' },
          { title: 'Quote approvals', description: 'Clear quotes waiting on sales approval in the Approvals page', trigger: 'As notified', outcome: 'Consultants can send' },
          { title: 'VOC follow-up', description: 'Make sure completed jobs have a VOC review requested', trigger: 'Weekly', outcome: 'Customer feedback collected' },
        ]}
      />

      <SOPChecklist
        title="Sales Manager Daily Checklist"
        items={[
          'Review the Sales Manager Dashboard for lead and quote trends',
          'Check for unassigned leads and reassign or claim them',
          'Confirm leave coverage is active for consultants who are away',
          'Clear the sales approval queue in Approvals',
          'Review quotes in Sent status older than 5 days with the consultant',
          'Check the VOC queue for completed jobs awaiting a review',
          'Review consultant commission figures for accuracy before finance pays',
          'Review weekly summary and rep targets with the team',
        ]}
      />

      <SOPAlert type="warning" title="Escalate rather than edit">
        Reassigning a lead writes an audit entry and notifies data admins and the sales team. Change ownership only for a real coverage or performance reason, and never edit another consultant's quote pricing directly — send it back to them.
      </SOPAlert>
    </div>
  );
}