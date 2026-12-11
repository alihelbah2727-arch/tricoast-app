import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Building2, HardHat, Briefcase, Users, ClipboardList, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import EmployeeDirectory from '@/components/hr/EmployeeDirectory';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { SALES_ONBOARDING_STEPS, OFFICE_ONBOARDING_STEPS } from '@/components/hr/OnboardingTrackerPanel';
import { collectAllPages } from '@/lib/kpiPaging';

const REGIONS = ['All Regions', 'Ontario', 'British Columbia', 'Calgary', 'Edmonton', 'National'];

function OnboardingMetrics({ employees }) {
  const active = employees.filter(e => !e.is_archived && e.status !== 'Terminated');
  const pending = active.filter(e => e.status === 'Pending Onboarding');

  const completedOnboarding = active.filter(e => {
    if (!e.onboarding_checklist || Object.keys(e.onboarding_checklist).length === 0) return false;
    const steps = e.department === 'Sales' ? SALES_ONBOARDING_STEPS : OFFICE_ONBOARDING_STEPS;
    return steps.every(s => e.onboarding_checklist[s.key]);
  });

  const inProgress = active.filter(e => {
    if (!e.onboarding_checklist || Object.keys(e.onboarding_checklist).length === 0) return false;
    const steps = e.department === 'Sales' ? SALES_ONBOARDING_STEPS : OFFICE_ONBOARDING_STEPS;
    const done = steps.filter(s => e.onboarding_checklist[s.key]).length;
    return done > 0 && done < steps.length;
  });

  const metrics = [
    { label: 'Total Active Staff', value: active.length, icon: Users, color: 'text-secondary bg-secondary/10' },
    { label: 'Pending Onboarding', value: pending.length, icon: AlertCircle, color: 'text-amber-600 bg-amber-50' },
    { label: 'Onboarding In Progress', value: inProgress.length, icon: Clock, color: 'text-blue-600 bg-blue-50' },
    { label: 'Fully Onboarded', value: completedOnboarding.length, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {metrics.map(({ label, value, icon: Icon, color }) => (
        <div key={label} className="bg-card border border-border rounded-xl p-4 flex items-center gap-3">
          <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${color}`}>
            <Icon className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xl font-bold leading-tight">{value}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function StaffDirectory() {
  const [selectedRegion, setSelectedRegion] = useState('All Regions');
  const [staffTypeFilter, setStaffTypeFilter] = useState('all');
  const location = useLocation();
  const [onboardingPreset, setOnboardingPreset] = useState(null);

  useEffect(() => {
    const type = location.state?.startOnboarding;
    if (!type) return;
    setOnboardingPreset(
      type === 'sales'
        ? { department: 'Sales', status: 'Pending Onboarding', employment_type: 'Full-Time', job_title: 'Renovation Consultant' }
        : { status: 'Pending Onboarding', employment_type: 'Full-Time' }
    );
  }, [location.state?.startOnboarding]);

  // The onboarding tiles count the whole roster, so every employee is read —
  // page by page with the cursor instead of stopping at the first page.
  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Employee.list({
      limit: pageSize,
      ...(cursor ? { cursor } : {}),
    })).then((result) => result.items),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Internal Staff Directory</h1>
        <p className="text-sm text-muted-foreground mt-0.5">View and manage all internal employee records.</p>
      </div>

      <OnboardingMetrics employees={employees} />

      <div className="flex flex-wrap gap-4 items-center">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm text-muted-foreground font-medium">Region:</span>
          <div className="flex gap-1 flex-wrap">
            {REGIONS.map(region => (
              <button
                key={region}
                onClick={() => setSelectedRegion(region)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  selectedRegion === region
                    ? 'bg-secondary text-secondary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {region}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground font-medium">Team Type:</span>
          <div className="flex gap-1">
            {[
              { value: 'all', label: 'All Staff' },
              { value: 'office', label: 'Office', icon: Briefcase },
              { value: 'field', label: 'Field', icon: HardHat },
            ].map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                onClick={() => setStaffTypeFilter(value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1 ${
                  staffTypeFilter === value
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {Icon && <Icon className="w-3 h-3" />} {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <EmployeeDirectory
        regionFilter={selectedRegion}
        departmentFilter={staffTypeFilter === 'office' ? '' : undefined}
        onboardingPreset={onboardingPreset}
        onPresetConsumed={() => setOnboardingPreset(null)}
      />
    </div>
  );
}