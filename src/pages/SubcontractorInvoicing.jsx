import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { FileText } from 'lucide-react';
import InvoiceSubmission from '@/components/contractors/InvoiceSubmission';

/**
 * Dedicated Invoicing page for subcontractor / contractor logins.
 * Shows only the invoice list and the invoice submission form — the same
 * invoice flow that used to live inside the My Work tab.
 */
export default function SubcontractorInvoicing() {
  const { user } = useAuth();

  const { data: resolvedSubcontractor } = useQuery({
    queryKey: ['subcontractor-for-user', user?.email, user?.full_name],
    queryFn: async () => {
      const all = await base44.entities.Subcontractor.list('name', 500);
      let found = all.find(s => s.name === user?.full_name);
      if (!found && user?.email) {
        found = all.find(s =>
          s.installer_email === user.email ||
          (s.installers || []).some(i => i.email === user.email) ||
          (s.contacts || []).some(c => c.email === user.email)
        );
      }
      return found || null;
    },
    enabled: !!(user?.full_name || user?.email),
    staleTime: 5 * 60 * 1000,
  });

  const contractorLookupName = resolvedSubcontractor?.name || user?.full_name;
  const contractorNameNorm = contractorLookupName?.toLowerCase();
  const contractorEmail = resolvedSubcontractor?.email || resolvedSubcontractor?.contacts?.[0]?.email || user?.email;

  // Assigned jobs drive the "Linked Job" selector on the invoice form.
  const { data: contractorLineItems = [] } = useQuery({
    queryKey: ['contractorAssignedLineItems', contractorNameNorm],
    queryFn: () => base44.entities.ServiceLineItem.filter({ assigned_contractor_name: contractorLookupName }, null, 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const { data: contractorScheduleTasks = [] } = useQuery({
    queryKey: ['contractorAssignedScheduleTasks', contractorNameNorm],
    queryFn: () => base44.entities.ScheduleTask.filter({ assigned_contractor_name: contractorLookupName }, null, 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const assignedQuoteIds = useMemo(() => {
    const ids = new Set();
    contractorLineItems.forEach(li => li.quote_id && ids.add(li.quote_id));
    contractorScheduleTasks.forEach(tk => tk.quote_id && ids.add(tk.quote_id));
    return ids;
  }, [contractorLineItems, contractorScheduleTasks]);

  const { data: allSoldQuotes = [] } = useQuery({
    queryKey: ['contractorAllQuotes', contractorLookupName],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-updated_date', 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const quotes = useMemo(() => allSoldQuotes.filter(q => {
    const tc = q.trade_contractors || {};
    const tcMatch = Object.values(tc).some(name => name && name.toLowerCase() === contractorNameNorm);
    return tcMatch || assignedQuoteIds.has(q.id);
  }), [allSoldQuotes, assignedQuoteIds, contractorNameNorm]);

  return (
    <div className="space-y-5 w-full max-w-4xl">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-primary/10">
          <FileText className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-xl font-bold">Invoicing</h1>
          <p className="text-sm text-muted-foreground">
            Submit invoices and track their approval status
          </p>
        </div>
      </div>

      <Card className="overflow-hidden">
        <InvoiceSubmission
          quotes={quotes}
          contractorEmail={contractorEmail}
          contractorName={contractorLookupName}
          standalone
        />
      </Card>
    </div>
  );
}