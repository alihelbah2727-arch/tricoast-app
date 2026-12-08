import React from 'react';
import { SOPQuickReference, SOPAlert, SOPChecklist, SOPWorkflowDiagram } from '@/components/sop/SOPComponents';

export default function SOPRoleDataAdmin() {
  return (
    <div>
      <SOPQuickReference items={[
        { icon: 'clock', label: 'Daily Time Commitment', value: '3-5 hours' },
        { icon: 'email', label: 'Key Email', value: 'Your account email' },
        { icon: 'user', label: 'Reports To', value: 'Business Owner' },
        { icon: 'calendar', label: 'Peak Hours', value: 'Morning (data hygiene sweep)' },
      ]} />

      <SOPAlert type="info" title="What you own">
        The integrity of the data behind the business: leads and their ownership, duplicate records, imported history, email logs and the backup record. You keep the system trustworthy for everyone else.
      </SOPAlert>

      <SOPWorkflowDiagram
        title="Data integrity cycle"
        steps={[
          { title: 'Review', description: 'Check duplicate leads, unassigned leads and records flagged as inconsistent', trigger: 'Daily', outcome: 'Issues listed for cleanup' },
          { title: 'Investigate', description: 'Open the affected records and confirm which record is authoritative', trigger: 'On finding an issue', outcome: 'Correct record chosen, cause understood' },
          { title: 'Correct', description: 'Merge duplicates or correct the record, never overwrite unrelated fields', trigger: 'After review', outcome: 'One clean record, with intact history' },
          { title: 'Verify', description: 'Re-check the corrected record and the reports that use it', trigger: 'After the fix', outcome: 'Reports reconcile' },
        ]}
      />

      <SOPChecklist
        title="Data Admin Daily Checklist"
        items={[
          'Review new leads for duplicates and merge where the same person appears twice',
          'Confirm lead ownership is correct and every reassignment is logged',
          'Check email logs for failed sends or unparsed inbound mail',
          'Review imports for rejected or partial rows and fix the source',
          'Check the backup dashboard for a completed, verified run',
          'Look for quotes missing customer, store or address details',
          'Record any data fix you make so it can be audited later',
          'Escalate anything that affects money to finance before changing it',
        ]}
      />

      <SOPAlert type="warning" title="Change with a record">
        Never delete a business record to fix a display problem. Merge duplicates, reassign ownership and correct fields so the history stays intact, and note the reason on the record you touched.
      </SOPAlert>
    </div>
  );
}