import React from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Shown in place of a blank panel when a read could not be completed — most
 * often because the platform was rate limiting that minute. It says so plainly
 * and offers a retry, so an empty screen is never mistaken for missing data.
 */
export default function DataLoadErrorNotice({
  title = "This data could not be refreshed",
  message,
  onRetry,
  retrying = false,
  className = '',
}) {
  return (
    <div
      className={`flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-amber-900 ${className}`}
    >
      <AlertTriangle className="w-4 h-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-amber-800">
          {message || 'The system was momentarily busy, so this may be incomplete. Nothing was changed — try again.'}
        </p>
      </div>
      {onRetry && (
        <Button
          size="sm"
          variant="outline"
          onClick={onRetry}
          disabled={retrying}
          className="gap-1.5 border-amber-400 bg-white text-amber-900 hover:bg-amber-100"
        >
          {retrying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          {retrying ? 'Retrying…' : 'Try again'}
        </Button>
      )}
    </div>
  );
}