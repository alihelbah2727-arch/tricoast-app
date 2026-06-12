import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';
import InstallerDirectory from '@/components/hr/InstallerDirectory';

const REGIONS = ['All Regions', 'Ontario', 'British Columbia', 'Calgary', 'Edmonton', 'National'];

export default function InstallerDirectoryPage() {
  const navigate = useNavigate();
  const [selectedRegion, setSelectedRegion] = useState('All Regions');

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate('/hr')}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">External Installers</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Browse contractor and installer profiles across all regions.</p>
        </div>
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