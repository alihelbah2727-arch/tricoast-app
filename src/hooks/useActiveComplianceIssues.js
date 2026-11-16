import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { inactiveOwnerKeys, isCredentialOwnedByInactive } from '@/lib/inactiveOwners';

/**
 * Active compliance issues only.
 *
 * A subcontractor (or vendor / installer) that has been deactivated keeps its
 * records and its history, but its expired credentials and restricted installers
 * are no longer active payment holds — so every Finance and HR surface that shows
 * "expired credentials" or "restricted installers" uses this hook and they all
 * report the same numbers.
 */
export default function useActiveComplianceIssues() {
  const { data: credentials = [], isLoading } = useQuery({
    queryKey: ['compliance-credentials'],
    queryFn: () => base44.entities.VendorCredential.list(null, 2000).catch(() => []),
  });
  const { data: subcontractors = [] } = useQuery({
    queryKey: ['subcontractors'],
    queryFn: () => base44.entities.Subcontractor.list('name', 500).catch(() => []),
  });
  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => base44.entities.Vendor.list(null, 500).catch(() => []),
  });
  const { data: installers = [] } = useQuery({
    queryKey: ['installers'],
    queryFn: () => base44.entities.Installer.list(null, 2000).catch(() => []),
  });

  const inactiveOwners = useMemo(
    () => inactiveOwnerKeys({ subcontractors, vendors, installers }),
    [subcontractors, vendors, installers],
  );

  const expiredCredentials = useMemo(
    () => credentials.filter(
      (c) => c.status === 'Expired' && !isCredentialOwnedByInactive(c, inactiveOwners),
    ),
    [credentials, inactiveOwners],
  );

  const restrictedInstallers = useMemo(
    () => installers.filter(
      (i) => i.is_restricted === true
        && !inactiveOwners.has(`installer:${i.id}`)
        && !(i.vendor_id && inactiveOwners.has(`vendor:${i.vendor_id}`)),
    ),
    [installers, inactiveOwners],
  );

  return {
    expiredCredentials,
    restrictedInstallers,
    isLoading,
    total: expiredCredentials.length + restrictedInstallers.length,
  };
}