import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Briefcase } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import OverviewSection from '@/components/reporting/OverviewSection';
import ReportDetailsPanel from '@/components/reporting/ReportDetailsPanel';
import HRPortalDetails from '@/components/reporting/HRPortalDetails';
import { collectAllPages } from '@/lib/kpiPaging';

/**
 * Reporting → Overview: an HR Portal card that summarises the workforce and
 * links straight into the HR Portal. Counts mirror the HR Portal's own stats
 * panel so the two can never disagree.
 */
export default function HRPortalCard({ expanded, onToggle }) {
  const navigate = useNavigate();

  // Only the number of active employees is shown here, so the read returns the
  // count instead of the whole staff directory.
  const { data: activeEmployees = 0 } = useQuery({
    queryKey: ['employees', 'active-count'],
    queryFn: () => base44.entities.Employee.count({ status: 'Active' }),
  });
  // The card counts every installer and the expanded panel lists the restricted
  // ones, so the collection is walked page by page rather than read once.
  const { data: installers = [] } = useQuery({
    queryKey: ['installers'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Installer.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });
  const { data: subcontractors = [] } = useQuery({
    queryKey: ['hr-portal-subcontractors'],
    queryFn: () => base44.entities.Subcontractor.list(null, 500),
  });
  const { data: credentials = [] } = useQuery({
    queryKey: ['vendorCredentials'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.VendorCredential.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  const today = new Date();
  const in30Days = new Date();
  in30Days.setDate(today.getDate() + 30);
  const expiringCreds = credentials.filter((c) => {
    if (!c.expiry_date) return false;
    const exp = new Date(c.expiry_date);
    return exp >= today && exp <= in30Days;
  }).length;
  const restrictedInstallers = installers.filter(i => i.is_restricted).length;

  const rows = [
    { label: 'Active employees', value: activeEmployees },
    { label: 'Active installers', value: installers.filter(i => i.is_active && !i.is_restricted).length },
    { label: 'Active subcontractors', value: subcontractors.filter(s => s.is_active !== false && !s.parent_subcontractor_id).length },
    {
      label: 'Credentials expiring (30d)',
      value: expiringCreds,
      tone: expiringCreds > 0 ? 'text-amber-600' : '',
    },
    {
      label: 'Restricted installers',
      value: restrictedInstallers,
      tone: restrictedInstallers > 0 ? 'text-red-600' : '',
    },
  ];

  return (
    <>
      <OverviewSection
        title="HR Portal"
        icon={Briefcase}
        rows={rows}
        action="Open HR Portal"
        onAction={() => navigate('/hr')}
        expanded={expanded}
        onToggle={onToggle}
      />
      {expanded && (
        <div className="col-span-1 md:col-span-2 xl:col-span-3">
          <ReportDetailsPanel
            title="HR Portal"
            openLabel="Open HR Portal"
            onClose={onToggle}
            onOpenFull={() => navigate('/hr')}
          >
            <HRPortalDetails installers={installers} credentials={credentials} />
          </ReportDetailsPanel>
        </div>
      )}
    </>
  );
}