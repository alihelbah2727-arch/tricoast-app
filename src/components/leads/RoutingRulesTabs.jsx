import React, { useState } from 'react';
import { Store, Tags } from 'lucide-react';
import { cn } from '@/lib/utils';
import StoreAssignmentManager from '@/components/leads/StoreAssignmentManager';
import LeadTypeAssignmentManager from '@/components/leads/LeadTypeAssignmentManager';

const SEGMENTS = [
  { id: 'stores', label: 'Store Routing', icon: Store },
  { id: 'types', label: 'Lead Type Routing', icon: Tags },
];

export default function RoutingRulesTabs() {
  const [active, setActive] = useState('stores');

  return (
    <div>
      <div className="inline-flex items-center gap-1 p-1 mb-4 rounded-lg bg-muted/60">
        {SEGMENTS.map(s => {
          const Icon = s.icon;
          const isActive = active === s.id;
          return (
            <button
              key={s.id}
              onClick={() => setActive(s.id)}
              className={cn(
                'flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-all',
                isActive
                  ? 'bg-card text-foreground shadow-sm border'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {s.label}
            </button>
          );
        })}
      </div>

      {active === 'stores' && <StoreAssignmentManager />}
      {active === 'types' && <LeadTypeAssignmentManager />}
    </div>
  );
}