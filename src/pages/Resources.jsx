import React from 'react';
import { useAuth } from '@/lib/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FolderOpen, BookOpen } from 'lucide-react';
import ConsultantDocumentsLibrary from '@/components/profile/ConsultantDocumentsLibrary';
import SopsPanel from '@/components/sop/SopsPanel';

export default function Resources() {
  const { user } = useAuth();

  return (
    <Tabs defaultValue="documents" className="w-full">
      <TabsList className="grid w-full max-w-xs grid-cols-2">
        <TabsTrigger value="documents" className="gap-2">
          <FolderOpen className="w-4 h-4" />
          Documents
        </TabsTrigger>
        <TabsTrigger value="sops" className="gap-2">
          <BookOpen className="w-4 h-4" />
          SOPs
        </TabsTrigger>
      </TabsList>
      <TabsContent value="documents" className="mt-4">
        <ConsultantDocumentsLibrary user={user} />
      </TabsContent>
      <TabsContent value="sops" className="mt-4">
        <SopsPanel />
      </TabsContent>
    </Tabs>
  );
}