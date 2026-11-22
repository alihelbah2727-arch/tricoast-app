import React from 'react';
import { useAuth } from '@/lib/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import RepCapacityManager from '@/components/leads/RepCapacityManager';
import RoutingRulesTabs from '@/components/leads/RoutingRulesTabs';
import DuplicatesReview from '@/components/leads/DuplicatesReview';
import LeadAutomationStats from '@/components/leads/LeadAutomationStats';
import LeadIntakeTab from '@/components/leads/LeadIntakeTab';
import LeadTypeIntakeControls from '@/components/leads/LeadTypeIntakeControls';
import UncalledLeadsReport from '@/components/leads/UncalledLeadsReport';
import LeadBulkUploadPanel from '@/components/leads/LeadBulkUploadPanel';
import AICalling from '@/pages/AICalling';
import { Workflow, Users, Store, Copy, Inbox, ArrowUpRight, ShieldAlert, PhoneCall, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function LeadAutomation() {
  const { user: currentUser } = useAuth();

  if (!currentUser) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }
  if (currentUser.role !== 'admin' && currentUser.role !== 'data_admin') {
    return (
      <div className="py-20 text-center text-muted-foreground">You do not have access to this page.</div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Workflow className="w-6 h-6 text-primary" /> Lead Automation
        </h1>
        <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <p className="text-sm text-muted-foreground">
            Manage rep capacity, time-off, store-to-rep routing, and review potential duplicate leads.
          </p>
          <Link
            to="/leads"
            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-md border border-input bg-transparent px-3 py-1.5 text-xs font-medium shadow-sm hover:bg-accent hover:text-accent-foreground whitespace-nowrap"
          >
            <Users className="w-3.5 h-3.5" /> Go to Leads Dashboard
            <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
          </Link>
        </div>
      </div>

      <LeadAutomationStats />

      <Tabs defaultValue="capacity" className="w-full">
        {/* Eight tabs: let them wrap on narrow screens instead of overflowing the page. */}
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1">
          <TabsTrigger value="capacity" className="gap-2"><Users className="w-4 h-4" /> Rep Capacity</TabsTrigger>
          <TabsTrigger value="routing" className="gap-2"><Store className="w-4 h-4" /> Routing Rules</TabsTrigger>
          <TabsTrigger value="intake" className="gap-2"><Inbox className="w-4 h-4" /> Lead Intake</TabsTrigger>
          <TabsTrigger value="bulk-upload" className="gap-2"><Upload className="w-4 h-4" /> Bulk Upload</TabsTrigger>
          <TabsTrigger value="controls" className="gap-2"><ShieldAlert className="w-4 h-4" /> Intake Controls</TabsTrigger>
          <TabsTrigger value="gaps" className="gap-2"><PhoneCall className="w-4 h-4" /> AI Call Gaps</TabsTrigger>
          <TabsTrigger value="duplicates" className="gap-2"><Copy className="w-4 h-4" /> Duplicates Review</TabsTrigger>
          <TabsTrigger value="ai-calling" className="gap-2"><PhoneCall className="w-4 h-4" /> AI Calling</TabsTrigger>
        </TabsList>
        <TabsContent value="capacity" className="mt-6"><RepCapacityManager /></TabsContent>
        <TabsContent value="routing" className="mt-6"><RoutingRulesTabs /></TabsContent>
        <TabsContent value="intake" className="mt-6"><LeadIntakeTab /></TabsContent>
        <TabsContent value="bulk-upload" className="mt-6"><LeadBulkUploadPanel /></TabsContent>
        <TabsContent value="controls" className="mt-6"><LeadTypeIntakeControls /></TabsContent>
        <TabsContent value="gaps" className="mt-6"><UncalledLeadsReport /></TabsContent>
        <TabsContent value="duplicates" className="mt-6"><DuplicatesReview /></TabsContent>
        <TabsContent value="ai-calling" className="mt-6"><AICalling /></TabsContent>
      </Tabs>
    </div>
  );
}