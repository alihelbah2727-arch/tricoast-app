import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Image as ImageIcon, Loader2, Upload, Download, CheckSquare, X } from 'lucide-react';
import { toast } from 'sonner';
import AttachmentLightbox from '@/components/quote/AttachmentLightbox';
import { isImageFile } from '@/lib/jobAttachments';

/**
 * Thumbnails are only mounted once their tile is close to the viewport, so a
 * job with dozens of site photos no longer blocks the panel with image loads.
 */
function LazyThumb({ url, alt }) {
  const holderRef = useRef(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (show) return;
    const el = holderRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setShow(true); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) { setShow(true); io.disconnect(); }
    }, { rootMargin: '250px' });
    io.observe(el);
    return () => io.disconnect();
  }, [show]);

  return (
    <div ref={holderRef} className="w-full h-16 bg-muted/30 flex items-center justify-center overflow-hidden">
      {show ? (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="w-full h-16 object-cover group-hover:opacity-90 transition-opacity"
        />
      ) : (
        <ImageIcon className="w-4 h-4 text-muted-foreground/40" />
      )}
    </div>
  );
}

export default function ScopeAttachmentsSection({ attachments = [], onUpload, onDelete, quoteNumber = '' }) {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [uploadType, setUploadType] = useState('Photo');
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [lightbox, setLightbox] = useState(null); // { images, index }

  const toggle = (id) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const cancelSelection = () => { setSelecting(false); setSelected(new Set()); };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      await onUpload?.(file, uploadType);
    } finally {
      setUploading(false);
    }
  };

  const downloadSelected = async () => {
    const files = attachments.filter(f => selected.has(f.id));
    if (files.length === 0) { toast.error('No files selected'); return; }
    const imgs = files.filter(isImageFile);
    const docs = files.filter(f => !isImageFile(f));

    // Documents (PDFs, PO uploads) download as-is; pictures are compiled into a single PDF.
    docs.forEach(f => {
      const a = document.createElement('a');
      a.href = f.file_url;
      a.download = f.file_name || '';
      a.target = '_blank';
      a.rel = 'noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    });

    if (imgs.length === 0) { cancelSelection(); return; }

    setDownloading(true);
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 36;

      for (let i = 0; i < imgs.length; i++) {
        if (i > 0) pdf.addPage();
        const img = imgs[i];
        const resp = await fetch(img.file_url);
        const blob = await resp.blob();
        const dataUrl = await new Promise(res => {
          const reader = new FileReader();
          reader.onloadend = () => res(reader.result);
          reader.readAsDataURL(blob);
        });
        const maxW = pageW - margin * 2;
        const maxH = pageH - margin * 2 - 30;
        pdf.addImage(dataUrl, 'JPEG', margin, margin + 20, maxW, maxH, undefined, 'FAST');
        pdf.setFontSize(9);
        pdf.setTextColor(100);
        pdf.text(img.file_name || `Image ${i + 1}`, margin, margin + 12);
      }
      pdf.save(`${quoteNumber || 'quote'}-site-photos.pdf`);
      cancelSelection();
    } catch (e) {
      toast.error('Failed to generate PDF');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mt-4 border rounded-xl bg-white shadow-sm overflow-hidden">
      <div className="flex items-center justify-between p-4">
        <span className="flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-secondary" />
          <span className="text-sm font-bold text-foreground">Site Photos &amp; Documents</span>
          <span className="text-xs text-muted-foreground">{attachments.length} file{attachments.length !== 1 ? 's' : ''}</span>
        </span>
        {attachments.length > 0 && (
          selecting ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">{selected.size} selected</span>
              <Button size="sm" variant="outline" className="h-7 text-xs px-2 gap-1"
                onClick={downloadSelected}
                disabled={selected.size === 0 || downloading}
              >
                {downloading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                Download Selected
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs px-2" onClick={cancelSelection}>Cancel</Button>
            </div>
          ) : (
            <Button size="sm" variant="outline" className="h-7 text-xs px-2 gap-1" onClick={() => setSelecting(true)}>
              <CheckSquare className="w-3 h-3" /> Select to Download
            </Button>
          )
        )}
      </div>

      <div className="border-t p-4 space-y-3">
        <div className="flex items-center gap-2">
          <select
            className="text-xs border border-input rounded px-2 py-1.5 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
            value={uploadType}
            onChange={e => setUploadType(e.target.value)}
          >
            <option value="Photo">Site Photo</option>
            <option value="Drawing">Permit / Drawing</option>
            <option value="Other">Other Document</option>
          </select>
          <label className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border cursor-pointer transition-colors ${uploading ? 'opacity-50 pointer-events-none' : 'hover:bg-muted/40 border-input'}`}>
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            {uploading ? 'Uploading...' : 'Upload File'}
            <input type="file" className="hidden" accept="image/*,.pdf,.doc,.docx" onChange={handleUpload} />
          </label>
        </div>

        {attachments.length === 0 ? (
          <p className="text-xs text-muted-foreground italic">No files attached yet.</p>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {attachments.map((file, fileIdx) => {
              const isImg = isImageFile(file);
              const isPdf = file.file_type === 'application/pdf' || /\.pdf$/i.test(file.file_name || '');
              const isSelected = selected.has(file.id);
              const fromPo = file.source === 'purchase_order';
              return (
                <div key={file.id} className={`relative group rounded-lg overflow-hidden border transition-colors ${selecting && isImg ? (isSelected ? 'border-primary ring-2 ring-primary/40' : 'border-border/50 hover:border-primary/50') : 'border-border/50 hover:border-primary/50'}`}>
                  <button
                    className="w-full text-left"
                    onClick={() => selecting ? toggle(file.id) : setLightbox({ images: attachments, index: fileIdx })}
                  >
                    {isImg ? (
                      <LazyThumb url={file.file_url} alt={file.file_name} />
                    ) : (
                      <div className="w-full h-16 bg-muted/40 flex flex-col items-center justify-center gap-1">
                        <ImageIcon className="w-4 h-4 text-muted-foreground" />
                        <span className="text-[10px] text-muted-foreground truncate px-1 w-full text-center">{isPdf ? '📄' : '📎'} {file.file_name}</span>
                      </div>
                    )}
                  </button>
                  {selecting && isImg && (
                    <div className={`absolute top-1 left-1 w-4 h-4 rounded border-2 flex items-center justify-center ${isSelected ? 'bg-primary border-primary' : 'bg-white/80 border-gray-400'}`}>
                      {isSelected && <span className="text-white text-[9px] font-bold">✓</span>}
                    </div>
                  )}
                  {!selecting && (file.trade || file.attachment_type) && (
                    <span className="absolute top-1 left-1 text-[9px] bg-black/50 text-white px-1 py-0.5 rounded font-medium">
                      {file.trade || file.attachment_type}
                    </span>
                  )}
                  {!selecting && !fromPo && (
                    <button
                      onClick={() => onDelete?.(file)}
                      className="absolute top-1 right-1 hidden group-hover:flex items-center justify-center w-5 h-5 bg-destructive text-white rounded-full text-xs"
                      title="Remove"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {lightbox && (
        <AttachmentLightbox
          attachments={lightbox.images}
          startIndex={lightbox.index}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}