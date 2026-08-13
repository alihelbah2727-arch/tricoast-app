import React from 'react';
import { Link } from 'react-router-dom';
import { PackageSearch, ShieldCheck, Truck, ArrowRight } from 'lucide-react';

function Stat({ label, value, sub, icon: Icon, color, to }) {
  const content = (
    <div className={`group relative overflow-hidden rounded-2xl border border-slate-200/70 bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-slate-200/60 hover:border-slate-300 ${to ? 'cursor-pointer' : ''}`}>
      <span className="block h-1 w-10 rounded-full mb-4 bg-gradient-to-r from-amber-400 to-orange-400" />
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider truncate">{label}</p>
          <p className="text-2xl font-bold mt-2 leading-tight tracking-tight text-slate-800 break-words">{value}</p>
          {sub && <p className="text-xs text-slate-400 mt-2 truncate">{sub}</p>}
        </div>
        <div className={`p-2.5 rounded-xl ${color} shrink-0 ring-1 ring-inset ring-white/50`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      {to && <ArrowRight className="w-4 h-4 text-slate-300 absolute bottom-4 right-4 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />}
    </div>
  );
  if (to) return <Link to={to} className="block">{content}</Link>;
  return content;
}

export default function PurchasingKPIs({ materialOrders = [], onlineMaterialItems = [] }) {
  const incompleteOrders = materialOrders.filter(m => m.status === 'Incomplete');
  const pendingApproval = materialOrders.filter(m => m.approval_status === 'pending_approval');
  return (
    <section>
      <div className="flex items-center gap-2 mb-4">
        <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
        <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">At a Glance</h2>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <Stat
          label="Incomplete / Open POs"
          value={incompleteOrders.length}
          sub="Awaiting completion"
          icon={PackageSearch}
          color="bg-amber-100 text-amber-700"
          to="/purchasing"
        />
        <Stat
          label="POs Pending Approval"
          value={pendingApproval.length}
          sub={pendingApproval.length > 0 ? 'Needs finance review' : 'All clear'}
          icon={ShieldCheck}
          color={pendingApproval.length > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}
          to="/purchasing"
        />
        <Stat
          label="Online Materials ETA"
          value={onlineMaterialItems.length}
          sub="Online items awaiting delivery"
          icon={Truck}
          color="bg-teal-100 text-teal-600"
          to="/materials-status"
        />
      </div>
    </section>
  );
}