import React, { useState } from 'react';
import { CheckCircle2, XCircle, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function ManifestEntityTable({ manifest, onPreview }) {
  const [filter, setFilter] = useState('');
  const rows = (manifest.entities || [])
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .filter((e) => e.name.toLowerCase().includes(filter.toLowerCase()));
  const total = manifest.totals?.records ?? rows.reduce((s, e) => s + e.records, 0);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-medium">{(manifest.entities || []).length} entities</span>
        <span className="text-muted-foreground">{Number(total).toLocaleString()} records</span>
        <span className={manifest.verification_status === 'verified' ? 'text-emerald-700' : 'text-red-700'}>
          Manifest {manifest.verification_status || 'unknown'}
        </span>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter entities…"
          className="ml-auto rounded-md border border-input bg-background px-2 py-1 text-xs"
        />
      </div>
      <div className="max-h-72 overflow-auto rounded-md border">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground sticky top-0">
            <tr>
              <th className="text-left font-medium p-2">Entity</th>
              <th className="text-right font-medium p-2">Records</th>
              <th className="text-right font-medium p-2">Parts</th>
              <th className="text-left font-medium p-2">Verified</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.name} className="border-t">
                <td className="p-2">{e.name}</td>
                <td className="p-2 text-right">{e.records.toLocaleString()}</td>
                <td className="p-2 text-right">{e.parts}</td>
                <td className="p-2">
                  {e.verified ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-3.5 h-3.5" /> Verified</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-red-700"><XCircle className="w-3.5 h-3.5" /> Not verified</span>
                  )}
                </td>
                <td className="p-2 text-right">
                  <Button variant="ghost" size="sm" className="h-6 px-2" disabled={!e.records} onClick={() => onPreview(e.name)}>
                    <Eye className="w-3.5 h-3.5" /> Preview
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}