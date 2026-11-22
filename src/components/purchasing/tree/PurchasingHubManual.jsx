import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BookOpen } from 'lucide-react';

const SECTIONS = [
  {
    title: 'Your Role in Purchasing',
    icon: '📦',
    body: 'You own getting materials ordered and delivered on time for every sold job. Your day-to-day is: confirm vendors, place purchase orders, track ETAs, resolve delivery risks, and clear the purchasing checklist so a job is ready to start.',
    points: [
      'A job is "ready" when its purchasing checklist is fully cleared and materials are lined up.',
      'Archived (P3-verified / Sold Paid in Full) jobs move out of the active tree into the Archived view.',
    ],
  },
  {
    title: 'Summary Metrics (top cards)',
    icon: '📊',
    body: 'Clickable KPIs that filter the whole hub when you tap one.',
    points: [
      'Starting 6 Weeks — jobs starting within the next six weeks (your focus window).',
      'Not Ready — jobs in that window whose purchasing checklist isn\'t cleared.',
      'Overdue Tasks — jobs past their start date that still aren\'t ready.',
      'Pending Approval — purchase orders waiting on approval.',
      'Materials at Risk — jobs where materials haven\'t arrived before the start date.',
      'Deliveries This Week — jobs with a delivery landing in the current week.',
    ],
  },
  {
    title: 'Active / Archived + Show Add-Ons',
    icon: '🗂️',
    body: 'Toggle between the live pipeline (Active) and completed/archived jobs (read-only). "Show add-ons separately" un-nests add-on/AFS quotes from their parent job so you see each one as its own row.',
    points: [
      'By default, add-ons fold under their parent to keep the tree tidy.',
      'Admins see a "Link add-on POs" button to back-fill the parent/child PO link in one click.',
    ],
  },
  {
    title: 'Filters & Search',
    icon: '🔍',
    body: 'Narrow the tree by stage, start week, territory, consultant, project manager, contractor, vendor, readiness, or P1-verified status. Quick views (My Tasks, Urgent, Two Weeks, Waiting Approval, Vendor Missing, Delivery Risk, Overdue, Complete) are one-click filter presets.',
    points: [
      'Search matches quote number, customer name, address, vendor, or PO number.',
    ],
  },
  {
    title: 'The Job Tree',
    icon: '🌳',
    body: 'A hierarchy of Stage → Start Week → Territory → Job. Jobs already past their start date appear as a flat "direct jobs" list under their stage instead of a week bucket. Expand/collapse with the arrows or the Expand/Collapse all buttons.',
    points: [
      'Coloured progress bars show how complete each group is.',
      'Click a job to load it in the workspace on the right.',
      'Badge counts on a stage/week/territory are clickable to drill into that category.',
    ],
  },
  {
    title: 'Workspace (right panel)',
    icon: '🛠️',
    body: 'Detail on the selected job: its purchase orders, line items, purchasing checklist (with override controls for editors), delivery dates, and any add-on children folded underneath.',
    points: [
      'Editors (admin / PO orderer / project manager) can override checklist items directly from the workspace.',
    ],
  },
];

export default function PurchasingHubManual({ open, onOpenChange }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-teal-500/10"><BookOpen className="w-4 h-4 text-teal-600" /></div>
            Purchasing Hub Manual
          </DialogTitle>
        </DialogHeader>
        <div className="overflow-y-auto pr-1 space-y-4">
          <p className="text-sm text-muted-foreground">
            Everything on this hub, explained in plain language. Tap a metric or filter to apply it — this guide just tells you what each piece means.
          </p>
          {SECTIONS.map((s) => (
            <div key={s.title} className="rounded-lg border border-border bg-muted/20 p-3.5">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <span className="text-base">{s.icon}</span> {s.title}
              </h3>
              <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">{s.body}</p>
              {s.points.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {s.points.map((p, i) => (
                    <li key={i} className="text-xs text-muted-foreground flex gap-2">
                      <span className="text-teal-500 mt-0.5 shrink-0">•</span>
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}