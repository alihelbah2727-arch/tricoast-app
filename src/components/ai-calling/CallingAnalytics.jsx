import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, Cell,
} from 'recharts';
import { Loader2, TrendingUp, Clock, Users, Flame } from 'lucide-react';
import { format, parseISO } from 'date-fns';

const OUTCOME_COLORS = {
  'Hot Lead': '#ff765f',
  Qualified: '#27724c',
  Nurture: '#e0a800',
  'Not Qualified': '#d65340',
  'No Answer': '#7c86a2',
  Voicemail: '#6259d9',
  'Callback Requested': '#3b82f6',
  'Do Not Call': '#000000',
  'Wrong Number': '#a855f7',
  'Human Review Required': '#f59e0b',
  Unclassified: '#cbd3ff',
  answered: '#27724c',
  no_answer: '#d65340',
  failed: '#b8452f',
  busy: '#e0a800',
  cancelled: '#7c86a2',
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const heatColor = (rate) => {
  if (rate == null) return '#f1f3fa';
  if (rate === 0) return '#fde8e4';
  const t = Math.min(1, rate / 100);
  const r = Math.round(255 - (255 - 39) * t);
  const g = Math.round(248 - (248 - 114) * t);
  const b = Math.round(240 - (240 - 76) * t);
  return `rgb(${r}, ${g}, ${b})`;
};

export default function CallingAnalytics({ filters }) {
  const [range, setRange] = useState('14');
  const dateFrom = new Date(Date.now() - Number(range) * 86400000).toISOString();

  const { data, isLoading } = useQuery({
    queryKey: ['aiCallingAnalytics', { ...filters, range }],
    queryFn: () => base44.functions.invoke('getAICallingAnalytics', { ...filters, date_from: dateFrom }),
    staleTime: 60_000,
  });
  const a = data?.data || data || {};

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-[#7c86a2]">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading analytics…
      </div>
    );
  }

  const volume = a.volume_by_day || [];
  const outcomes = a.outcome_mix || [];
  const heat = a.heatmap || [];
  const leaders = a.consultant_leaderboard || [];

  const heatMap = new Map(heat.map((h) => [`${h.hour}-${h.day}`, h]));
  const bestCell = heat.filter((h) => h.rate != null).sort((x, y) => (y.rate || 0) - (x.rate || 0))[0];

  return (
    <div className="space-y-5">
      {/* Range toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-[#17235e]">
          <TrendingUp className="w-4 h-4" />
          <span className="text-[14px] font-semibold">Analytics</span>
          <span className="text-[11px] text-[#7c86a2]">· {a.total_calls || 0} calls in range</span>
        </div>
        <div className="flex gap-1 p-[3px] bg-[#f2f4fb] rounded-[9px]">
          {['7', '14', '30'].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-2.5 py-1 rounded-[7px] text-[11px] font-semibold transition-all ${
                range === r ? 'bg-[#6259d9] text-white shadow' : 'text-[#727d9d] hover:text-[#17235e]'
              }`}
            >
              {r}d
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Call volume trend */}
        <div className="border border-[#e0e5f4] rounded-[16px] bg-white p-4 shadow-[0_7px_20px_rgba(46,59,123,0.07)]">
          <h3 className="text-[12px] font-semibold text-[#17235e] mb-3 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-[#6259d9]" /> Call Volume Trend
          </h3>
          {volume.length === 0 ? (
            <Empty label="No call history in this range." />
          ) : (
            <ResponsiveContainer width="100%" height={180}>
              <AreaChart data={volume} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="gCalls" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6259d9" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#6259d9" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gQual" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#27724c" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#27724c" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef1f8" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(d) => format(parseISO(d), 'MMM d')} tick={{ fontSize: 9, fill: '#7c86a2' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: '#7c86a2' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  labelFormatter={(d) => format(parseISO(String(d)), 'EEE, MMM d, yyyy')}
                  contentStyle={{ fontSize: 11, borderRadius: 10, border: '1px solid #e0e5f4' }}
                />
                <Area type="monotone" dataKey="calls" stroke="#6259d9" strokeWidth={2} fill="url(#gCalls)" name="Calls" />
                <Area type="monotone" dataKey="answered" stroke="#3b82f6" strokeWidth={1.5} fillOpacity={0} name="Answered" />
                <Area type="monotone" dataKey="qualified" stroke="#27724c" strokeWidth={1.5} fill="url(#gQual)" name="Qualified" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Outcome mix */}
        <div className="border border-[#e0e5f4] rounded-[16px] bg-white p-4 shadow-[0_7px_20px_rgba(46,59,123,0.07)]">
          <h3 className="text-[12px] font-semibold text-[#17235e] mb-3 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#6259d9]" /> Outcome Mix
          </h3>
          {outcomes.length === 0 ? (
            <Empty label="No outcomes recorded yet." />
          ) : (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={outcomes} layout="vertical" margin={{ top: 0, right: 20, left: 20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef1f8" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 9, fill: '#7c86a2' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="outcome" tick={{ fontSize: 9, fill: '#727d9d' }} axisLine={false} tickLine={false} width={110} />
                <Tooltip contentStyle={{ fontSize: 11, borderRadius: 10, border: '1px solid #e0e5f4' }} cursor={{ fill: '#f7f8ff' }} />
                <Bar dataKey="count" radius={[0, 5, 5, 0]}>
                  {outcomes.map((o, i) => (
                    <Cell key={i} fill={OUTCOME_COLORS[o.outcome] || '#cbd3ff'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Best calling time heatmap */}
      <div className="border border-[#e0e5f4] rounded-[16px] bg-white p-4 shadow-[0_7px_20px_rgba(46,59,123,0.07)]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[12px] font-semibold text-[#17235e] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#6259d9]" /> Best Calling Time (answer rate by hour × day)
          </h3>
          {bestCell && (
            <span className="text-[11px] text-[#27724c] font-semibold flex items-center gap-1">
              <Flame className="w-3 h-3 text-[#ff765f]" /> Best: {bestCell.day_name} {bestCell.hour}:00 · {bestCell.rate}%
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[640px]">
            {/* Header row */}
            <div className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-[3px] mb-[3px]">
              <div />
              {Array.from({ length: 24 }, (_, h) => (
                <div key={h} className="text-center text-[8px] text-[#9aa4c2] font-medium">{h}</div>
              ))}
            </div>
            {DAYS.map((dayName, wd) => (
              <div key={wd} className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-[3px] mb-[3px]">
                <div className="text-[9px] text-[#727d9d] font-semibold flex items-center">{dayName}</div>
                {Array.from({ length: 24 }, (_, h) => {
                  const cell = heatMap.get(`${h}-${wd}`);
                  const rate = cell ? cell.rate : null;
                  const calls = (cell && cell.calls) || 0;
                  const answered = (cell && cell.answered) || 0;
                  return (
                    <div
                      key={h}
                      title={rate != null ? `${dayName} ${h}:00 — ${rate}% answer (${answered}/${calls})` : calls ? `${dayName} ${h}:00 — ${calls} call(s), not enough data` : `${dayName} ${h}:00 — no calls`}
                      className="h-[18px] rounded-[3px] flex items-center justify-center text-[7px] font-bold text-[#1a3a1a] transition-all hover:ring-1 hover:ring-[#6259d9]"
                      style={{ background: heatColor(rate) }}
                    >
                      {rate != null && calls >= 5 ? `${rate}` : ''}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 mt-2 text-[9px] text-[#9aa4c2]">
          <span>Low</span>
          <div className="h-[8px] w-24 rounded-full" style={{ background: 'linear-gradient(90deg,#f1f3fa,#fde8e4,#a7e8a0,#27724c)' }} />
          <span>High answer rate</span>
          <span className="ml-3">· Cells with fewer than 3 calls show as blank (not enough data)</span>
        </div>
      </div>

      {/* Consultant leaderboard */}
      <div className="border border-[#e0e5f4] rounded-[16px] bg-white shadow-[0_7px_20px_rgba(46,59,123,0.07)] overflow-hidden">
        <h3 className="text-[12px] font-semibold text-[#17235e] px-4 pt-4 pb-3 flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-[#6259d9]" /> Consultant Leaderboard
        </h3>
        {leaders.length === 0 ? (
          <Empty label="No consultant activity yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="bg-[#f2f4fb] text-[#707b9a] text-left text-[9px] font-bold whitespace-nowrap">
                  {['Consultant', 'Calls', 'Answered', 'Qualified', 'Qual. Rate', 'Booked', 'Book Rate'].map((h) => (
                    <th key={h} className="px-3 py-2">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf0f7]">
                {leaders.map((l, i) => (
                  <tr key={l.email} className={`hover:bg-[#f7f8ff] ${i === 0 ? 'bg-[#fff8e1]' : ''}`}>
                    <td className="px-3 py-2 font-semibold text-[#17235e] whitespace-nowrap">
                      {i === 0 && <span className="mr-1">🏆</span>}{l.name}
                    </td>
                    <td className="px-3 py-2">{l.calls}</td>
                    <td className="px-3 py-2">{l.answered}</td>
                    <td className="px-3 py-2 font-semibold text-[#27724c]">{l.qualified}</td>
                    <td className="px-3 py-2">{l.qual_rate}%</td>
                    <td className="px-3 py-2">{l.booked}</td>
                    <td className="px-3 py-2">{l.book_rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function Empty({ label }) {
  return (
    <div className="flex items-center justify-center h-[180px] text-[11px] text-[#9aa4c2]">{label}</div>
  );
}