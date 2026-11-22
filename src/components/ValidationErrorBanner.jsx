import React from 'react';
import { AlertCircle, X } from 'lucide-react';

export default function ValidationErrorBanner({ errors, onDismiss }) {
  if (!errors || errors.length === 0) return null;

  return (
    <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-4 flex gap-3">
      <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-destructive mb-1">Please fix the following before saving:</p>
        <ul className="list-disc list-inside space-y-0.5">
          {errors.map((err, i) => (
            <li key={i} className="text-sm text-destructive/90">{err}</li>
          ))}
        </ul>
      </div>
      {onDismiss && (
        <button onClick={onDismiss} className="text-destructive/70 hover:text-destructive shrink-0">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}