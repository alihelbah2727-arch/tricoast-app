import React from 'react';
import { AlertTriangle } from 'lucide-react';

/**
 * System-wide Read-Only banner — fixed below the top header, shown to all
 * authenticated users while Read-Only Mode is active.
 */
export default function ReadOnlySystemBanner({ state }) {
  if (!state || !state.active) return null;
  return (
    <div className="fixed top-14 left-0 right-0 z-30 bg-amber-100 border-y border-amber-300 text-amber-900 print-hide shadow-sm">
      <div className="px-4 py-2 text-sm font-medium flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
        <span className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" />
          <strong className="font-semibold">READ-ONLY MODE ACTIVE</strong>
        </span>
        <span>All create / update / delete actions are suspended across the system.</span>
        {state.activated_by_name && (
          <span className="opacity-75 text-xs">Enabled by {state.activated_by_name}.</span>
        )}
        {state.reason && <span className="opacity-75 text-xs italic">— "{state.reason}"</span>}
      </div>
    </div>
  );
}