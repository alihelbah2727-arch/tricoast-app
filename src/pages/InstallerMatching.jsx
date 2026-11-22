import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Upload, Building2, Users, CheckCircle2, XCircle, AlertTriangle, Loader2, Download } from 'lucide-react';
import { toast } from 'sonner';

export default function InstallerMatching() {
  const [fileUrl, setFileUrl] = useState('');
  const [report, setReport] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);

  const analyzeMutation = useMutation({
    mutationFn: async (url) => {
      const response = await base44.functions.invoke('matchInstallersToSubcontractors', { file_url: url });
      return response.data;
    },
    onSuccess: (data) => {
      setReport(data);
      setAnalyzing(false);
    },
    onError: () => {
      toast.error('Failed to analyze file');
      setAnalyzing(false);
    },
  });

  const importMutation = useMutation({
    mutationFn: async (groupedMatches) => {
      const results = [];
      for (const group of groupedMatches) {
        const sub = await base44.entities.Subcontractor.get(group.subcontractorId);
        const existing = sub.installers || [];
        await base44.entities.Subcontractor.update(group.subcontractorId, {
          installers: [...existing, ...group.installers],
        });
        results.push({ subcontractorName: group.subcontractorName, count: group.installers.length });
      }
      return results;
    },
    onSuccess: (results) => {
      const total = results.reduce((sum, r) => sum + r.count, 0);
      toast.success(`Imported ${total} installers across ${results.length} subcontractors`);
      setReport(null);
      setFileUrl('');
    },
    onError: () => {
      toast.error('Failed to import installers');
    },
  });

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setAnalyzing(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    setFileUrl(file_url);
    analyzeMutation.mutate(file_url);
  };

  const downloadTemplate = () => {
    const headers = ['EntuitiveID#', 'Company Name', 'Market Active', 'First Name', 'Last Name', 'Badge EXPIRY date', 'Cell', 'Email', 'Badge& PRINT Status', 'Type of Trade'];
    const examples = [
      headers.join(','),
      ['12345', 'Lucky 05', 'Ontario', 'John', 'Doe', '2027-03-01', '416-555-0000', 'john@example.com', 'Pass / Print', 'General'].join(','),
    ];
    const csv = examples.join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'installers_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadReport = () => {
    const headers = ['Subcontractor Name', 'Installer Name', 'Trade', 'Email', 'Phone', 'License Expiry', 'Entuitive ID', 'Match Status'];
    const rows = [headers.join(',')];
    
    report.groupedMatches.forEach(group => {
      group.installers.forEach(installer => {
        const entuitiveId = installer.notes?.match(/EntuitiveID: (\d+)/)?.[1] || '';
        rows.push([
          `"${group.subcontractorName}"`,
          `"${installer.name}"`,
          installer.trade,
          installer.email,
          installer.phone,
          installer.license_expiry,
          entuitiveId,
          'Matched'
        ].join(','));
      });
    });

    report.noMatches.forEach(item => {
      item.installers.forEach(installer => {
        rows.push([
          `"${item.companyName}"`,
          `"${installer.name}"`,
          installer.trade,
          installer.email,
          installer.phone,
          installer.license_expiry || '',
          installer.entuitiveId || '',
          'Unmatched'
        ].join(','));
      });
    });

    const csv = rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `installer_matching_report_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Installer Matching</h1>
          <p className="text-muted-foreground">Match installers from Excel to subcontractors</p>
        </div>
        <div className="flex gap-2">
          {report && (
            <Button variant="outline" onClick={downloadReport} className="gap-2">
              <Download className="w-4 h-4" /> Download Report
            </Button>
          )}
          <Button variant="outline" onClick={downloadTemplate} className="gap-2">
            <Download className="w-4 h-4" /> Download Template
          </Button>
        </div>
      </div>

      {!report && (
        <Card>
          <CardHeader>
            <CardTitle>Upload Badge List</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <label className="flex-1 flex items-center justify-center gap-2 border-2 border-dashed border-muted rounded-lg py-12 cursor-pointer hover:border-primary/50 transition-colors">
                <Upload className="w-8 h-8 text-muted-foreground" />
                <div className="text-center">
                  <p className="text-sm font-medium">Click to upload Excel file</p>
                  <p className="text-xs text-muted-foreground mt-1">Supports .xlsx format</p>
                </div>
                <input type="file" accept=".xlsx,.xls" className="hidden" onChange={handleFileUpload} disabled={analyzing} />
              </label>
            </div>
            {analyzing && (
              <div className="flex items-center gap-2 mt-4 text-sm text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" />
                Analyzing file...
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {report && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Matching Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="text-center">
                  <p className="text-2xl font-bold">{report.summary.totalRows}</p>
                  <p className="text-xs text-muted-foreground">Total Rows</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-emerald-600">{report.summary.matchedInstallers}</p>
                  <p className="text-xs text-muted-foreground">Matched Installers</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-red-600">{report.summary.unmatchedInstallers}</p>
                  <p className="text-xs text-muted-foreground">Unmatched</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-amber-600">{report.summary.warningsCount}</p>
                  <p className="text-xs text-muted-foreground">Warnings</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="w-5 h-5" />
                Matched Subcontractors ({report.groupedMatches.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {report.groupedMatches.map((group, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex items-center gap-3">
                      <Building2 className="w-4 h-4 text-muted-foreground" />
                      <div>
                        <p className="font-medium">{group.subcontractorName}</p>
                        <p className="text-xs text-muted-foreground">{group.installers.length} installer(s)</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Users className="w-4 h-4" />
                      <span className="max-w-md truncate">{group.installers.map(i => i.name).join(', ')}</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {report.noMatches.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-red-600">
                  <XCircle className="w-5 h-5" />
                  Unmatched Companies ({report.noMatches.length})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {report.noMatches.map((item, idx) => (
                    <div key={idx} className="p-3 border rounded-lg bg-red-50">
                      <p className="font-medium text-red-700">{item.companyName}</p>
                      <p className="text-xs text-red-600">{item.installers.length} installer(s) - No matching subcontractor found</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {report.warnings.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-amber-600">
                  <AlertTriangle className="w-5 h-5" />
                  Warnings ({report.warnings.length})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {report.warnings.map((w, idx) => (
                    <div key={idx} className="p-3 border rounded-lg bg-amber-50">
                      <p className="text-sm text-amber-700">Row {w.row}: {w.reason}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <div className="flex gap-3 justify-end">
            <Button variant="outline" onClick={() => { setReport(null); setFileUrl(''); }}>
              Cancel
            </Button>
            <Button 
              onClick={() => importMutation.mutate(report.groupedMatches)} 
              disabled={importMutation.isPending || report.groupedMatches.length === 0}
              className="gap-2"
            >
              {importMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Import {report.summary.matchedInstallers} Installers
            </Button>
          </div>
        </>
      )}
    </div>
  );
}