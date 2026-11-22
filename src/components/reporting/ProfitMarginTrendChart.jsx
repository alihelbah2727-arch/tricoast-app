import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { formatCurrency } from '@/lib/reportingCurrency';

export default function ProfitMarginTrendChart({ soldQuotes, scopeCostMap = {}, reportMap = {} }) {
  const [groupBy, setGroupBy] = React.useState('month'); // 'month' or 'rep'

  const chartData = useMemo(() => {
    const now = new Date();
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

    // Filter quotes from last 6 months
    const recentQuotes = soldQuotes.filter(q => {
      if (!q.quote_date) return false;
      const quoteDate = new Date(q.quote_date);
      return quoteDate >= sixMonthsAgo;
    });

    if (groupBy === 'month') {
      // Group by month
      const monthMap = {};
      
      recentQuotes.forEach(q => {
        const date = new Date(q.quote_date);
        const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        const monthLabel = date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
        
        if (!monthMap[monthKey]) {
          monthMap[monthKey] = { 
            month: monthLabel, 
            quotes: 0, 
            totalRevenue: 0, 
            totalProfit: 0, 
            avgProfitMargin: 0 
          };
        }
        
        const sc = scopeCostMap?.[q.id] || {};
        const scopeTotal = sc.total || (sc.Labour || 0) + (sc.Plumbing || 0) + (sc.Electrical || 0) + (sc.HVAC || 0);
        const material = q.material_total || 0;
        const totalCosts = scopeTotal + material;
        const hdFee = (q.subtotal || 0) * 0.12;
        const additionalHdFee = (q.subtotal || 0) * 0.0125;
        const profit = (q.subtotal || 0) - totalCosts - hdFee - additionalHdFee;
        
        if (!monthMap[monthKey]) return; // Safety check
        
        monthMap[monthKey].quotes += 1;
        monthMap[monthKey].totalRevenue += q.subtotal || 0;
        monthMap[monthKey].totalProfit += profit;
      });

      // Calculate average profit margin for each month
      const result = Object.values(monthMap).map(m => ({
        ...m,
        avgProfitMargin: m.totalRevenue > 0 ? ((m.totalProfit / m.totalRevenue) * 100).toFixed(1) : 0
      }));

      // Sort by month
      result.sort((a, b) => {
        const aDate = new Date(a.month + ' 01');
        const bDate = new Date(b.month + ' 01');
        return aDate - bDate;
      });

      return result;
    } else {
      // Group by sales rep
      const repMap = {};
      
      recentQuotes.forEach(q => {
        const rep = q.sales_rep_name || 'Unknown';
        
        if (!repMap[rep]) {
          repMap[rep] = { 
            rep, 
            quotes: 0, 
            totalRevenue: 0, 
            totalProfit: 0 
          };
        }
        
        const sc = scopeCostMap?.[q.id] || {};
        const scopeTotal = sc.total || (sc.Labour || 0) + (sc.Plumbing || 0) + (sc.Electrical || 0) + (sc.HVAC || 0);
        const material = q.material_total || 0;
        const totalCosts = scopeTotal + material;
        const hdFee = (q.subtotal || 0) * 0.12;
        const additionalHdFee = (q.subtotal || 0) * 0.0125;
        const profit = (q.subtotal || 0) - totalCosts - hdFee - additionalHdFee;
        
        if (!repMap[rep]) return; // Safety check
        
        repMap[rep].quotes += 1;
        repMap[rep].totalRevenue += q.subtotal || 0;
        repMap[rep].totalProfit += profit;
      });

      // Calculate average profit margin for each rep
      const result = Object.values(repMap).map(r => ({
        ...r,
        avgProfitMargin: r.totalRevenue > 0 ? ((r.totalProfit / r.totalRevenue) * 100).toFixed(1) : 0
      }));

      // Sort by profit margin
      result.sort((a, b) => parseFloat(b.avgProfitMargin) - parseFloat(a.avgProfitMargin));

      return result;
    }
  }, [soldQuotes, scopeCostMap, groupBy]);

  const avgMargin = useMemo(() => {
    if (chartData.length === 0) return '0.0';
    const total = chartData.reduce((sum, d) => sum + parseFloat(d.avgProfitMargin), 0);
    return (total / chartData.length).toFixed(1);
  }, [chartData]);

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold">Profit Margin Trend (Last 6 Months)</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Avg: {avgMargin}%</p>
        </div>
        <Select value={groupBy} onValueChange={setGroupBy}>
          <SelectTrigger className="h-8 text-sm w-40">
            <SelectValue placeholder="Group by..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="month">By Month</SelectItem>
            <SelectItem value="rep">By Sales Rep</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={chartData} margin={{ left: 8, right: 16, top: 8, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis 
            dataKey={groupBy === 'month' ? 'month' : 'rep'} 
            tick={{ fontSize: 11 }} 
            angle={groupBy === 'rep' ? -25 : 0}
            textAnchor={groupBy === 'rep' ? 'end' : 'middle'}
            height={groupBy === 'rep' ? 60 : undefined}
          />
          <YAxis 
            tickFormatter={v => `${v}%`} 
            tick={{ fontSize: 11 }} 
            label={{ value: 'Profit Margin %', angle: -90, position: 'insideLeft', fontSize: 11 }}
          />
          <Tooltip 
            formatter={(value, name) => {
              if (name === 'Profit Margin') return [`${value}%`, name];
              if (name === 'Revenue') return [formatCurrency(value), name];
              return [value, name];
            }}
            labelFormatter={(label) => `Period: ${label}`}
          />
          <Legend />
          <Line 
            type="monotone" 
            dataKey="avgProfitMargin" 
            name="Profit Margin" 
            stroke="hsl(var(--primary))" 
            strokeWidth={2}
            dot={{ r: 4, fill: 'hsl(var(--primary))' }}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </Card>
  );
}