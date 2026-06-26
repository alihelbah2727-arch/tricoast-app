import React from 'react';
import { Clock, Calendar, User, Mail, Phone, Info } from 'lucide-react';

export default function SOPQuickReference({ items }) {
  const iconMap = {
    clock: Clock,
    calendar: Calendar,
    user: User,
    email: Mail,
    phone: Phone,
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-6">
      <h4 className="font-semibold text-slate-800 mb-3 text-sm uppercase tracking-wide">Quick Reference</h4>
      <div className="grid md:grid-cols-2 gap-3">
        {items.map((item, index) => {
          const Icon = iconMap[item.icon] || Info;
          return (
            <div key={index} className="flex items-center gap-2 text-sm">
              <Icon className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="text-slate-700">
                <strong>{item.label}:</strong> {item.value}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}