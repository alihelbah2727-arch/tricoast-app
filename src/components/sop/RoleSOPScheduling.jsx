import React from 'react';
import { SOPQuickReference, SOPAlert, SOPChecklist, SOPWorkflowDiagram } from '@/components/sop/SOPComponents';

export default function SOPRoleScheduling() {
  return (
    <div>
      <SOPQuickReference items={[
        { icon: 'clock', label: 'Daily Time Commitment', value: '6-8 hours' },
        { icon: 'email', label: 'Key Email', value: 'scheduling@tricoastrenos.com' },
        { icon: 'user', label: 'Reports To', value: 'Operations Manager' },
        { icon: 'calendar', label: 'Peak Hours', value: '8 AM - 12 PM (customer calls)' },
      ]} />

      <SOPAlert type="info" title="What you own">
        Every sold job from the moment it is ready for scheduling until it is archived: customer calls, trade start dates, contractor assignment, scope sends and material delivery timing.
      </SOPAlert>

      <SOPWorkflowDiagram
        title="Job scheduling sequence"
        steps={[
          { title: 'Call customer', description: 'Log the initial call on the job', trigger: 'Job appears in Needs Action', outcome: 'called_customer logged' },
          { title: 'Tentative start', description: 'Communicate the tentative start week and log the call', trigger: 'After initial contact', outcome: 'Tentative start email sent to customer' },
          { title: 'Assign project manager', description: 'Assign the PM who will run the job on site', trigger: 'After tentative start', outcome: 'PM notified' },
          { title: 'Confirmed start', description: 'Confirm the exact start date with the customer', trigger: 'Once materials and trades line up', outcome: 'Confirmation email and weekly starts table sent' },
          { title: 'Send trade scopes', description: 'Send each trade scope to the assigned contractor', trigger: 'After confirmed start', outcome: 'Contractor receives scope and can accept the job' },
        ]}
      />

      <SOPChecklist
        title="Scheduling Daily Checklist"
        items={[
          'Open the Scheduling Hub and work the Needs Action list to zero',
          'Check contractor acceptance for every job starting within two weeks',
          'Set trade start dates and assign a contractor per trade',
          'Send scope documents for every trade that has not received them',
          'Log the customer call at each, step — tentative and confirmed',
          'Check the Gantt and capacity view for clashes before booking',
          'Order materials at least 2 days before the trade start date',
          'Archive completed jobs so they leave the active tree',
        ]}
      />

      <SOPAlert type="warning" title="Watch for">
        A job cannot be scheduled within two weeks of its start date until contractor acceptance is verified. Check the readiness badge before booking, and record any customer access details (lockbox, buzz code, concierge) on the job.
      </SOPAlert>
    </div>
  );
}