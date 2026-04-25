import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export default function LeadsByRenoTypeChart() {
  const { data: leads = [], isLoading } = useQuery({
    queryKey: ['leads-chart'],
    queryFn: () => base44.entities.Lead.list('-created_date', 500),
  });

  const chartData = useMemo(() => {
    const counts = {};
    leads.forEach(lead => {
      const type = lead.renovation_type || 'Unknown';
      counts[type] = (counts[type] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [leads]);

  if (isLoading || chartData.length === 0) return null;

  return (
    <Card className="p-6 mb-6">
      <h3 className="text-sm font-semibold mb-4">Leads by Renovation Type</h3>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={chartData} margin={{ left: 8, right: 16, bottom: 50 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-30} textAnchor="end" interval={0} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
          <Tooltip />
          <Bar dataKey="value" name="Leads" fill="hsl(var(--chart-3))" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
}