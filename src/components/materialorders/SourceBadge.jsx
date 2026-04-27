import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';

const SOURCE_STYLES = {
  Stock:  { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400' },
  Online: { bg: 'bg-blue-50',    text: 'text-blue-700',    dot: 'bg-blue-400' },
  'N/A':  { bg: 'bg-slate-100',  text: 'text-slate-600',   dot: 'bg-slate-400' },
};

const OPTIONS = ['Stock', 'Online', 'N/A'];

export default function SourceBadge({ source, itemId }) {
  const current = source || 'N/A';
  const [value, setValue] = useState(current);
  const [saving, setSaving] = useState(false);
  const s = SOURCE_STYLES[value] || SOURCE_STYLES['N/A'];

  const handleChange = async (e) => {
    const next = e.target.value;
    setValue(next);
    setSaving(true);
    await base44.entities.MaterialLineItem.update(itemId, { source: next });
    setSaving(false);
  };

  return (
    <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${s.bg} ${s.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.dot} ${saving ? 'animate-pulse' : ''}`} />
      <select
        value={value}
        onChange={handleChange}
        className={`bg-transparent border-none outline-none cursor-pointer text-xs font-medium ${s.text} pr-1`}
      >
        {OPTIONS.map(o => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
    </div>
  );
}