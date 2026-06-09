import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { TrendingUp, AlertCircle } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { format, parseISO, startOfMonth } from 'date-fns';

// Thresholds matching QuoteEngagementDashboard
const HOT_THRESHOLD = 120;   // > 2 minutes
const WARM_THRESHOLD = 30;   // 30s – 2 min

function classifyTemp(totalSeconds) {
  if (totalSeconds >= HOT_THRESHOLD) return 'hot';
  if (totalSeconds >= WARM_THRESHOLD) return 'warm';
  return 'cold';
}

const TEMP_COLORS = {
  hot: '#ef4444',
  warm: '#f59e0b',
  cold: '#94a3b8',
};

const TEMP_LABELS = { hot: 'Hot', warm: 'Warm', cold: 'Cold' };

export default function LeadConversionByTemperatureChart({ leads }) {
  // Fetch all quote views to determine engagement temperature
  const { data: quoteViews = [] } = useQuery({
    queryKey: ['quote-views-for-conversion'],
    queryFn: () => base44.entities.QuoteView.list('-created_date', 2000),
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['quotes-for-conversion'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 1000),
  });

  const chartData = useMemo(() => {
    // Build a map: quote_id → total view time (seconds)
    const viewTimeByQuote = {};
    quoteViews.forEach(v => {
      if (!v.quote_id) return;
      viewTimeByQuote[v.quote_id] = (viewTimeByQuote[v.quote_id] || 0) + (v.duration_seconds || 0);
    });

    // Build quote map: lead_id → quote
    const quoteByLead = {};
    quotes.forEach(q => {
      if (q.lead_id) quoteByLead[q.lead_id] = q;
    });

    // For each sold lead, determine month + temperature
    const monthMap = {};

    leads.forEach(lead => {
      if (lead.status !== 'Sold') return;

      // Determine the month from site_visit_date or date_lead_captured
      const dateStr = lead.site_visit_date || lead.date_lead_captured || lead.created_date;
      if (!dateStr) return;

      const month = format(startOfMonth(parseISO(dateStr.substring(0, 10))), 'MMM yyyy');

      // Determine temperature via quote view time
      const linkedQuote = quoteByLead[lead.id];
      const viewTime = linkedQuote ? (viewTimeByQuote[linkedQuote.id] || 0) : 0;
      const temp = classifyTemp(viewTime);

      if (!monthMap[month]) {
        monthMap[month] = { month, hot: 0, warm: 0, cold: 0, _date: dateStr };
      }
      monthMap[month][temp]++;
    });

    // Sort chronologically
    return Object.values(monthMap).sort((a, b) => new Date(a._date) - new Date(b._date));
  }, [leads, quoteViews, quotes]);

  const hasData = chartData.length > 0;

  return (
    <Card className="overflow-hidden">
      <div className="px-5 py-4 border-b flex items-center gap-2">
        <div className="p-1.5 rounded-lg bg-emerald-100">
          <TrendingUp className="w-4 h-4 text-emerald-600" />
        </div>
        <div>
          <h2 className="font-semibold text-sm">Lead Conversion by Engagement Temperature</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Sold leads per month, grouped by how engaged the customer was</p>
        </div>
      </div>
      <div className="p-5">
        {!hasData ? (
          <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
            <AlertCircle className="w-10 h-10 mb-2 opacity-30" />
            <p className="text-sm">No sold leads to display yet</p>
          </div>
        ) : (
          <>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={chartData} barCategoryGap="30%">
                <XAxis dataKey="month" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={24} />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const total = payload.reduce((s, p) => s + (p.value || 0), 0);
                    return (
                      <div className="bg-card border rounded-lg shadow-lg p-3 text-xs">
                        <p className="font-semibold mb-2">{label}</p>
                        {payload.map(p => (
                          <p key={p.name} style={{ color: p.fill }}>
                            {TEMP_LABELS[p.name]}: <span className="font-medium">{p.value}</span>
                          </p>
                        ))}
                        <p className="text-muted-foreground mt-1 border-t pt-1">Total: {total}</p>
                      </div>
                    );
                  }}
                />
                <Legend
                  iconType="square"
                  iconSize={8}
                  formatter={(value) => (
                    <span className="text-xs capitalize">{TEMP_LABELS[value]}</span>
                  )}
                />
                <Bar dataKey="hot" stackId="a" fill={TEMP_COLORS.hot} radius={[0, 0, 0, 0]} />
                <Bar dataKey="warm" stackId="a" fill={TEMP_COLORS.warm} radius={[0, 0, 0, 0]} />
                <Bar dataKey="cold" stackId="a" fill={TEMP_COLORS.cold} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <div className="flex gap-6 mt-3 flex-wrap justify-center">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: TEMP_COLORS.hot }} />
                Hot (&gt; 2 min view time)
              </span>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: TEMP_COLORS.warm }} />
                Warm (30s – 2 min)
              </span>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: TEMP_COLORS.cold }} />
                Cold (&lt; 30s or no view)
              </span>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}