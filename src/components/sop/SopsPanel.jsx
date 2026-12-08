import React, { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { sopByKey, roleLabel } from '@/lib/sopRegistry';
import { ChevronRight, BookOpen } from 'lucide-react';
import { Card } from '@/components/ui/card';
import SopPageView from '@/components/sop/SopPageView';
import SopAssignDialog from '@/components/sop/SopAssignDialog';
import SOPManageList from '@/components/sop/SOPManageList';

export default function SopsPanel() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [entries, setEntries] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [openEntry, setOpenEntry] = React.useState(null);
  const [dialog, setDialog] = React.useState({ open: false, module: null, record: null });

  const load = React.useCallback(async () => {
    const page = await base44.entities.SopLibraryEntry.list({ sort: 'created_date', limit: 200 });
    setEntries(page?.items ?? []);
    setLoading(false);
  }, []);

  React.useEffect(() => { load(); }, [load]);

  if (openEntry) {
    return <SopPageView record={openEntry} module={sopByKey(openEntry.sop_key)} onBack={() => setOpenEntry(null)} />;
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-semibold text-foreground">Standard Operating Procedures</h2>
        <p className="text-xs text-muted-foreground">Procedures published for your role ({roleLabel(user?.role)}).</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="w-6 h-6 border-[3px] border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : entries.length === 0 ? (
        <Card className="p-8 text-center">
          <BookOpen className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">No SOPs have been published for your role yet.</p>
        </Card>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {entries.map((entry) => (
            <button
              key={entry.id}
              onClick={() => setOpenEntry(entry)}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-left transition hover:border-primary/50 hover:shadow-sm"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{entry.title}</p>
                <p className="text-xs text-muted-foreground truncate">{entry.notes || entry.category}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
            </button>
          ))}
        </div>
      )}

      {isAdmin && (
        <SOPManageList
          entries={entries}
          onEdit={(module, record) => setDialog({ open: true, module, record })}
          onRefresh={load}
        />
      )}

      <SopAssignDialog
        open={dialog.open}
        module={dialog.module}
        record={dialog.record}
        onClose={() => setDialog({ open: false, module: null, record: null })}
        onSaved={() => {
          setDialog({ open: false, module: null, record: null });
          load();
        }}
      />
    </div>
  );
}