import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Building2, HardHat, Briefcase } from 'lucide-react';
import EmployeeDirectory from '@/components/hr/EmployeeDirectory';

const REGIONS = ['All Regions', 'Ontario', 'British Columbia', 'Calgary', 'Edmonton', 'National'];

export default function StaffDirectory() {
  const navigate = useNavigate();
  const [selectedRegion, setSelectedRegion] = useState('All Regions');
  const [staffTypeFilter, setStaffTypeFilter] = useState('all');

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate('/hr')}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Internal Staff Directory</h1>
          <p className="text-sm text-muted-foreground mt-0.5">View and manage all internal employee records.</p>
        </div>
      </div>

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

      <EmployeeDirectory regionFilter={selectedRegion} departmentFilter={staffTypeFilter === 'office' ? '' : undefined} />
    </div>
  );
}