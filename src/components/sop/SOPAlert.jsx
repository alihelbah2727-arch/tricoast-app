import React from 'react';
import { AlertTriangle, Info, CheckCircle, XCircle } from 'lucide-react';

export default function SOPAlert({ type, title, children }) {
  const styles = {
    warning: {
      bg: 'bg-amber-50',
      border: 'border-amber-400',
      icon: AlertTriangle,
      iconColor: 'text-amber-600',
      titleColor: 'text-amber-800',
    },
    error: {
      bg: 'bg-red-50',
      border: 'border-red-400',
      icon: XCircle,
      iconColor: 'text-red-600',
      titleColor: 'text-red-800',
    },
    info: {
      bg: 'bg-blue-50',
      border: 'border-blue-400',
      icon: Info,
      iconColor: 'text-blue-600',
      titleColor: 'text-blue-800',
    },
    success: {
      bg: 'bg-green-50',
      border: 'border-green-400',
      icon: CheckCircle,
      iconColor: 'text-green-600',
      titleColor: 'text-green-800',
    },
  };

  const style = styles[type] || styles.info;
  const Icon = style.icon;

  return (
    <div className={`${style.bg} border-l-4 ${style.border} p-4 rounded mb-4`}>
      <div className="flex items-start gap-3">
        <Icon className={`w-5 h-5 ${style.iconColor} shrink-0 mt-0.5`} />
        <div className="flex-1">
          {title && (
            <p className={`font-semibold ${style.titleColor} mb-1`}>{title}</p>
          )}
          <div className="text-sm text-slate-700">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}