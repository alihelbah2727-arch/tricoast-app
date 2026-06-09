import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ShieldAlert, AlertTriangle, FileText, ExternalLink } from 'lucide-react';

export default function PaymentHolds() {
  const navigate = useNavigate();

  const { data: restrictedInstallers = [] } = useQuery({
    queryKey: ['restricted-installers'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
  });

  const { data: expiredCredentials = [] } = useQuery({
    queryKey: ['expired-credentials'],
    queryFn: () => base44.entities.VendorCredential.filter({ status: 'Expired' }),
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => base44.entities.Vendor.list(),
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['sold-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold' }),
  });

  // Get non-compliant vendor/installer names
  const nonCompliantNames = new Set([
    ...restrictedInstallers.map(i => i.name),
    ...expiredCredentials.map(c => c.owner_name),
  ]);

  // Find quotes with non-compliant contractors assigned
  const affectedQuotes = quotes.filter(q => {
    // Check if any service line has a non-compliant contractor
    return false; // Will be populated by service line data
  });

  const totalHolds = restrictedInstallers.length + expiredCredentials.length;

  return (
    <div className="max-w-7xl mx-auto p-6">
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <ShieldAlert className="w-8 h-8 text-red-600" />
          <h1 className="text-2xl font-bold text-foreground">Payment Holds</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Non-compliant contractors and vendors currently on payment hold. Do not process payments for these entities.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <Card className="p-6 bg-red-50 border-red-200">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-8 h-8 text-red-600" />
            <div>
              <p className="text-2xl font-bold text-red-900">{totalHolds}</p>
              <p className="text-sm text-red-700">Total Payment Holds</p>
            </div>
          </div>
        </Card>

        <Card className="p-6 bg-orange-50 border-orange-200">
          <div className="flex items-center gap-3">
            <FileText className="w-8 h-8 text-orange-600" />
            <div>
              <p className="text-2xl font-bold text-orange-900">{restrictedInstallers.length}</p>
              <p className="text-sm text-orange-700">Restricted Installers</p>
            </div>
          </div>
        </Card>

        <Card className="p-6 bg-amber-50 border-amber-200">
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-8 h-8 text-amber-600" />
            <div>
              <p className="text-2xl font-bold text-amber-900">{expiredCredentials.length}</p>
              <p className="text-sm text-amber-700">Expired Credentials</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Restricted Installers */}
      <Card className="mb-6">
        <div className="p-6 border-b">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-red-600" />
            Restricted Installers
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Installers restricted from new job assignments due to compliance issues
          </p>
        </div>
        <div className="divide-y">
          {restrictedInstallers.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              No restricted installers at this time.
            </div>
          ) : (
            restrictedInstallers.map(installer => (
              <div key={installer.id} className="p-4 flex items-center justify-between hover:bg-muted/30">
                <div>
                  <p className="font-medium">{installer.name}</p>
                  <p className="text-sm text-muted-foreground">
                    Trade: {installer.trade} • {installer.email || 'No email'}
                  </p>
                  {installer.restriction_reason && (
                    <p className="text-xs text-red-600 mt-1">{installer.restriction_reason}</p>
                  )}
                </div>
                <Badge variant="destructive">Restricted</Badge>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Expired Credentials */}
      <Card>
        <div className="p-6 border-b">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-600" />
            Expired Credentials
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Vendor/installer credentials that have expired and require renewal
          </p>
        </div>
        <div className="divide-y">
          {expiredCredentials.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              No expired credentials at this time.
            </div>
          ) : (
            expiredCredentials.map(cred => (
              <div key={cred.id} className="p-4 flex items-center justify-between hover:bg-muted/30">
                <div>
                  <p className="font-medium">{cred.owner_name}</p>
                  <p className="text-sm text-muted-foreground">
                    {cred.credential_type} • Expires: {cred.expiry_date}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Issued by: {cred.issuing_authority}
                  </p>
                </div>
                <Badge className="bg-amber-500">Expired</Badge>
              </div>
            ))
          )}
        </div>
      </Card>

      <div className="mt-6 flex justify-end gap-3">
        <Button variant="outline" onClick={() => navigate('/operations')}>
          <ExternalLink className="w-4 h-4 mr-2" />
          Go to Operations Dashboard
        </Button>
        <Button onClick={() => navigate('/contractors')}>
          <FileText className="w-4 h-4 mr-2" />
          Manage Contractors
        </Button>
      </div>
    </div>
  );
}