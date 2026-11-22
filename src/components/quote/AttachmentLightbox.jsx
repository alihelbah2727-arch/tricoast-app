import React, { useEffect, useCallback, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ExternalLink, FileText } from 'lucide-react';

const isHeic = (att) => /\.(heic|heif)$/i.test(att.file_name || '') || att.file_type === 'image/heic' || att.file_type === 'image/heif';
const isImage = (att) => isHeic(att) || att.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(att.file_name || '');
const isPDF = (att) => att.file_type === 'application/pdf' || /\.pdf$/i.test(att.file_name || '');

function HeicImage({ src, alt, className }) {
  const [convertedSrc, setConvertedSrc] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let objectUrl = null;
    async function convert() {
      try {
        const res = await fetch(src);
        const blob = await res.blob();
        const heic2any = (await import('heic2any')).default;
        const converted = await heic2any({ blob, toType: 'image/jpeg', quality: 0.85 });
        objectUrl = URL.createObjectURL(converted);
        setConvertedSrc(objectUrl);
      } catch {
        setError(true);
      }
    }
    convert();
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [src]);

  if (error) return <p className="text-white/60 text-sm">Unable to render HEIC image. <a href={src} target="_blank" rel="noopener noreferrer" className="underline">Download</a></p>;
  if (!convertedSrc) return <div className="w-16 h-16 rounded-full border-4 border-white/20 border-t-white animate-spin" />;
  return <img src={convertedSrc} alt={alt} className={className} />;
}

export default function AttachmentLightbox({ attachments, startIndex, onClose }) {
  const [current, setCurrent] = React.useState(startIndex ?? 0);
  const att = attachments[current];

  const prev = useCallback(() => setCurrent(i => (i - 1 + attachments.length) % attachments.length), [attachments.length]);
  const next = useCallback(() => setCurrent(i => (i + 1) % attachments.length), [attachments.length]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [prev, next, onClose]);

  if (!att) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center"
      onClick={onClose}
    >
      {/* Close */}
      <button
        className="absolute top-4 right-4 text-white/80 hover:text-white bg-black/40 rounded-full p-2 z-10"
        onClick={onClose}
      >
        <X className="w-5 h-5" />
      </button>

      {/* Counter */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 text-white/70 text-sm bg-black/40 px-3 py-1 rounded-full">
        {current + 1} / {attachments.length}
      </div>

      {/* Prev */}
      {attachments.length > 1 && (
        <button
          className="absolute left-3 top-1/2 -translate-y-1/2 text-white/80 hover:text-white bg-black/40 rounded-full p-3 z-10"
          onClick={e => { e.stopPropagation(); prev(); }}
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}

      {/* Content */}
      <div
        className="max-w-5xl max-h-[85vh] w-full mx-16 flex flex-col items-center gap-3"
        onClick={e => e.stopPropagation()}
      >
        {isImage(att) ? (
          isHeic(att) ? (
            <HeicImage src={att.file_url} alt={att.file_name} className="max-h-[75vh] max-w-full object-contain rounded-lg shadow-2xl" />
          ) : (
            <img src={att.file_url} alt={att.file_name} className="max-h-[75vh] max-w-full object-contain rounded-lg shadow-2xl" />
          )
        ) : isPDF(att) ? (
          <iframe
            src={att.file_url}
            title={att.file_name}
            className="w-full h-[75vh] rounded-lg bg-white"
          />
        ) : (
          <div className="flex flex-col items-center gap-4 py-16">
            <FileText className="w-16 h-16 text-white/50" />
            <p className="text-white/80 text-sm">{att.file_name}</p>
            <a
              href={att.file_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-sm transition-colors"
            >
              <ExternalLink className="w-4 h-4" /> Open File
            </a>
          </div>
        )}

        {/* Filename */}
        <p className="text-white/70 text-sm truncate max-w-full px-4">{att.file_name}</p>

        {/* Thumbnail strip */}
        {attachments.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1 px-2 max-w-full">
            {attachments.map((a, i) => (
              <button
                key={a.id}
                onClick={() => setCurrent(i)}
                className={`shrink-0 w-12 h-12 rounded-md overflow-hidden border-2 transition-all ${i === current ? 'border-primary' : 'border-white/20 opacity-60 hover:opacity-100'}`}
              >
                {isImage(a) ? (
                  isHeic(a) ? (
                    <HeicImage src={a.file_url} alt={a.file_name} className="w-full h-full object-cover" />
                  ) : (
                    <img src={a.file_url} alt={a.file_name} className="w-full h-full object-cover" />
                  )
                ) : (
                  <div className="w-full h-full bg-white/10 flex items-center justify-center">

                    <FileText className="w-5 h-5 text-white/60" />
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Next */}
      {attachments.length > 1 && (
        <button
          className="absolute right-3 top-1/2 -translate-y-1/2 text-white/80 hover:text-white bg-black/40 rounded-full p-3 z-10"
          onClick={e => { e.stopPropagation(); next(); }}
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}
    </div>
  );
}