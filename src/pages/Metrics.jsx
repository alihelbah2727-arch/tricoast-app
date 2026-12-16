// New UI: the Metrics page. Its front is one card per metric (the same cards as the dashboard);
// each card opens that metric's own section at /metrics/<section>: revenue, leads, quotes, jobs,
// finishes, payments, commission. The section itself is components/metrics/MetricSection.
import React, { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { fetchCompleteRecords } from '@/lib/kpiFetch';
import { useOpsMetrics, opsGroupsFor } from '@/lib/useOpsMetrics';
import MetricCards, { METRIC_SECTIONS } from '@/components/metrics/MetricCards';
import MetricSection, { metricScopeWords } from '@/components/metrics/MetricSection';
import { useManagerScope } from '@/lib/managerRegions';

export default function Metrics() {
  const { user } = useAuth();
  const { section: sectionParam } = useParams();
  const section = METRIC_SECTIONS.some(([id]) => id === sectionParam) ? sectionParam : null;
  const title = METRIC_SECTIONS.find(([id]) => id === section)?.[1];
  const regionScope = useManagerScope(user);
  const scope = metricScopeWords(user, regionScope);
  // only the sections this role has: a button for a section the person cannot see is a dead end
  const g = opsGroupsFor(user?.role);
  const allowed = { revenue: true, leads: true, quotes: g.quotes, jobs: g.jobs, finishes: g.jobs, payments: g.money, commission: g.money };

  return (
    <div className="exec-shell -mx-4 -mt-4 min-h-screen px-4 pb-12 pt-8 sm:-mx-6 sm:-mt-6 sm:px-8 lg:-mx-8 lg:-mt-8 lg:px-12">
      <div className="mb-5 border-b border-[#e7dfd1] pb-4">
        {title && <Link to="/metrics" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#b8481d] hover:underline"><ArrowLeft className="h-3.5 w-3.5" /> All metrics</Link>}
        <h1 className="text-2xl font-bold text-[#17243a]">{title ? `Metrics · ${title}` : 'Metrics'}</h1>
        <p className="text-[13px] text-[#5b6577]">{title ? scope : `Pick a card to go into that section. ${scope}`}</p>
      </div>

      {title ? (
        <>
          {/* the other sections, one click away */}
          <div className="mb-6 flex flex-wrap gap-1.5">
            {METRIC_SECTIONS.filter(([id]) => allowed[id]).map(([id, label]) => (
              <Link key={id} to={`/metrics/${id}`} className={`nu-tab rounded-md border border-[#e7dfd1] px-3 py-1 text-[12.5px] font-semibold ${id === section ? 'nu-tab-on' : ''}`}>{label}</Link>
            ))}
          </div>
          <MetricSection section={section} />
        </>
      ) : <MetricsFront user={user} />}
    </div>
  );
}

/** The front: the same cards as the dashboard, each a link to its section. */
function MetricsFront({ user }) {
  const role = user?.role;
  const isSalesRep = role === 'user';
  const seesAllLeads = role === 'admin' || role === 'sales_manager' || role === 'data_admin';
  // New UI: the shared "My regions / All regions" switch (Sales header), matched by province.
  const scope = useManagerScope(user);
  const ops = useOpsMetrics(user);
  const { soldQuotes } = useKpiSoldQuotes({ enabled: !!user });
  const { data: activeLeads = [] } = useQuery({
    queryKey: ['kpi-active-leads'],
    queryFn: () => base44.entities.Lead.filter({ status: { $nin: ['Lost', 'No Opportunity', 'Sold'] } }, '-created_date', 200),
    enabled: !!user && seesAllLeads, staleTime: 120000,
  });
  const { data: repLeads = [] } = useQuery({
    queryKey: ['kpi-rep-leads', user?.email],
    queryFn: () => fetchCompleteRecords('Lead', { assigned_to_email: user.email }),
    enabled: !!user && isSalesRep, staleTime: 120000,
  });
  const sold = useMemo(() => {
    const all = soldQuotes || [];
    return isSalesRep ? all.filter((q) => q.sales_rep_email === user?.email) : all.filter((q) => scope.inScope(q.region));
  }, [soldQuotes, isSalesRep, user?.email, scope]);
  const leads = isSalesRep ? repLeads : activeLeads.filter((l) => scope.inScope(l.region));
  return <MetricCards ops={ops} soldQuotes={sold} leads={seesAllLeads || isSalesRep ? leads : null} />;
}
