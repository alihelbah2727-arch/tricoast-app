import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import RepCapacityManager from '@/components/leads/RepCapacityManager';
import StoreAssignmentManager from '@/components/leads/StoreAssignmentManager';
import LeadTypeAssignmentManager from '@/components/leads/LeadTypeAssignmentManager';
import DuplicatesReview from '@/components/leads/DuplicatesReview';
import { Workflow, Users, Store, Wrench, Copy } from 'lucide-react';

export default function LeadAutomation() {
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => { base44.auth.me().then(setCurrentUser).catch(() => {}); }, []);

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
        <p className="text-sm text-muted-foreground mt-1">
          Manage rep capacity, time-off, store-to-rep routing, and review potential duplicate leads.
        </p>
      </div>

      <Tabs defaultValue="capacity" className="w-full">
        <TabsList>
          <TabsTrigger value="capacity" className="gap-2"><Users className="w-4 h-4" /> Rep Capacity</TabsTrigger>
          <TabsTrigger value="stores" className="gap-2"><Store className="w-4 h-4" /> Store Routing</TabsTrigger>
          <TabsTrigger value="types" className="gap-2"><Wrench className="w-4 h-4" /> Lead Type Routing</TabsTrigger>
          <TabsTrigger value="duplicates" className="gap-2"><Copy className="w-4 h-4" /> Duplicates Review</TabsTrigger>
        </TabsList>
        <TabsContent value="capacity" className="mt-6"><RepCapacityManager /></TabsContent>
        <TabsContent value="stores" className="mt-6"><StoreAssignmentManager /></TabsContent>
        <TabsContent value="types" className="mt-6"><LeadTypeAssignmentManager /></TabsContent>
        <TabsContent value="duplicates" className="mt-6"><DuplicatesReview /></TabsContent>
      </Tabs>
    </div>
  );
}