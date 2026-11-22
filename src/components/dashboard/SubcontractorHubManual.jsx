import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BookOpen } from 'lucide-react';

const SECTIONS = [
  {
    title: 'Your Role as a Subcontractor',
    icon: '👷',
    body: 'This is your home screen. It shows the jobs Tri Coast has assigned to you, the tasks coming up, and anything that needs your attention — like accepting a job or updating a task status.',
    points: [
      'You only see jobs where you\'re the assigned contractor on a trade, or a task/scope line item is assigned to you.',
      'Tap "My Work" in Quick Links to open the full job workspace with tasks, materials, and photos.',
    ],
  },
  {
    title: 'Welcome Banner',
    icon: '👋',
    body: 'A summary of how many active jobs you have and how many are still waiting for you to accept them.',
    points: [],
  },
  {
    title: 'My Jobs at a Glance (KPI cards)',
    icon: '📊',
    body: 'Five quick stats, each tappable to filter the My Work list below.',
    points: [
      'Upcoming Jobs — assigned work that hasn\'t started yet.',
      'Active Jobs — accepted jobs still in progress.',
      'Pending Acceptance — jobs you haven\'t accepted yet. Tap to review and accept.',
      'Completed Jobs — jobs where every assigned task is done.',
      'Scope Changed — jobs whose scope was updated after the sale, or that have a new AFS change order. Check the current scope before starting.',
    ],
  },
  {
    title: 'AI Briefing',
    icon: '🤖',
    body: 'A short, auto-generated summary of what needs your attention today — pending acceptances, overdue tasks, and materials still to arrive.',
    points: [],
  },
  {
    title: 'Overdue Alert',
    icon: '⚠️',
    body: 'When you have tasks past their start date that aren\'t marked complete, an amber banner appears here. Review them in My Work and update the status.',
    points: [],
  },
  {
    title: 'Upcoming Schedule',
    icon: '📅',
    body: 'Your next six tasks in date order, with the trade, customer, and site address. Tap any row to open it in My Work.',
    points: [
      'Status pills show whether a task is To Do, In Progress, or Delayed.',
    ],
  },
  {
    title: 'Quick Links',
    icon: '🔗',
    body: 'Shortcuts to the three places you\'ll use most.',
    points: [
      'My Work — full job workspace: tasks, materials, rough materials, photos, and work logs.',
      'Messages — job discussions and mentions from the Tri Coast team.',
      'My Profile — your contact info and compliance documents (insurance, WSIB, licences).',
    ],
  },
];

export default function SubcontractorHubManual({ open, onOpenChange }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-teal-500/10"><BookOpen className="w-4 h-4 text-teal-600" /></div>
            Subcontractor Dashboard Manual
          </DialogTitle>
        </DialogHeader>
        <div className="overflow-y-auto pr-1 space-y-4">
          <p className="text-sm text-muted-foreground">
            Everything on this page, explained in plain language. This guide just tells you what each piece means.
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