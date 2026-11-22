import React from 'react';
import { AlertTriangle, Route as RouteIcon } from 'lucide-react';

/**
 * Smart-route alerts: surfaces inefficient scheduling — a consultant with
 * back-to-back appointments whose drive between them exceeds the configured
 * max-drive threshold. Shown as a dismissible banner above the map.
 */
export default function RouteAlertsBanner({ alerts, onDismiss }) {
  if (!alerts?.length) return null;
  return (
    <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5">
      <div className="flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-amber-900 flex items-center gap-1.5">
            <RouteIcon className="w-3.5 h-3.5" /> {alerts.length} smart-route alert{alerts.length !== 1 ? 's' : ''}
          </p>
          <ul className="mt-1 space-y-1">
            {alerts.map((a, i) => (
              <li key={i} className="text-xs text-amber-800">{a.message}</li>
            ))}
          </ul>
        </div>
        {onDismiss && (
          <button type="button" onClick={onDismiss} className="text-xs text-amber-700 hover:text-amber-900 underline shrink-0">
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}