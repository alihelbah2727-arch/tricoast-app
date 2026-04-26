import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

export function useCompanyLogo() {
  const { data } = useQuery({
    queryKey: ['appSettings', 'company_logo'],
    queryFn: () => base44.entities.AppSettings.filter({ key: 'company_logo' }),
    staleTime: 5 * 60 * 1000,
  });

  return data?.[0]?.value || null;
}