import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BookOpen } from 'lucide-react';

const SECTIONS = [
  {
    title: 'Your Role as a Scheduler',
    icon: '🗓️',
    body: 'You own getting sold jobs onto the calendar and keeping trades on track. Your day-to-day is: confirm a job is ready to start, set its delivery and start dates, assign trade contractors, send out scopes of work, and surface anything blocking a start.',
    points: [
      'A job only becomes "ready" once payment 1 is verified, materials have ETAs, and every trade has a contractor.',
      'Your default view is your assigned districts — toggle them with the chips under "Your Districts".',
    ],
  },
  {
    title: 'Summary Metrics (top cards)',
    icon: '📊',
    body: 'Clickable KPIs that filter the whole hub when you tap one.',
    points: [
      'Active — the full sold pipeline in your current view.',
      'Needs Action — jobs that are not yet ready to start.',
      'Ready to Schedule — jobs cleared to go on the calendar. Requires purchasing to have entered an ETA on every online material.',
      'Conflicts — scheduling clashes that need your attention.',
      'Unassigned Trades — jobs missing a contractor on at least one trade.',
      'Starting This Week / Overdue — jobs kicking off (or past due) right now.',
    ],
  },
  {
    title: 'Daily Briefing',
    icon: '🌅',
    body: 'A snapshot of today\'s operational and scheduling activity. Click a KPI to open the related briefing sheet listing the jobs behind it.',
    points: [
      'Use it at the start of your day to triage what changed since yesterday.',
    ],
  },
  {
    title: 'Active / Archived + Show Add-Ons',
    icon: '🗂️',
    body: 'Toggle between the live pipeline (Active) and completed/archived jobs (read-only). "Show add-ons separately" un-nests add-on/AFS quotes from their parent job so you see each one as its own row.',
    points: [
      'By default, add-ons fold under their parent to keep the tree tidy.',
    ],
  },
  {
    title: 'Your Districts',
    icon: '📍',
    body: 'Chips for the districts you\'re responsible for. Click to include/exclude; "Show All" resets to every district. These narrow every list and metric on the hub.',
    points: [],
  },
  {
    title: 'Saved Views',
    icon: '⭐',
    body: 'Save a named snapshot of your current filters, search, and quick view (e.g. "My GTA jobs this week"). Click a saved view to restore it instantly. Any manual filter change deselects the active saved view.',
    points: [],
  },
  {
    title: 'Filters & Search',
    icon: '🔍',
    body: 'Narrow the tree by start week, territory, stage, project manager, consultant, or assigned subcontractor. Search matches quote number, customer name, address, or renovation type.',
    points: [
      'Quick views (Needs Action, Ready to Schedule, Conflicts, Unassigned Trades, Overdue) are one-click filter presets.',
    ],
  },
  {
    title: 'The Job Tree',
    icon: '🌳',
    body: 'A hierarchy of Territory → Start Week → Job. Expand/collapse with the arrows or the Expand/Collapse all buttons in the tree header.',
    points: [
      'Coloured progress bars show how complete each group is.',
      'Click a job to load it in the workspace on the right.',
      'Tick the checkbox on a row to add it to a bulk selection.',
      'Drag a job onto a different start-week node to reassign its start week.',
      'Expand "Trades" under any job to set trade start dates inline.',
      'Badge counts on a territory/week are clickable to drill into that category.',
    ],
  },
  {
    title: 'Workspace (right panel)',
    icon: '🛠️',
    body: 'Tabs to view and act on the selected job — or, with nothing selected, a daily activity overview.',
    points: [
      'Detail — full job status, trade dates, assigned contractors, conflicts, and action buttons (Scope, Schedule, Send Scopes, Full Details, Pin to Compare).',
      'Timeline — milestone view across the project.',
      'Gantt — 28-day bar chart of tasks and trade dates.',
      'Calendar — monthly view of trade start dates.',
      'Pin to Compare keeps a job pinned so the next one you open shows side-by-side.',
    ],
  },
  {
    title: 'Bulk Actions',
    icon: '✅',
    body: 'After selecting one or more jobs (checkboxes in the tree), the bulk bar appears. "Send Scopes to all" queues each selected job\'s scope panel one at a time so you can review and send each.',
    points: [],
  },
  {
    title: 'Scope & Schedule Panels',
    icon: '📤',
    body: 'Opening a scope shows the documents, audit trail, and a "Preview & Send" dialog for sending a trade\'s scope of work to a contractor. The schedule panel lets you set delivery date/time and the job start date (gated on payment verification).',
    points: [
      'Scopes auto-open the preview/send dialog when opened from the "Send Scopes" action for labour trades.',
    ],
  },
];

export default function SchedulingHubManual({ open, onOpenChange }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-teal-500/10"><BookOpen className="w-4 h-4 text-teal-600" /></div>
            Scheduling Hub Manual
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