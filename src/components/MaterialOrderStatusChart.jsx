import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Package } from 'lucide-react';

const STATUS_COLORS = {
  Draft: '#94a3b8',
  Pending: '#f59e0b',
  Ordered: '#3b82f6',
  Delivered: '#10b981',
  Cancelled: '#ef4444',
};

export default function MaterialOrderStatusChart() {
  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['materialOrdersStatus'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
  });

  if (isLoading) return null;
  if (orders.length === 0) return null;

  const counts = orders.reduce((acc, o) => {
    const s = o.status || 'Draft';
    acc[s] = (acc[s] || 0) + 1;
    return acc;
  }, {});

  const chartData = Object.entries(counts).map(([name, value]) => ({ name, value }));

  return (
    <Card className="p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="p-2 rounded-lg bg-blue-500/10">
          <Package className="w-4 h-4 text-blue-600" />
        </div>
        <div>
          <h3 className="text-sm font-semibold">Material Orders by Status</h3>
          <p className="text-xs text-muted-foreground">{orders.length} total orders</p>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row items-center gap-6">
        <ResponsiveContainer width="100%" height={200}>
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              innerRadius={55}
              outerRadius={85}
              paddingAngle={3}
              dataKey="value"
            >
              {chartData.map((entry) => (
                <Cell key={entry.name} fill={STATUS_COLORS[entry.name] || '#94a3b8'} />
              ))}
            </Pie>
            <Tooltip formatter={(value, name) => [value, name]} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
        <div className="flex flex-col gap-2 min-w-[140px]">
          {chartData.map(({ name, value }) => (
            <div key={name} className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: STATUS_COLORS[name] || '#94a3b8' }} />
                <span className="text-sm text-muted-foreground">{name}</span>
              </div>
              <span className="text-sm font-semibold">{value}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}