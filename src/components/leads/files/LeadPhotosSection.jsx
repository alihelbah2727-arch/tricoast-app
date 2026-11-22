// Photos section of the Lead Details Files tab — lead photo uploads plus photo
// links parsed out of the lead email, with transfer-to-quote selection.
import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Loader2, Upload, ExternalLink, Trash2, Image as ImageIcon, ArrowUpRight } from 'lucide-react';
import { toast } from 'sonner';

export default function LeadPhotosSection({
  lead,
  onLeadUpdate,
  canTransferToQuote,
  quoteNumber,
  onToggleSelect,
  isSelected,
  onTransfer,
  transferring,
}) {
  const [uploading, setUploading] = useState(false);
  const photos = lead.project_photos || [];
  const photoLinks = lead.project_photo_urls || [];
  const selectedPhotoCount = photos.filter(p => isSelected(p.url)).length;

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploading(true);
    const existing = lead.project_photos || [];
    const newPhotos = [];
    for (const file of files) {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      newPhotos.push({ url: file_url, name: file.name });
    }
    await base44.entities.Lead.update(lead.id, { project_photos: [...existing, ...newPhotos] });
    onLeadUpdate();
    setUploading(false);
    toast.success(`${newPhotos.length} photo(s) uploaded`);
    e.target.value = '';
  };

  const handleDelete = async (idx) => {
    const updated = (lead.project_photos || []).filter((_, i) => i !== idx);
    await base44.entities.Lead.update(lead.id, { project_photos: updated });
    onLeadUpdate();
  };

  return (
    <section className="rounded-xl border border-border">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
        <ImageIcon className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold">Photos</h3>
        <span className="text-xs text-muted-foreground">
          {photos.length} uploaded{photoLinks.length ? ` · ${photoLinks.length} link(s) from email` : ''}
        </span>
      </div>

      <div className="p-4 space-y-3">
        <label className={`flex items-center justify-center gap-2 w-full border-2 border-dashed rounded-xl p-4 cursor-pointer transition-colors hover:border-primary/50 hover:bg-primary/5 ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
          <input type="file" accept="image/*" multiple className="hidden" onChange={handleUpload} />
          {uploading ? (
            <><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /><span className="text-sm text-muted-foreground">Uploading...</span></>
          ) : (
            <><Upload className="w-4 h-4 text-muted-foreground" /><span className="text-sm text-muted-foreground">Click to upload project photos</span></>
          )}
        </label>

        {photos.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">No photos uploaded yet.</p>
        ) : (
          <>
            {canTransferToQuote && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-700">
                Click photos to select them, then transfer to quote <strong>{quoteNumber}</strong>.
              </div>
            )}
            <div className="grid grid-cols-3 gap-3">
              {photos.map((photo, i) => {
                const selected = isSelected(photo.url);
                return (
                  <div
                    key={i}
                    className={`relative group rounded-lg overflow-hidden border bg-muted aspect-square cursor-pointer transition-all ${selected ? 'ring-2 ring-primary ring-offset-1' : ''}`}
                    onClick={() => canTransferToQuote && onToggleSelect({ url: photo.url, name: photo.name, content_type: 'image/jpeg' })}
                  >
                    <img src={photo.url} alt={photo.name} className="w-full h-full object-cover" />
                    {selected && (
                      <div className="absolute top-1.5 right-1.5 w-5 h-5 bg-primary rounded-full flex items-center justify-center">
                        <span className="text-white text-[10px] font-bold">✓</span>
                      </div>
                    )}
                    <div
                      className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2"
                      onClick={e => e.stopPropagation()}
                    >
                      <a href={photo.url} target="_blank" rel="noopener noreferrer" className="p-1.5 bg-white/20 rounded-lg hover:bg-white/40 transition-colors">
                        <ExternalLink className="w-4 h-4 text-white" />
                      </a>
                      <button onClick={() => handleDelete(i)} className="p-1.5 bg-white/20 rounded-lg hover:bg-red-500/70 transition-colors">
                        <Trash2 className="w-4 h-4 text-white" />
                      </button>
                    </div>
                    <p className="absolute bottom-0 left-0 right-0 px-2 py-1 text-xs text-white bg-black/40 truncate">{photo.name}</p>
                  </div>
                );
              })}
            </div>
            {canTransferToQuote && selectedPhotoCount > 0 && (
              <Button onClick={onTransfer} disabled={transferring} size="sm" className="w-full gap-2">
                {transferring ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
                {transferring ? 'Transferring...' : `Transfer ${selectedPhotoCount} photo(s) to Quote`}
              </Button>
            )}
          </>
        )}

        {photoLinks.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-muted-foreground mb-2">Links from Email</p>
            <div className="space-y-1">
              {photoLinks.map((url, i) => (
                <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-xs text-primary hover:underline">
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" /> {url}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}