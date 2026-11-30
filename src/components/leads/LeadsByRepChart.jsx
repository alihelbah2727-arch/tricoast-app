import React from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Card } from '@/components/ui/card';
import { Users } from 'lucide-react';
import { firstNameOf } from '@/lib/displayName';

const STATUS_COLORS_MAP = {
  New: '#3b82f6',
  'In Progress': '#f59e0b',
  'On Hold': '#6b7280',
  Pending: '#8b5cf6',
  Lost: '#ef4444',
  Sold: '#10b981',
  'No Opportunity': '#9ca3af',
};

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-border rounded-lg shadow-lg p-3 text-xs">
      <p className="font-semibold mb-1">{label}</p>
      {payload.map(p => (
        <p key={p.dataKey} style={{ color: p.fill }} className="capitalize">
          {p.name}: {p.value}
        </p>
      ))}
    </div>
  );
};

export default function LeadsByRepChart({ leads, salesReps }) {
  const data = salesReps
    .map(rep => {
      const repLeads = leads.filter(l => l.assigned_to_email === rep.email);
      const row = { name: firstNameOf(rep.full_name) || rep.email, total: repLeads.length };
      ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity'].forEach(s => {
        row[s] = repLeads.filter(l => l.status === s).length;
      });
      return row;
    })
    .filter(r => r.total > 0)
    .sort((a, b) => b.total - a.total);

  if (data.length === 0) return null;

  return (
    <Card className="p-5 mb-6">
      <div className="flex items-center gap-2 mb-4">
        <div className="p-2 rounded-lg bg-primary/10">
          <Users className="w-4 h-4 text-primary" />
        </div>
        <div>
          <h3 className="text-sm font-semibold">Leads by Sales Rep</h3>
          <p className="text-xs text-muted-foreground">Distribution across your team</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-3">
          {Object.entries(STATUS_COLORS_MAP).map(([status, color]) => (
            <div key={status} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="w-2 h-2 rounded-sm inline-block" style={{ background: color }} />
              {status}
            </div>
          ))}
        </div>
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} barCategoryGap="30%">
          <XAxis dataKey="name" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={28} />
          <Tooltip content={<CustomTooltip />} />
          {['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity'].map((s, i, arr) => (
            <Bar key={s} dataKey={s} stackId="a" fill={STATUS_COLORS_MAP[s]} radius={i === arr.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
}