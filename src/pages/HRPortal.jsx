import React, { useState } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Users, HardHat, BarChart2, Shield } from 'lucide-react';
import EmployeeDirectory from '@/components/hr/EmployeeDirectory';
import InstallerDirectory from '@/components/hr/InstallerDirectory';
import HRCompliancePanel from '@/components/hr/HRCompliancePanel';
import HRStatsPanel from '@/components/hr/HRStatsPanel';

export default function HRPortal() {
  return (
    <div className="p-6 max-w-screen-xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">HR Portal</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage employee records, contractor assignments, and compliance across all regions.</p>
      </div>

      <HRStatsPanel />

      <Tabs defaultValue="employees">
        <TabsList className="mb-4">
          <TabsTrigger value="employees" className="gap-2">
            <Users className="w-4 h-4" /> Employees
          </TabsTrigger>
          <TabsTrigger value="installers" className="gap-2">
            <HardHat className="w-4 h-4" /> Installers
          </TabsTrigger>
          <TabsTrigger value="compliance" className="gap-2">
            <Shield className="w-4 h-4" /> Compliance
          </TabsTrigger>
        </TabsList>

        <TabsContent value="employees">
          <EmployeeDirectory />
        </TabsContent>
        <TabsContent value="installers">
          <InstallerDirectory />
        </TabsContent>
        <TabsContent value="compliance">
          <HRCompliancePanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}