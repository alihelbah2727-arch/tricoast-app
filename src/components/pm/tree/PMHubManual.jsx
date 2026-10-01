import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BookOpen } from 'lucide-react';

const SECTIONS = [
  {
    title: 'Your Role as a Project Manager',
    icon: '🏗️',
    body: 'You own the jobs assigned to you from the moment they\'re sold through to completion. Your day-to-day is: make sure rough materials are approved, the VOC is sent, materials arrive before the start date, payment 2 is collected, and the job progresses to "Complete".',
    points: [
      'A job is "Complete" once it\'s Sold Paid in Full or payment 3 is verified.',
      'Use the scope toggle (Ongoing / Assigned — Not Started / All Projects / Archived) to focus on the right set of jobs.',
    ],
  },
  {
    title: 'Summary Metrics (top cards)',
    icon: '📊',
    body: 'Clickable KPIs that filter the whole hub when you tap one.',
    points: [
      'Ongoing — your active (payment-2-verified) jobs already in motion.',
      'Rough Materials Not Approved — jobs whose rough material list is missing or not yet approved.',
      'VOC Not Sent — jobs where the Verbal Order Confirmation hasn\'t gone out.',
      'ETA Conflicts — jobs where a material ETA lands after the earliest trade start.',
      'Starting This Week — jobs with a trade start in the current week.',
      'Completed — jobs that are fully finished (P3 verified / Sold Paid in Full).',
    ],
  },
  {
    title: 'Scope Toggle',
    icon: '🔀',
    body: 'Four views of your pipeline: Ongoing Jobs (payment-2-verified, already started), Assigned — Not Started (every job on your plate), All Projects (the full sold pipeline), and Archived (read-only completed jobs).',
    points: [
      'Picking a future start-week filter while on "Ongoing Jobs" auto-widens to "Assigned — Not Started" so upcoming jobs actually surface.',
    ],
  },
  {
    title: 'Show Add-Ons Separately',
    icon: '🗂️',
    body: 'By default, add-on / AFS quotes fold under their parent job to keep the tree tidy. Toggle this to surface each add-on as its own standalone row.',
    points: [],
  },
  {
    title: 'Filters & Search',
    icon: '🔍',
    body: 'Narrow the tree by stage, start week, territory, consultant, project manager, or readiness level. Quick views (My Tasks, Urgent, Two Weeks, Rough Not Approved, VOC Not Sent, ETA Conflict, Overdue, Complete) are one-click filter presets.',
    points: [
      'Search matches quote number, customer name, address, or renovation type.',
    ],
  },
  {
    title: 'The Job Tree',
    icon: '🌳',
    body: 'A hierarchy of Stage → Start Week → Territory → Job. Stages run Not Started → Upcoming → Active → Complete. Expand/collapse with the arrows or the Expand/Collapse all buttons in the tree header.',
    points: [
      'Coloured progress bars show how complete each group is.',
      'Click a job to load it in the workspace on the right.',
      'Badge counts on a stage/week/territory are clickable to drill into that category.',
    ],
  },
  {
    title: 'Workspace (right panel)',
    icon: '🛠️',
    body: 'Detail on the selected job: status, trade schedule, rough materials, VOC, materials & ETAs, and any add-on children folded underneath.',
    points: [
      'With no job selected the workspace is empty — pick a job from the tree to load it.',
    ],
  },
];

export default function PMHubManual({ open, onOpenChange }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-teal-500/10"><BookOpen className="w-4 h-4 text-teal-600" /></div>
            Project Manager Hub Manual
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