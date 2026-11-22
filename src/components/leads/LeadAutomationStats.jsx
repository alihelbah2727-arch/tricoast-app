import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Users, Store, Inbox, UserCheck, Copy } from 'lucide-react';
import { findDuplicateGroups } from '@/components/leads/DuplicatesReview';
import { filterIntakeLeads } from '@/lib/leadIntakeScope';

export default function LeadAutomationStats() {
  const { data: users = [] } = useQuery({
    queryKey: ['lead-automation-users'],
    queryFn: () => base44.entities.User.list('role', 500),
  });
  const { data: stores = [] } = useQuery({
    queryKey: ['lead-automation-stores'],
    queryFn: () => base44.entities.StoreCatalog.list('-created_date', 500),
  });
  const { data: leads = [] } = useQuery({
    queryKey: ['lead-automation-leads'],
    queryFn: () => base44.entities.Lead.list('-created_date', 1000),
  });

  const repCount = users.filter(
    (u) => (u.role === 'user' || u.role === 'consultant') && u.email
  ).length;
  const storeCount = stores.length;
  // Match the Lead Intake / Duplicates tabs: only leads the intake itself wrote.
  const parsedLeads = useMemo(() => filterIntakeLeads(leads), [leads]);
  const totalReceived = parsedLeads.length;
  const totalAssigned = parsedLeads.filter((l) => l.assigned_to_email).length;
  const dupGroups = useMemo(() => findDuplicateGroups(parsedLeads), [parsedLeads]);
  const duplicatesCaught = dupGroups.reduce((sum, g) => sum + g.leads.length, 0);

  const cards = [
    { label: 'Reps', value: repCount, icon: Users, tone: 'text-blue-600 bg-blue-50' },
    { label: 'Stores', value: storeCount, icon: Store, tone: 'text-primary bg-orange-50' },
    { label: 'Emails Parsed', value: totalReceived, icon: Inbox, tone: 'text-emerald-600 bg-emerald-50' },
    { label: 'Leads Assigned', value: totalAssigned, icon: UserCheck, tone: 'text-purple-600 bg-purple-50' },
    { label: 'Duplicates Caught', value: duplicatesCaught, icon: Copy, tone: 'text-red-600 bg-red-50' },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-4">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <Card key={c.label} className="flex items-center gap-2.5 p-3 sm:gap-3 sm:p-4">
            <div className={`w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-lg flex items-center justify-center ${c.tone}`}>
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xl font-bold text-foreground leading-none sm:text-2xl">{c.value}</div>
              <div className="text-[11px] text-muted-foreground mt-1 leading-tight sm:text-xs">{c.label}</div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}