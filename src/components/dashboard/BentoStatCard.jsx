import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

function BentoRing({ pct = 0, icon: Icon }) {
  const clamped = Math.max(0, Math.min(100, pct));
  const grad = `conic-gradient(from -90deg, #f97316 0deg, #34d399 ${clamped * 3.6}deg, rgba(255,255,255,0.10) ${clamped * 3.6}deg 360deg)`;
  return (
    <div className="relative w-12 h-12 rounded-full shrink-0" style={{ background: grad }}>
      <div className="absolute inset-[3px] rounded-full bg-neutral-800/95 flex items-center justify-center">
        {Icon && <Icon className="w-4 h-4 text-white/90" />}
      </div>
    </div>
  );
}

export default function BentoStatCard({ label, value, sub, icon: Icon, gaugePct, to, onClick }) {
  const interactive = !!(to || onClick);
  const strVal = String(value);
  const valueSizeClass = strVal.length > 11 ? 'text-base' : strVal.length > 8 ? 'text-lg' : 'text-2xl';

  const content = (
    <div className={`group relative overflow-hidden rounded-2xl bg-neutral-800/80 ring-1 ring-white/5 p-4 h-full ${interactive ? 'cursor-pointer hover:bg-neutral-800 transition-colors' : ''}`}>
      <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-orange-400 to-emerald-400" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/55">{label}</p>
          <p className={`mt-2 font-bold text-white leading-none truncate ${valueSizeClass}`}>{value}</p>
          {sub && <p className="mt-2 text-[11px] text-white/45 truncate">{sub}</p>}
        </div>
        {gaugePct !== undefined && gaugePct !== null ? (
          <BentoRing pct={gaugePct} icon={Icon} />
        ) : (
          <div className="p-2 rounded-xl bg-white/5 ring-1 ring-white/5 shrink-0">
            <Icon className="w-4 h-4 text-white/80" />
          </div>
        )}
      </div>
      {interactive && <ArrowRight className="w-3.5 h-3.5 text-white/20 absolute bottom-3 right-3 group-hover:text-white/60 transition-colors" />}
    </div>
  );

  if (to) return <Link to={to} className="block h-full">{content}</Link>;
  if (onClick) return <div onClick={onClick} role="button" className="block h-full">{content}</div>;
  return content;
}