import React from 'react';
import { MapPin } from 'lucide-react';

// New UI: "My regions / All regions" for sales managers (src/lib/managerRegions.js).
// One shared setting: switching it here switches every manager page.
export default function ManagerRegionSwitch({ scope }) {
  if (!scope?.isManager) return null;
  if (!scope.provinces.size) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs text-muted-foreground" title="An admin sets your regions on the Users page" data-testid="region-switch-none">
        <MapPin className="h-3.5 w-3.5" /> No regions set: showing all regions
      </span>
    );
  }
  const options = [
    { id: 'mine', label: scope.label, title: `Only ${scope.label}` },
    { id: 'all', label: 'All regions', title: 'Every region, to cover for the other manager' },
  ];
  return (
    <div className="inline-flex items-center gap-1 rounded-full border bg-card p-0.5" role="radiogroup" aria-label="Regions shown" data-testid="region-switch">
      <MapPin className="ml-2 h-3.5 w-3.5 text-muted-foreground" />
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={scope.scope === o.id}
          title={o.title}
          data-testid={`region-switch-${o.id}`}
          onClick={() => scope.setScope(o.id)}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${scope.scope === o.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
