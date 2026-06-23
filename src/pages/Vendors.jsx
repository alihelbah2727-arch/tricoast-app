import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Building2, Plus, Search, Upload, ChevronRight, GitBranch } from 'lucide-react';

const COMPLIANCE_STYLES = {
  Active:  'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Expired: 'bg-red-50 text-red-700 border-red-200',
};
import { toast } from 'sonner';
import SubcontractorFormDialog from '@/components/subcontractors/SubcontractorFormDialog';
import SubcontractorDetailPanel from '@/components/subcontractors/SubcontractorDetailPanel';
import BulkSubcontractorsUploadDialog from '@/components/subcontractors/BulkSubcontractorsUploadDialog';

const TRADE_COLORS = {
  Plumbing:    'bg-blue-50 text-blue-700 border-blue-200',
  Electrical:  'bg-amber-50 text-amber-700 border-amber-200',
  HVAC:        'bg-purple-50 text-purple-700 border-purple-200',
  General:     'bg-slate-50 text-slate-700 border-slate-200',
  Tile:        'bg-teal-50 text-teal-700 border-teal-200',
  Carpentry:   'bg-orange-50 text-orange-700 border-orange-200',
  Multiple:    'bg-gray-50 text-gray-700 border-gray-200',
};

export default function Vendors() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [formDialog, setFormDialog] = useState(null); // null | 'create' | subcontractor obj
  const [bulkDialog, setBulkDialog] = useState(false);

  const { data: subcontractors = [], isLoading } = useQuery({
    queryKey: ['subcontractors'],
    queryFn: () => base44.entities.Subcontractor.list('name', 500),
  });

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.Subcontractor.create(data),
    onSuccess: (s) => {
      queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
      toast.success('Subcontractor added');
      setFormDialog(null);
      setSelected(s);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Subcontractor.update(id, data),
    onSuccess: (s, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
      toast.success('Subcontractor updated');
      setFormDialog(null);
      if (selected?.id === id) setSelected(s);
    },
  });

  const handleSave = (form) => {
    if (formDialog && formDialog !== 'create') {
      updateMutation.mutate({ id: formDialog.id, data: form });
    } else {
      createMutation.mutate(form);
    }
  };

  const bulkMutation = useMutation({
    mutationFn: (rows) => Promise.all(rows.map(row => base44.entities.Subcontractor.create(row))),
    onSuccess: (results) => {
      queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
      toast.success(`${results.length} subcontractor(s) imported successfully`);
      setBulkDialog(false);
    },
    onError: () => toast.error('Some records failed to import'),
  });

  const filtered = subcontractors.filter(s =>
    !search ||
    s.name?.toLowerCase().includes(search.toLowerCase()) ||
    (s.trade || '').toLowerCase().includes(search.toLowerCase()) ||
    (s.region || '').toLowerCase().includes(search.toLowerCase())
  );

  // Build display order: parents first, then their children indented beneath them
  const parents = filtered.filter(s => !s.parent_subcontractor_id);
  const orderedList = [];
  parents.forEach(parent => {
    orderedList.push({ ...parent, _isChild: false });
    const children = filtered.filter(s => s.parent_subcontractor_id === parent.id);
    children.forEach(child => orderedList.push({ ...child, _isChild: true }));
  });
  // Also include any children whose parent is filtered out (show them at top-level)
  const orphanChildren = filtered.filter(s => s.parent_subcontractor_id && !parents.some(p => p.id === s.parent_subcontractor_id));
  orphanChildren.forEach(c => orderedList.push({ ...c, _isChild: false }));

  return (
    <div className="flex h-[calc(100vh-80px)] overflow-hidden gap-0">
      {/* Left: Subcontractor list */}
      <div className="w-80 shrink-0 flex flex-col border-r bg-background overflow-hidden">
        <div className="p-4 border-b">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary" />
              <h1 className="text-lg font-bold">Subcontractors</h1>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => setBulkDialog(true)}>
                <Upload className="w-3.5 h-3.5" /> Bulk
              </Button>
              <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={() => setFormDialog('create')}>
                <Plus className="w-3.5 h-3.5" /> Add
              </Button>
            </div>
          </div>

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search subcontractors..." className="pl-8 h-8 text-sm" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex justify-center py-12"><div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12">
              <Building2 className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">{search ? 'No results' : 'No subcontractors yet'}</p>
            </div>
          ) : (
            orderedList.map(s => {
              const isSelected = selected?.id === s.id;
              const tradeCls = TRADE_COLORS[s.trade] || TRADE_COLORS.General;
              return (
                <div
                  key={s.id}
                  onClick={() => setSelected(s)}
                  className={`flex items-center gap-3 cursor-pointer border-b hover:bg-muted/30 transition-colors ${isSelected ? 'bg-primary/5 border-l-2 border-l-primary' : ''} ${s._isChild ? 'pl-8 pr-4 py-2.5 bg-muted/10' : 'px-4 py-3'}`}
                >
                  {s._isChild && <GitBranch className="w-3.5 h-3.5 text-muted-foreground shrink-0 -ml-1" />}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className={`truncate ${s._isChild ? 'text-sm' : 'text-sm font-semibold'}`}>{s.name}</p>
                      {s.onboarding_status === 'Onboarding' && (
                        <span className="text-xs font-medium px-1.5 py-0 rounded-full bg-blue-50 text-blue-700 border border-blue-200">Onboarding</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {s.trade && <span className={`text-xs font-medium px-1.5 py-0 rounded border ${tradeCls}`}>{s.trade}</span>}
                      {s.compliance_status && <span className={`text-xs font-medium px-1.5 py-0 rounded border ${COMPLIANCE_STYLES[s.compliance_status] || COMPLIANCE_STYLES.Pending}`}>{s.compliance_status}</span>}
                      {s.region && <span className="text-xs text-muted-foreground">{s.region}</span>}
                    </div>
                    {s.installer_name && (
                      <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                        <span className="font-medium">Lead Tech:</span> {s.installer_name}{s.installer_trade ? ` · ${s.installer_trade}` : ''}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right: detail panel */}
      <div className="flex-1 overflow-hidden bg-background">
        {selected ? (
          <SubcontractorDetailPanel
            subcontractor={subcontractors.find(s => s.id === selected.id) || selected}
            onEdit={(s) => setFormDialog(s)}
            onClose={() => setSelected(null)}
            allSubcontractors={subcontractors}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
            <Building2 className="w-16 h-16 opacity-20 mb-4" />
            <p className="text-sm font-medium">Select a subcontractor to view details</p>
            <p className="text-xs mt-1">Manage contacts, documents, and certifications</p>
          </div>
        )}
      </div>

      <BulkSubcontractorsUploadDialog
        open={bulkDialog}
        onClose={() => setBulkDialog(false)}
        onSave={(rows) => {
          const resolved = rows.map(({ parent_company_name, ...row }) => {
            if (parent_company_name) {
              const parent = subcontractors.find(s => s.name.toLowerCase() === parent_company_name.toLowerCase());
              if (parent) row.parent_subcontractor_id = parent.id;
            }
            return row;
          });
          bulkMutation.mutate(resolved);
        }}
        isSaving={bulkMutation.isPending}
        subcontractors={subcontractors}
      />

      <SubcontractorFormDialog
        open={!!formDialog}
        onClose={() => setFormDialog(null)}
        onSave={handleSave}
        subcontractor={formDialog !== 'create' ? formDialog : null}
        isSaving={createMutation.isPending || updateMutation.isPending}
      />
    </div>
  );
}