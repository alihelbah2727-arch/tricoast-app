import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Pencil, Mail, Phone, MapPin, UserCircle, FileText, ExternalLink, X, Upload, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

const TRADE_COLORS = {
  Plumbing:    'bg-blue-50 text-blue-700',
  Electrical:  'bg-amber-50 text-amber-700',
  HVAC:        'bg-purple-50 text-purple-700',
  General:     'bg-slate-50 text-slate-700',
  Tile:        'bg-teal-50 text-teal-700',
  Carpentry:   'bg-orange-50 text-orange-700',
  Multiple:    'bg-gray-50 text-gray-700',
};

export default function SubcontractorDetailPanel({ subcontractor, onEdit, onClose }) {
  const queryClient = useQueryClient();
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docLabel, setDocLabel] = useState('');

  const updateMutation = useMutation({
    mutationFn: (data) => base44.entities.Subcontractor.update(subcontractor.id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['subcontractors'] }),
  });

  const handleDocUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploadingDoc(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    const newDoc = {
      name: file.name,
      label: docLabel || file.name,
      url: file_url,
      file_type: file.type,
      uploaded_date: new Date().toISOString(),
    };
    const updatedDocs = [...(subcontractor.documents || []), newDoc];
    updateMutation.mutate({ documents: updatedDocs });
    setDocLabel('');
    setUploadingDoc(false);
    toast.success('Document uploaded');
  };

  const removeDoc = (idx) => {
    const updatedDocs = (subcontractor.documents || []).filter((_, i) => i !== idx);
    updateMutation.mutate({ documents: updatedDocs });
  };

  const tradeCls = TRADE_COLORS[subcontractor.trade] || TRADE_COLORS.General;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-5 border-b bg-muted/20">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold">{subcontractor.name}</h2>
              {subcontractor.trade && (
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${tradeCls}`}>{subcontractor.trade}</span>
              )}
              {subcontractor.onboarding_status === 'Onboarding' && (
                <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-xs">Onboarding</Badge>
              )}
            </div>
            {subcontractor.region && <p className="text-sm text-muted-foreground mt-0.5">{subcontractor.region}</p>}
          </div>
          <div className="flex gap-2 shrink-0">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onEdit(subcontractor)}>
              <Pencil className="w-3.5 h-3.5" /> Edit
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
          {subcontractor.contact_person && (
            <span className="text-sm text-muted-foreground flex items-center gap-1">
              <UserCircle className="w-3.5 h-3.5" />{subcontractor.contact_person}
            </span>
          )}
          {subcontractor.email && (
            <a href={`mailto:${subcontractor.email}`} className="text-sm text-muted-foreground flex items-center gap-1 hover:text-foreground">
              <Mail className="w-3.5 h-3.5" />{subcontractor.email}
            </a>
          )}
          {subcontractor.phone && (
            <span className="text-sm text-muted-foreground flex items-center gap-1">
              <Phone className="w-3.5 h-3.5" />{subcontractor.phone}
            </span>
          )}
          {subcontractor.address && (
            <span className="text-sm text-muted-foreground flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />{subcontractor.address}
            </span>
          )}
        </div>
        {subcontractor.notes && (
          <p className="text-xs text-muted-foreground mt-2 pt-2 border-t">{subcontractor.notes}</p>
        )}
      </div>

      {/* Documents */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-1.5">
            <FileText className="w-4 h-4" /> Documents &amp; Certifications
          </h3>

          {(subcontractor.documents || []).length === 0 ? (
            <p className="text-sm text-muted-foreground italic">No documents uploaded yet.</p>
          ) : (
            <div className="space-y-2 mb-4">
              {(subcontractor.documents || []).map((doc, idx) => (
                <div key={idx} className="flex items-center gap-2 p-2.5 rounded-lg border bg-muted/20 text-sm">
                  <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{doc.label || doc.name}</p>
                    {doc.uploaded_date && (
                      <p className="text-xs text-muted-foreground">
                        {format(new Date(doc.uploaded_date), 'MMM d, yyyy')}
                      </p>
                    )}
                  </div>
                  <a href={doc.url} target="_blank" rel="noreferrer" className="text-primary hover:text-primary/80 shrink-0">
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button onClick={() => removeDoc(idx)} className="text-destructive hover:text-destructive/80 shrink-0">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              className="flex-1 h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={docLabel}
              onChange={e => setDocLabel(e.target.value)}
              placeholder="Label (e.g. Insurance, WSIB)"
            />
            <label className={`flex items-center gap-1.5 px-3 py-2 rounded-md border text-sm cursor-pointer transition-colors ${uploadingDoc ? 'opacity-50 pointer-events-none' : 'hover:bg-muted/60'}`}>
              {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              Upload
              <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={handleDocUpload} />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}