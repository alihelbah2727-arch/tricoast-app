import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { detectBuildVersion } from '@/hooks/useAppSessionReporter';
import { isPublishedHost } from '@/lib/publishedBuild';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * True when the build this session loaded is older than the build that is live
 * right now. Re-checked periodically and whenever the tab regains focus, so a
 * user who leaves the app open still sees the required refresh.
 */
export default function useRequiredRefresh() {
  const [required, setRequired] = useState(false);

  useEffect(() => {
    const running = detectBuildVersion();
    if (!running) return;
    if (!isPublishedHost(window.location.host)) return;

    let cancelled = false;

    const check = async () => {
      const res = await base44.functions.invoke('getPublishedVersion', {}).catch(() => null);
      const published = res?.data?.version;
      if (cancelled || !published) return;
      setRequired(published !== running);
    };

    check();
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return required;
}