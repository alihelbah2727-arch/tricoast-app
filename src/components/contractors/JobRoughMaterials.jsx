import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { ChevronDown, ChevronUp, Package2, Camera, Loader2, X, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';

const NOT_RECEIVED_REASONS = [
  'Wrong Item',
  'Damaged',
  'Missing / Not Delivered',
  'Incorrect Quantity',
  'Other',
];

function MaterialRow({ item }) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [uploadingIdx, setUploadingIdx] = useState(null);

  const update = async (patch) => {
    setSaving(true);
    await base44.entities.RoughMaterialItem.update(item.id, patch);
    queryClient.invalidateQueries({ queryKey: ['roughItems'] });
    setSaving(false);
  };

  const handleStatus = async (status) => {
    if (status === 'yes') {
      await update({ received_status: 'yes', not_received_reason: null, not_received_photos: [] });
    } else {
      await update({ received_status: 'no' });
    }
  };

  const handleReason = async (reason) => {
    await update({ not_received_reason: reason });
  };

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploadingIdx(true);
    const urls = await Promise.all(files.map(f => base44.integrations.Core.UploadFile({ file: f }).then(r => r.file_url)));
    const existing = item.not_received_photos || [];
    await update({ not_received_photos: [...existing, ...urls] });
    setUploadingIdx(false);
  };

  const handleRemovePhoto = async (url) => {
    const updated = (item.not_received_photos || []).filter(u => u !== url);
    await update({ not_received_photos: updated });
  };

  const isNo = item.received_status === 'no';
  const isYes = item.received_status === 'yes';

  return (
    <div className={`border-b last:border-0 px-3 py-3 ${isYes ? 'bg-emerald-50/50' : isNo ? 'bg-red-50/50' : 'bg-white'}`}>
      {/* Main row */}
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-foreground">{item.description}</p>
          <div className="flex flex-wrap gap-2 mt-0.5 text-xs text-muted-foreground">
            {item.sku && <span className="font-mono">{item.sku}</span>}
            {item.colour && <span>Colour: {item.colour}</span>}
            {(item.store_qty > 0 || item.shop_qty > 0) && (
              <span>Qty: {(item.store_qty || 0) + (item.shop_qty || 0)}</span>
            )}
          </div>
        </div>
        {/* Yes / No toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => !saving && handleStatus('yes')}
            disabled={saving}
            className={`px-3 py-1 rounded-l-full rounded-r-sm text-xs font-semibold border transition-colors ${
              isYes
                ? 'bg-emerald-500 text-white border-emerald-500'
                : 'bg-white text-muted-foreground border-border hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300'
            }`}
          >
            Yes
          </button>
          <button
            onClick={() => !saving && handleStatus('no')}
            disabled={saving}
            className={`px-3 py-1 rounded-r-full rounded-l-sm text-xs font-semibold border transition-colors ${
              isNo
                ? 'bg-red-500 text-white border-red-500'
                : 'bg-white text-muted-foreground border-border hover:bg-red-50 hover:text-red-600 hover:border-red-300'
            }`}
          >
            No
          </button>
          {saving && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
        </div>
      </div>

      {/* "No" expansion: reason + photos */}
      {isNo && (
        <div className="mt-3 ml-0 space-y-2.5 pl-1">
          {/* Reason dropdown */}
          <div>
            <label className="text-xs text-red-700 font-medium mb-1 block">Reason</label>
            <select
              className="w-full border border-red-200 rounded-md px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-red-400"
              value={item.not_received_reason || ''}
              onChange={e => handleReason(e.target.value)}
            >
              <option value="">Select a reason...</option>
              {NOT_RECEIVED_REASONS.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          {/* Photo upload */}
          <div>
            <label className="text-xs text-red-700 font-medium mb-1 block">Photos</label>
            {(item.not_received_photos || []).length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {item.not_received_photos.map(url => (
                  <div key={url} className="relative group w-16 h-16 rounded-lg overflow-hidden border border-red-200">
                    <img src={url} alt="issue" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                      <a href={url} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="w-3.5 h-3.5 text-white" />
                      </a>
                      <button onClick={() => handleRemovePhoto(url)}>
                        <X className="w-3.5 h-3.5 text-white" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <label className="cursor-pointer">
              <input type="file" accept="image/*" multiple className="hidden" onChange={handlePhotoUpload} disabled={!!uploadingIdx} />
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-dashed border-red-300 rounded-lg text-xs text-red-600 hover:bg-red-50 transition-colors">
                {uploadingIdx ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                {uploadingIdx ? 'Uploading...' : 'Add photos'}
              </div>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

export default function JobRoughMaterials({ quoteId }) {
  const [open, setOpen] = useState(false);

  const { data: roughList } = useQuery({
    queryKey: ['roughList', quoteId],
    queryFn: async () => {
      const lists = await base44.entities.RoughMaterialList.filter({ quote_id: quoteId });
      return lists[0] || null;
    },
    enabled: !!quoteId,
  });

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['roughItems', roughList?.id],
    queryFn: () => base44.entities.RoughMaterialItem.filter({ list_id: roughList.id }, 'sort_order', 200),
    enabled: !!roughList?.id && open,
  });

  if (!roughList) return null;

  const receivedCount = items.filter(i => i.received_status === 'yes').length;
  const issueCount = items.filter(i => i.received_status === 'no').length;

  return (
    <div className="border-t">
      <button
        className="w-full flex items-center justify-between px-5 py-3 hover:bg-muted/20 transition-colors text-left"
        onClick={() => setOpen(v => !v)}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <Package2 className="w-4 h-4 text-purple-600" />
          <span className="text-sm font-semibold text-purple-800">Rough Materials List</span>
          <span className="text-xs text-purple-600 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded-full">
            {roughList.item_count || '?'} items
          </span>
          {open && receivedCount > 0 && (
            <span className="text-xs text-emerald-600 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
              {receivedCount} received
            </span>
          )}
          {open && issueCount > 0 && (
            <span className="text-xs text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded-full">
              {issueCount} issue{issueCount > 1 ? 's' : ''}
            </span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-4 bg-purple-50/40">
          {isLoading ? (
            <div className="py-4 flex justify-center">
              <div className="w-5 h-5 border-2 border-purple-300 border-t-purple-600 rounded-full animate-spin" />
            </div>
          ) : (
            <div className="border rounded-lg overflow-hidden bg-white divide-y-0">
              {items.map(item => (
                <MaterialRow key={item.id} item={item} />
              ))}
              <p className="text-xs text-muted-foreground px-3 py-2 border-t bg-white">{items.length} items total</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}