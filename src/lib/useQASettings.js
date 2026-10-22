import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { APP_VERSION } from '@/lib/appVersion';
import { DEFAULT_MODULES } from '@/lib/qaConfig';

/**
 * The QA module's settings record, with every value the UI needs already
 * resolved to a usable default so a missing record never blocks the module.
 */
export function useQASettings() {
  const query = useQuery({
    queryKey: ['qa-settings'],
    queryFn: async () => {
      const page = await base44.entities.QASettings.list('-created_date', 1);
      const items = Array.isArray(page) ? page : page?.items || [];
      return items[0] || null;
    },
    staleTime: 60000,
  });

  const settings = query.data || {};

  return {
    ...query,
    settings,
    record: query.data || null,
    release: settings.release || APP_VERSION,
    appVersion: settings.app_version || APP_VERSION,
    modules: Array.isArray(settings.modules) && settings.modules.length ? settings.modules : DEFAULT_MODULES,
    releases: Array.isArray(settings.releases) && settings.releases.length ? settings.releases : [settings.release || APP_VERSION],
    defaultEnvironment: settings.default_environment || 'Staging',
    itManagerEmails: Array.isArray(settings.it_manager_emails) ? settings.it_manager_emails : [],
  };
}