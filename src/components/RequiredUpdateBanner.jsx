import React from 'react';
import { RefreshCw } from 'lucide-react';
import useRequiredRefresh from '@/hooks/useRequiredRefresh';

/**
 * Persistent required-refresh bar. Shown only when a newer build has been
 * published than the one this session is running. Not dismissible — refreshing
 * is the only way to clear it, which is also how the session records the new
 * build. Sits in normal flow directly under the fixed top navigation and sticks
 * there while the page scrolls, so it never covers page content.
 */
export default function RequiredUpdateBanner({ offsetTop = 56 }) {
  const required = useRequiredRefresh();
  if (!required) return null;

  return (
    <div
      role="status"
      className="print-hide sticky z-30 bg-primary text-primary-foreground shadow-[0_4px_16px_rgba(0,0,0,0.12)]"
      style={{ top: `${offsetTop}px` }}
    >
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <RefreshCw className="w-4 h-4" />
          An update is required
        </span>
        <span className="text-sm opacity-90">
          A newer version of Tri Coast OS is available. Refresh to keep working on the latest version.
        </span>
        <button
          onClick={() => window.location.reload()}
          className="px-3 py-1 rounded-md bg-white text-primary text-sm font-semibold hover:bg-white/90 transition-colors"
        >
          Refresh
        </button>
      </div>
    </div>
  );
}