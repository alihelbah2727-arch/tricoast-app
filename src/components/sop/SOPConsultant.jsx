import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SOPChecklist, SOPWorkflowDiagram, SOPVideoTutorial, SOPDownloadableTemplate, SOPAlert, SOPQuickReference } from '@/components/sop/SOPComponents';

export default function SOPConsultant() {
  return (
    <div>
      <SOPQuickReference items={[
        { icon: 'clock', label: 'Daily Time Commitment', value: '6-8 hours' },
        { icon: 'email', label: 'Key Email', value: 'Your Outlook account' },
        { icon: 'user', label: 'Reports To', value: 'Sales Manager' },
        { icon: 'calendar', label: 'Peak Hours', value: '9 AM - 6 PM (client calls)' },
      ]} />

      <div className="grid md:grid-cols-2 gap-6 mb-6">
        <Card>
          <CardHeader><CardTitle>Role Overview</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-slate-600 mb-4">
              Handles lead-to-quote conversion, customer communication, site visits, quote preparation, and contract signing. Primary revenue-generating role.
            </p>
            <h4 className="text-sm font-semibold text-slate-700 mb-2">Access Permissions</h4>
            <ul className="text-xs text-slate-600 space-y-1 mb-3">
              <li>✅ Dashboard, Sales, Leads (own), Customers (own)</li>
              <li>✅ Quote Builder, Quote Preview, Contract signing</li>
              <li>✅ Escalations, Warranties, Template Library, Support</li>
              <li>❌ Finance, Admin, Users, Approvals, Operations, Scheduling</li>
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Daily Priorities</CardTitle></CardHeader>
          <CardContent>
            <ol className="text-sm text-slate-700 space-y-2 list-decimal list-inside">
              <li>Check notification bell for custom item approvals</li>
              <li>Update all touched leads (prevent stale alerts)</li>
              <li>Follow up on quotes in "Sent" status</li>
              <li>Complete material lists on Sold quotes</li>
              <li>Upload drawings/photos for compliance</li>
            </ol>
          </CardContent>
        </Card>
      </div>

      <SOPWorkflowDiagram
        title="Core Workflow: Lead → Quote → Sold"
        steps={[
          { title: 'Receive Lead', description: 'Leads arrive via email parsing or manual creation', trigger: 'Daily', outcome: 'Lead record created' },
          { title: 'Contact Customer', description: 'Log all calls/emails via "Log Call" button', trigger: 'Within 24 hours', outcome: 'Lead status = "In Progress"' },
          { title: 'Schedule Site Visit', description: 'Set Site Visit Date, then click Create Quote in the lead details', trigger: 'After initial contact', outcome: 'Quote created in "Pending" with lead details' },
          { title: 'Build Quote', description: 'Add service/material line items from catalog', trigger: 'After site visit', outcome: 'Quote ready to send' },
          { title: 'Upload Documentation', description: 'Upload at least one Drawing OR Photo', trigger: 'Before sending', outcome: 'Documentation = "Complete"' },
          { title: 'Send to Customer', description: 'Use "Send PDF Link" via Outlook', trigger: 'When complete', outcome: 'Quote status = "Sent"' },
          { title: 'Customer Signs', description: 'Use "Send Contract Link" or in-app signing', trigger: 'Customer approval', outcome: 'Quote status = "Sold"' },
          { title: 'Complete Materials', description: 'Fill all material details (name, SKU, price)', trigger: 'After sale', outcome: 'Triggers scheduling' },
        ]}
      />

      <SOPChecklist
        title="Daily Consultant Checklist"
        items={[
          'Check notification bell for custom item approvals/rejections',
          'Update all leads touched yesterday (prevent stale alerts)',
          'Follow up on quotes in "Sent" status (older than 3 days)',
          'Complete material lists for any Sold quotes from yesterday',
          'Upload drawings/photos for all active quotes',
          'Review weekly summary email (Mondays only)',
          'Connect Outlook account if not already connected',
          'Log all customer calls and emails in lead conversation thread',
        ]}
        downloadable
        templateName="consultant-daily-checklist"
      />

      <SOPDownloadableTemplate
        title="Consultant Templates"
        description="Downloadable templates for common tasks"
        templates={[
          {
            name: 'Site Visit Checklist',
            description: 'What to measure and document during site visits',
            filename: 'site-visit-checklist.txt',
            content: 'SITE VISIT CHECKLIST\n\nPRE-VISIT:\n[ ] Review lead details\n[ ] Confirm appointment\n[ ] Prepare tools\n\nON-SITE:\n[ ] Measure room dimensions\n[ ] Document doors/windows\n[ ] Note plumbing locations\n[ ] Photograph all angles\n\nNEXT STEPS:\n[ ] Build quote within 24 hours\n[ ] Send quote within 48 hours',
          },
          {
            name: 'Quote Building Guide',
            description: 'Best practices for accurate quotes',
            filename: 'quote-building-guide.txt',
            content: 'QUOTE BUILDING BEST PRACTICES\n\n1. Use catalog items when possible\n2. Fill ALL material fields\n3. Upload attachments\n4. Set custom items to "Pending"\n5. Verify totals before sending',
          },
        ]}
      />

      <SOPVideoTutorial
        title="Quote Builder Masterclass"
        description="Complete guide to building accurate quotes"
        videoUrl="https://www.loom.com/share/tricoast-quote-builder"
        duration="15 min"
      />

      <SOPAlert type="warning" title="Critical Reminders">
        <ul className="list-disc list-inside space-y-1 text-sm">
          <li>Do NOT mark quote as Sold without both signatures</li>
          <li>Do NOT skip uploading drawings/photos — required for commission</li>
          <li>Do NOT leave leads in "New" status {'>'}5 days</li>
          <li>Do NOT leave leads untouched {'>'}3 days</li>
          <li>Complete ALL material fields on Sold quotes</li>
        </ul>
      </SOPAlert>
    </div>
  );
}