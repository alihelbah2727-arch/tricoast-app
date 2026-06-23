import React, { useState } from 'react';
import InstallerDirectory from '@/components/hr/InstallerDirectory';

const REGIONS = ['All Regions', 'Ontario', 'British Columbia', 'Calgary', 'Edmonton', 'National'];

export default function InstallerDirectoryPage() {
  const [selectedRegion, setSelectedRegion] = useState('All Regions');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">External Installers</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Browse contractor and installer profiles across all regions.</p>
      </div>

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

      <InstallerDirectory regionFilter={selectedRegion} />
    </div>
  );
}