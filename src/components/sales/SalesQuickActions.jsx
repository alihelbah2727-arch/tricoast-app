// Sales command strip — the Lead/Quote record-type toggle, upcoming visits and
// the quick nav actions. The search box now sits directly above the list it
// filters (SalesSearchField), so it is no longer rendered here.
import React, { useState, Suspense } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useLanguage } from '@/lib/LanguageContext';
import { labelVars } from '@/lib/i18n/labelTable';
import { UserCheck, FileText, CalendarClock, Loader2, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { format, parseISO, addDays } from 'date-fns';
import { formatPersonName } from '@/lib/displayName';
import { lazyRetry as lazy } from '@/lib/lazyRetry';

const LeadDetailDialog = lazy(() => import('@/components/leads/LeadDetailDialog'));

const VISITS_LIMIT = 50;
const VISITS_DAYS = 7;

const SCOPES = [
  { key: 'lead', label: 'Lead', icon: UserCheck },
  { key: 'quote', label: 'Quote', icon: FileText },
];

function fmtDate(d) {
  if (!d) return '—';
  try { return format(parseISO(d), 'MMM d'); } catch { return d; }
}

export default function SalesQuickActions({ scope = 'quote', onScopeSelect, navActions = [] }) {
  const { user } = useAuth();
  const { label } = useLanguage();
  const queryClient = useQueryClient();
  const isSalesRep = user?.role === 'user';

  const [visitsOpen, setVisitsOpen] = useState(false);
  const [activeLead, setActiveLead] = useState(null);

  // Upcoming site visits (next 7 days) — a targeted query fired only when the
  // sheet opens, not on dashboard load.
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const weekEndStr = format(addDays(new Date(), VISITS_DAYS), 'yyyy-MM-dd');
  const visitsQuery = React.useMemo(() => {
    const q = { site_visit_date: { $gte: todayStr, $lte: weekEndStr } };
    if (isSalesRep) q.assigned_to_email = user.email;
    return q;
  }, [todayStr, weekEndStr, isSalesRep, user]);

  const { data: visits = [], isLoading: visitsLoading, isFetching: visitsFetching } = useQuery({
    queryKey: ['sales-quick-visits', user?.email, todayStr, weekEndStr],
    queryFn: async () => {
      const page = await base44.entities.Lead.filter(visitsQuery, { sort: 'site_visit_date', limit: VISITS_LIMIT });
      return page?.items ?? [];
    },
    enabled: visitsOpen && !!user,
    refetchOnWindowFocus: false,
  });

  async function handleVisitOpen(leadId) {
    setVisitsOpen(false);
    try {
      const full = await base44.entities.Lead.get(leadId);
      setActiveLead(full);
    } catch (e) {
      // Leave the sheet in place; nothing opens rather than a half-loaded dialog.
    }
  }

  return (
    <div className="rounded-[18px] border border-[#ddd4c7] bg-white shadow-[0_12px_30px_rgba(37,35,31,.10),0_0_0_4px_rgba(230,95,46,.10)]">
      <div className="flex items-center gap-2 p-2.5">
        {/* Record-type toggle — stays put on the left on every screen size */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center rounded-[14px] bg-[#f3ece0] p-1 shrink-0">
            {SCOPES.map(s => {
              const Icon = s.icon;
              const active = scope === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => onScopeSelect?.(s.key)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] text-sm font-bold transition-[background-color,color,box-shadow] ${
                    active ? 'bg-[#e65f2e] text-white shadow-[0_3px_10px_rgba(230,95,46,.35)]' : 'text-[#6d675c] hover:text-[#25231f]'
                  }`}
                  title={`${label('Show')} ${label(s.label).toLowerCase()}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label(s.label)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick actions — one scrollable chip row on phones so the strip stays
            a couple of lines tall instead of a full-height stack of buttons */}
        <div className="-mx-0.5 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto px-0.5 pb-0.5">
          {/* Upcoming visits quick action — targeted query fires only on open */}
          <Button variant="outline" onClick={() => setVisitsOpen(true)} className="gap-1.5 shrink-0 h-10 px-3 text-[13px] border-[#ddd4c7] hover:border-[#e65f2e] hover:text-[#e65f2e] hover:shadow-[0_4px_14px_rgba(230,95,46,.15)] active:bg-[#fdeee6] font-bold sm:h-[46px] sm:px-[16px] sm:text-sm sm:gap-2">
            <CalendarClock className="w-4 h-4 text-[#e65f2e]" />
            {label('Upcoming visits')}
          </Button>

          {/* Inline nav actions (Manager Overview, Lead Automation, AI Calling) */}
          {navActions.map((act, i) => {
            const Icon = act.icon;
            return (
              <Button
                key={i}
                variant="outline"
                onClick={act.onClick}
                className="gap-1.5 shrink-0 h-10 px-3 text-[13px] border-[#ddd4c7] hover:border-[#e65f2e] hover:text-[#e65f2e] hover:shadow-[0_4px_14px_rgba(230,95,46,.15)] active:bg-[#fdeee6] font-bold sm:h-[46px] sm:px-[16px] sm:text-sm sm:gap-2"
              >
                <Icon className="w-4 h-4 text-[#e65f2e]" />
                {label(act.label)}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Lead detail dialog (lazy) — opened from the visits sheet */}
      {activeLead && (
        <Suspense fallback={null}>
          <LeadDetailDialog
            lead={activeLead}
            open={!!activeLead}
            onClose={() => setActiveLead(null)}
            currentUser={user}
            onLeadUpdate={() => queryClient.invalidateQueries({ queryKey: ['sales-quick-visits'] })}
            allLeads={[]}
            initialTab="overview"
          />
        </Suspense>
      )}

      {/* Upcoming site visits sheet */}
      <Sheet open={visitsOpen} onOpenChange={setVisitsOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
          <SheetHeader className="mb-4">
            <SheetTitle className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-primary" />
              {label('Upcoming site visits')}
            </SheetTitle>
            <p className="text-sm text-muted-foreground">
              {labelVars(
                label,
                visits.length === 1 ? 'Next {days} days · {count} visit' : 'Next {days} days · {count} visits',
                { days: VISITS_DAYS, count: visits.length },
              )}
            </p>
          </SheetHeader>

          {(visitsLoading || visitsFetching) && (
            <div className="flex justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          )}

          {!visitsLoading && visits.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">
              {labelVars(label, 'No site visits scheduled in the next {days} days.', { days: VISITS_DAYS })}
            </p>
          )}

          <div className="space-y-2">
            {visits.map(lead => (
              <div
                key={lead.id}
                onClick={() => handleVisitOpen(lead.id)}
                className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-muted/40 cursor-pointer transition-colors group"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground truncate">{lead.customer_name}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                    {lead.lead_number && <span className="text-xs text-muted-foreground">#{lead.lead_number}</span>}
                    {lead.site_visit_date && <span className="text-xs text-amber-600 font-medium">{fmtDate(lead.site_visit_date)}</span>}
                    {lead.site_visit_time_window && <span className="text-xs text-muted-foreground capitalize">{lead.site_visit_time_window}</span>}
                    {lead.assigned_to_name && <span className="text-xs text-indigo-600">{formatPersonName(lead.assigned_to_name)}</span>}
                    {lead.renovation_type && <span className="text-xs text-muted-foreground">{lead.renovation_type}</span>}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0 ml-2 group-hover:text-foreground transition-colors" />
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}