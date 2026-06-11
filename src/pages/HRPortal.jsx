import React, { useState } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Users, HardHat, Shield, Building2, FileText, Scale, Briefcase } from 'lucide-react';
import EmployeeDirectory from '@/components/hr/EmployeeDirectory';
import InstallerDirectory from '@/components/hr/InstallerDirectory';
import HRCompliancePanel from '@/components/hr/HRCompliancePanel';
import HRStatsPanel from '@/components/hr/HRStatsPanel';

const REGIONS = ['All Regions', 'Ontario', 'British Columbia', 'Calgary', 'Edmonton', 'National'];

export default function HRPortal() {
  const [selectedRegion, setSelectedRegion] = useState('All Regions');
  const [internalSubTab, setInternalSubTab] = useState('directory');
  const [externalSubTab, setExternalSubTab] = useState('directory');
  const [staffTypeFilter, setStaffTypeFilter] = useState('all');

  return (
    <div className="p-6 max-w-screen-xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">HR Portal</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage employee records, contractor assignments, and compliance across all regions.</p>
      </div>

      <HRStatsPanel />

      <Tabs defaultValue="internal">
        <TabsList className="mb-4">
          <TabsTrigger value="internal" className="gap-2">
            <Building2 className="w-4 h-4" /> Internal Staff
          </TabsTrigger>
          <TabsTrigger value="external" className="gap-2">
            <HardHat className="w-4 h-4" /> External Installers
          </TabsTrigger>
        </TabsList>

        {/* Region Selection (Shared) */}
        <div className="mb-4 flex items-center gap-2 flex-wrap">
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

        {/* Internal Staff Content */}
        <TabsContent value="internal">
          <Tabs value={internalSubTab} onValueChange={setInternalSubTab}>
            <TabsList className="mb-4">
              <TabsTrigger value="directory" className="gap-2">
                <Users className="w-4 h-4" /> Directory
              </TabsTrigger>
              <TabsTrigger value="docs" className="gap-2">
                <FileText className="w-4 h-4" /> Documents
              </TabsTrigger>
              <TabsTrigger value="legal" className="gap-2">
                <Scale className="w-4 h-4" /> Legal & HR
              </TabsTrigger>
            </TabsList>

            <TabsContent value="directory">
              {/* Office vs Field Toggle */}
              <div className="mb-4 flex items-center gap-2 flex-wrap">
                <span className="text-sm text-muted-foreground font-medium">Team Type:</span>
                <div className="flex gap-1">
                  <button
                    onClick={() => setStaffTypeFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      staffTypeFilter === 'all'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground hover:bg-muted/80'
                    }`}
                  >
                    All Staff
                  </button>
                  <button
                    onClick={() => setStaffTypeFilter('office')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1 ${
                      staffTypeFilter === 'office'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground hover:bg-muted/80'
                    }`}
                  >
                    <Briefcase className="w-3 h-3" /> Office
                  </button>
                  <button
                    onClick={() => setStaffTypeFilter('field')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1 ${
                      staffTypeFilter === 'field'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground hover:bg-muted/80'
                    }`}
                  >
                    <HardHat className="w-3 h-3" /> Field
                  </button>
                </div>
              </div>
              <EmployeeDirectory regionFilter={selectedRegion} departmentFilter={staffTypeFilter === 'office' ? '' : undefined} />
            </TabsContent>

            <TabsContent value="docs">
              <div className="bg-card border rounded-xl p-8 text-center">
                <FileText className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
                <h3 className="text-lg font-semibold mb-2">Employee Documents</h3>
                <p className="text-muted-foreground text-sm max-w-md mx-auto">
                  Centralized document repository for {selectedRegion === 'All Regions' ? 'all regions' : selectedRegion}. Documents are managed within individual employee profiles.
                </p>
              </div>
            </TabsContent>

            <TabsContent value="legal">
              <div className="bg-card border rounded-xl p-8 text-center">
                <Scale className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
                <h3 className="text-lg font-semibold mb-2">Legal & HR Resources</h3>
                <p className="text-muted-foreground text-sm max-w-md mx-auto">
                  Employment contracts, NDAs, policies, and other legal documentation for {selectedRegion === 'All Regions' ? 'all regions' : selectedRegion}.
                </p>
              </div>
            </TabsContent>
          </Tabs>
        </TabsContent>

        {/* External Installers Content */}
        <TabsContent value="external">
          <Tabs value={externalSubTab} onValueChange={setExternalSubTab}>
            <TabsList className="mb-4">
              <TabsTrigger value="directory" className="gap-2">
                <Users className="w-4 h-4" /> Contractor Directory
              </TabsTrigger>
              <TabsTrigger value="compliance" className="gap-2">
                <Shield className="w-4 h-4" /> Compliance Center
              </TabsTrigger>
            </TabsList>

            <TabsContent value="directory">
              <InstallerDirectory regionFilter={selectedRegion} />
            </TabsContent>

            <TabsContent value="compliance">
              <HRCompliancePanel regionFilter={selectedRegion} />
            </TabsContent>
          </Tabs>
        </TabsContent>
      </Tabs>
    </div>
  );
}