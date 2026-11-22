import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Building2, Plus, Search, Mail, Phone, MapPin, ChevronRight, Package, Upload, FileText } from 'lucide-react';
import { toast } from 'sonner';
import VendorFormDialog from '@/components/vendors/VendorFormDialog';
import BulkVendorsUploadDialog from '@/components/vendors/BulkVendorsUploadDialog';
import GeneratePODialog from '@/components/purchasing/GeneratePODialog';
import { useAuth } from '@/lib/AuthContext';

const TRADE_COLORS = {
  Plumbing:    'bg-blue-50 text-blue-700 border-blue-200',
  Electrical:  'bg-amber-50 text-amber-700 border-amber-200',
  HVAC:        'bg-purple-50 text-purple-700 border-purple-200',
  General:     'bg-slate-50 text-slate-700 border-slate-200',
  Tile:        'bg-teal-50 text-teal-700 border-teal-200',
  Carpentry:   'bg-orange-50 text-orange-700 border-orange-200',
  Multiple:    'bg-gray-50 text-gray-700 border-gray-200',
};

export default function PurchasingVendors() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [selectedVendor, setSelectedVendor] = useState(null);
  const [vendorDialog, setVendorDialog] = useState(null);
  const [showBulkUpload, setShowBulkUpload] = useState(false);
  const [showGeneratePO, setShowGeneratePO] = useState(false);

  const { data: vendors = [], isLoading } = useQuery({
    queryKey: ['vendors'],
    queryFn: async () => {
      // Page through the full vendor directory (the platform caps each
      // request at 5,000 records), so the list isn't cut off alphabetically.
      const all = [];
      const limit = 5000;
      let skip = 0;
      for (;;) {
        const page = await base44.entities.Vendor.list('name', limit, skip);
        all.push(...page);
        if (page.length < limit) break;
        skip += limit;
      }
      return all;
    },
    staleTime: 60000,
  });

  const createVendor = useMutation({
    mutationFn: (data) => base44.entities.Vendor.create(data),
    onSuccess: (v) => { queryClient.invalidateQueries({ queryKey: ['vendors'] }); toast.success('Vendor added'); setVendorDialog(null); setSelectedVendor(v); },
  });

  const updateVendor = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Vendor.update(id, data),
    onSuccess: (v, { id }) => { queryClient.invalidateQueries({ queryKey: ['vendors'] }); toast.success('Vendor updated'); setVendorDialog(null); if (selectedVendor?.id === id) setSelectedVendor(v); },
  });

  const deleteVendor = useMutation({
    mutationFn: (id) => base44.entities.Vendor.delete(id),
    onSuccess: (_, id) => { queryClient.invalidateQueries({ queryKey: ['vendors'] }); toast.success('Vendor deleted'); if (selectedVendor?.id === id) setSelectedVendor(null); },
  });

  const isSaving = createVendor.isPending || updateVendor.isPending;

  const handleSaveVendor = (form) => {
    if (vendorDialog && vendorDialog !== 'create') updateVendor.mutate({ id: vendorDialog.id, data: form });
    else createVendor.mutate(form);
  };

  const filtered = vendors.filter(v =>
    !search || v.name.toLowerCase().includes(search.toLowerCase()) ||
    (v.trade || '').toLowerCase().includes(search.toLowerCase()) ||
    (v.region || '').toLowerCase().includes(search.toLowerCase()) ||
    (v.contact_person || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex h-[calc(100vh-80px)] overflow-hidden gap-0">
      {/* Left: Vendor list */}
      <div className="w-80 shrink-0 flex flex-col border-r bg-background overflow-hidden">
        <div className="p-4 border-b">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary" />
              <h1 className="text-lg font-bold">Vendors</h1>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => setShowBulkUpload(true)}>
                <Upload className="w-3.5 h-3.5" /> Bulk Upload
              </Button>
              <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={() => setVendorDialog('create')}>
                <Plus className="w-3.5 h-3.5" /> Add
              </Button>
            </div>
          </div>

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input 
              value={search} 
              onChange={e => setSearch(e.target.value)} 
              placeholder="Search vendors..." 
              className="pl-8 h-8 text-sm" 
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex justify-center py-12"><div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12">
              <Building2 className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">{search ? 'No results' : 'No vendors yet'}</p>
            </div>
          ) : (
            filtered.map(v => {
              const isSelected = selectedVendor?.id === v.id;
              const tradeCls = TRADE_COLORS[v.trade] || TRADE_COLORS.General;

              return (
                <div
                  key={v.id}
                  onClick={() => setSelectedVendor(v)}
                  className={`flex items-center gap-3 px-4 py-3 cursor-pointer border-b hover:bg-muted/30 transition-colors ${isSelected ? 'bg-primary/5 border-l-2 border-l-primary' : ''}`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold truncate">{v.name}</p>
                      {v.trade && <span className={`text-xs font-medium px-1.5 py-0 rounded border ${tradeCls}`}>{v.trade}</span>}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {v.contact_person && <span className="text-xs text-muted-foreground truncate max-w-[150px]">{v.contact_person}</span>}
                      {v.region && <span className="text-xs text-muted-foreground">{v.region}</span>}
                    </div>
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
        {selectedVendor ? (
          <div className="flex flex-col h-full">
            {/* Vendor header */}
            <div className="p-5 border-b bg-muted/20">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold">{selectedVendor.name}</h2>
                    {selectedVendor.trade && <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${TRADE_COLORS[selectedVendor.trade]}`}>{selectedVendor.trade}</span>}
                  </div>
                  {selectedVendor.region && <p className="text-sm text-muted-foreground">{selectedVendor.region}</p>}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={() => setVendorDialog(selectedVendor)}>
                    <Plus className="w-3.5 h-3.5" /> Edit
                  </Button>
                  <Button variant="outline" size="sm" className="gap-1.5 shrink-0 text-destructive hover:text-destructive" onClick={() => deleteVendor.mutate(selectedVendor.id)}>
                    Delete
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
                {selectedVendor.contact_person && <span className="text-sm text-muted-foreground flex items-center gap-1"><Building2 className="w-3.5 h-3.5" />{selectedVendor.contact_person}</span>}
                {selectedVendor.email && <a href={`mailto:${selectedVendor.email}`} className="text-sm text-muted-foreground flex items-center gap-1 hover:text-foreground"><Mail className="w-3.5 h-3.5" />{selectedVendor.email}</a>}
                {selectedVendor.phone && <span className="text-sm text-muted-foreground flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{selectedVendor.phone}</span>}
                {selectedVendor.address && <span className="text-sm text-muted-foreground flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{selectedVendor.address}</span>}
              </div>
              {selectedVendor.notes && <p className="text-xs text-muted-foreground mt-2 pt-2 border-t">{selectedVendor.notes}</p>}
            </div>

            {/* PO Integration Info */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <Card className="p-5 bg-gradient-to-br from-emerald-50 to-teal-50 border-emerald-200">
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center shrink-0">
                  <Package className="w-5 h-5 text-emerald-700" />
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-emerald-900">Purchase Order</h3>
                  <p className="text-sm text-emerald-700 mt-1">
                    Generate a PO for this vendor. Any materials previously associated with this vendor will be auto-populated.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button size="sm" className="gap-2 bg-emerald-700 hover:bg-emerald-800" onClick={() => setShowGeneratePO(true)}>
                      <FileText className="w-4 h-4" /> Generate PO
                    </Button>
                    {selectedVendor.onboarding_status === 'Active' && (
                      <Badge className="bg-blue-100 text-blue-700 border-blue-200">Approved Vendor</Badge>
                    )}
                  </div>
                </div>
              </div>
            </Card>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
            <Building2 className="w-16 h-16 opacity-20 mb-4" />
            <p className="text-sm font-medium">Select a vendor to view details</p>
            <p className="text-xs mt-1">Manage vendors for purchase orders</p>
          </div>
        )}
      </div>

      <VendorFormDialog
        open={!!vendorDialog}
        onClose={() => setVendorDialog(null)}
        onSave={handleSaveVendor}
        vendor={vendorDialog !== 'create' ? vendorDialog : null}
        isSaving={isSaving}
      />

      <BulkVendorsUploadDialog
        open={showBulkUpload}
        onClose={() => setShowBulkUpload(false)}
      />

      <GeneratePODialog
        open={showGeneratePO}
        onClose={() => setShowGeneratePO(false)}
        vendor={selectedVendor}
      />
    </div>
  );
}