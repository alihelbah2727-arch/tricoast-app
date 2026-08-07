import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export default function BentoQuickLink({ label, description, icon: Icon, to }) {
  return (
    <Link to={to} className="block h-full">
      <div className="group relative overflow-hidden rounded-2xl bg-neutral-800/80 ring-1 ring-white/5 hover:ring-white/15 hover:bg-neutral-800 transition-all p-3 flex items-center gap-3 cursor-pointer h-full">
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-orange-400 to-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity" />
        <div className="p-2 rounded-xl bg-white/5 ring-1 ring-white/5 shrink-0">
          <Icon className="w-4 h-4 text-white/80" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white truncate">{label}</p>
          <p className="text-[11px] text-white/45 truncate">{description}</p>
        </div>
        <ArrowRight className="w-3.5 h-3.5 text-white/20 group-hover:text-white/60 transition-colors shrink-0" />
      </div>
    </Link>
  );
}