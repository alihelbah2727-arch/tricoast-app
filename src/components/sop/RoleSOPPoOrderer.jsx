import React from 'react';
import { SOPQuickReference, SOPAlert, SOPChecklist, SOPWorkflowDiagram } from '@/components/sop/SOPComponents';

export default function SOPRolePoOrderer() {
  return (
    <div>
      <SOPQuickReference items={[
        { icon: 'clock', label: 'Daily Time Commitment', value: '5-7 hours' },
        { icon: 'email', label: 'Key Email', value: 'purchasing@tricoastrenos.com' },
        { icon: 'user', label: 'Reports To', value: 'Operations Manager' },
        { icon: 'calendar', label: 'Peak Hours', value: '7-10 AM (ordering window)' },
      ]} />

      <SOPAlert type="info" title="What you own">
        Turning approved job scopes into orders: finished and rough materials, ETAs, deliveries and the receiving status that lets scheduling start a job.
      </SOPAlert>

      <SOPWorkflowDiagram
        title="Purchase order flow"
        steps={[
          { title: 'Review', description: 'Work the Purchasing Hub action list for sold jobs', trigger: 'Daily', outcome: 'Pending materials identified' },
          { title: 'Order', description: 'Order stock items in store, online items through the vendor', trigger: 'At least 2 days before trade start', outcome: 'Order recorded on the job' },
          { title: 'Record ETA', description: 'Enter the online ETA and send the PO to the vendor', trigger: 'After ordering', outcome: 'Materials Status tracks the delivery' },
          { title: 'Receive', description: 'Confirm materials arrived on site', trigger: 'On delivery', outcome: 'Scheduling can start the trade' },
        ]}
      />

      <SOPChecklist
        title="PO Orderer Daily Checklist"
        items={[
          'Open the Purchasing Hub and review the daily briefing and action items',
          'Clear the rough material review queue — confirm or correct low-confidence items',
          'Order stock materials for every job starting within the ordering window',
          'Enter ETAs for online orders and send the PO to the vendor',
          'Check Materials Status for overdue or missing ETAs',
          'Mark received materials so the trade can start',
          'Confirm all items received before closing a material order',
          'Report supplier problems and price changes to purchasing leadership',
        ]}
      />

      <SOPAlert type="warning" title="Never order on a guess">
        Rough material items flagged for review must be confirmed before they reach a purchase order. If a SKU or price is uncertain, check the catalog or ask the consultant rather than ordering an approximation.
      </SOPAlert>
    </div>
  );
}