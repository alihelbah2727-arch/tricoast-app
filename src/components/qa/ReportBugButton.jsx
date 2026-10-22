import React, { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bug } from 'lucide-react';
import { moduleFromPath, pageLabelFromPath } from '@/lib/qaConfig';
import { useQASettings } from '@/lib/useQASettings';
import { useAuth } from '@/lib/AuthContext';
import QABugFormDialog from '@/components/qa/QABugFormDialog';

/**
 * Header action available on every OS page. Opening it pre-fills the page,
 * module, user role and app version so a bug can be logged in one step.
 */
export default function ReportBugButton() {
  const location = useLocation();
  const { user } = useAuth();
  const qa = useQASettings();
  const [open, setOpen] = useState(false);

  const context = useMemo(
    () => ({
      page_path: location.pathname + location.search,
      page_label: pageLabelFromPath(location.pathname),
      module: moduleFromPath(location.pathname),
      user_role: user?.role || '',
      app_version: qa.appVersion,
      environment: qa.defaultEnvironment,
      release: qa.release,
      reporter_email: (user?.email || '').toLowerCase(),
      reporter_name: user?.full_name || user?.email || '',
      browser_info: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
    }),
    [location.pathname, location.search, user, qa.appVersion, qa.defaultEnvironment, qa.release]
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Report a bug"
        aria-label="Report a bug"
        className="p-1.5 rounded-md text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-all"
      >
        <Bug className="w-4 h-4" />
      </button>
      <QABugFormDialog open={open} onOpenChange={setOpen} context={context} />
    </>
  );
}