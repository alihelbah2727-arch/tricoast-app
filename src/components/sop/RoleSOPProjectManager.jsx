import React from 'react';
import { SOPQuickReference, SOPAlert, SOPChecklist, SOPWorkflowDiagram } from '@/components/sop/SOPComponents';

export default function SOPRoleProjectManager() {
  return (
    <div>
      <SOPQuickReference items={[
        { icon: 'clock', label: 'Daily Time Commitment', value: 'Full working day' },
        { icon: 'email', label: 'Key Email', value: 'Your account email' },
        { icon: 'user', label: 'Reports To', value: 'Operations Manager' },
        { icon: 'calendar', label: 'Peak Hours', value: 'On site mornings, office afternoons' },
      ]} />

      <SOPAlert type="info" title="What you own">
        The job once it is on site: the start walkthrough, the trades, the materials, the customer relationship and closing the job out with a VOC review.
      </SOPAlert>

      <SOPWorkflowDiagram
        title="Project manager job flow"
        steps={[
          { title: 'Start the job', description: 'Walk the site with the customer and contractor, photograph and protect the area', trigger: 'Start date', outcome: 'PM start checklist items ticked' },
          { title: 'Run the trades', description: 'Keep contractors and installers and materials aligned day to day', trigger: 'Daily', triggerNote: '', outcome: 'No idle days, no missing materials' },
          { title: 'Handle changes', description: 'Raise every scope change as an AFS order before the work is done', trigger: 'When scope changes', outcome: 'Customer signs the change order' },
          { title: 'Close out', description: 'Complete the checklist, confirm the final payment and request the VOC review', trigger: 'At completion', outcome: 'Customer surveyed and job ready to archive' },
        ]}
      />

      <SOPChecklist
        title="Project Manager Job Start Checklist"
        items={[
          'Introduce yourself and give the customer your business card',
          'Protect floors, walkways and the storage area',
          'Walk the scope of work with the customer and the contractor',
          'Photograph pre-construction conditions and upload them to the job',
          'Check finish and rough materials — report anything missing the same day',
          'Arrange waste removal with logistics',
          'Collect the second payment and submit the cheque to admin',
          'Confirm daily access and record any lockbox code',
          'Post the project start log with images',
          'Confirm the trades booked for the next days with the on-site contractor',
        ]}
      />

      <SOPAlert type="warning" title="Extra work needs a change order">
        If the customer asks for work outside the sold scope, raise it as a change order and get it approved and signed before the work happens. On-site verbal approval is not a contract.
      </SOPAlert>
    </div>
  );
}