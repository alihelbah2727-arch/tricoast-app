import React from 'react';
import { SOPQuickReference, SOPAlert, SOPChecklist, SOPWorkflowDiagram } from '@/components/sop/SOPComponents';

export default function SOPRoleContractor() {
  return (
    <div>
      <SOPQuickReference items={[
        { icon: 'clock', label: 'Response Time', value: 'Accept jobs within 24 hours' },
        { icon: 'email', label: 'Key Email', value: 'Your account email' },
        { icon: 'user', label: 'Reports To', value: 'Scheduling / Project Manager' },
        { icon: 'calendar', label: 'Peak Hours', value: 'On site 9 AM - 4 PM' },
      ]} />

      <SOPAlert type="info" title="What you own">
        The trades assigned to you: accepting jobs, naming your installers, capturing site conditions, completing the job checklist and invoicing the work.
      </SOPAlert>

      <SOPWorkflowDiagram
        title="Contractor job flow"
        steps={[
          { title: 'Accept the job', description: 'Open the job from your dashboard and accept the assignment', trigger: 'When scheduling assigns it', outcome: 'Scheduling sees the job as accepted' },
          { title: 'Name your installers', description: 'Assign the installer for each trade line', trigger: 'Before the start date', outcome: 'Installer is shown on the job and scope' },
          { title: 'Capture the site', description: 'Photograph site conditions before and during work', trigger: 'On arrival and as work progresses', outcome: 'Site Capture images are stored on the job' },
          { title: 'Complete and invoice', description: 'Finish the job checklist, upload completion forms and submit the invoice', trigger: 'At job completion', outcome: 'Finance can reconcile and pay' },
        ]}
      />

      <SOPChecklist
        title="Contractor Job Checklist"
        items={[
          'Accept each new job within 24 hours',
          'Assign an installer to every trade line before the start date',
          'Read the scope of work before arriving on site',
          'Photograph site conditions and upload them to Site Capture',
          'Log daily work and report any issue on the job immediately',
          'Report missing or damaged materials to the office the same day',
          'Complete the job checklist and upload completion forms',
          'Submit your invoice with the correct job reference',
        ]}
      />

      <SOPAlert type="warning" title="Scope changes">
        Any work outside the scope must be raised with the project manager before it is done. Unapproved extra work cannot be billed, and the customer contract cannot be changed on site.
      </SOPAlert>
    </div>
  );
}