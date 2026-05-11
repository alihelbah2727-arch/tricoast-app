import React, { useState, useEffect, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';

export default function PhotoLightbox({ photos, startIndex, onClose }) {
  const [current, setCurrent] = React.useState(startIndex ?? 0);
  const photo = photos[current];

  const prev = useCallback(() => setCurrent(i => (i - 1 + photos.length) % photos.length), [photos.length]);
  const next = useCallback(() => setCurrent(i => (i + 1) % photos.length), [photos.length]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [prev, next, onClose]);

  if (!photo) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center" onClick={onClose}>
      <button
        className="absolute top-4 right-4 text-white/80 hover:text-white bg-black/40 rounded-full p-2 z-10"
        onClick={onClose}
      >
        <X className="w-5 h-5" />
      </button>

      <div className="absolute top-4 left-1/2 -translate-x-1/2 text-white/70 text-sm bg-black/40 px-3 py-1 rounded-full">
        {current + 1} / {photos.length}
      </div>

      {photos.length > 1 && (
        <button
          className="absolute left-3 top-1/2 -translate-y-1/2 text-white/80 hover:text-white bg-black/40 rounded-full p-3 z-10"
          onClick={e => { e.stopPropagation(); prev(); }}
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}

      <div className="max-w-5xl max-h-[85vh] w-full mx-16 flex flex-col items-center gap-3" onClick={e => e.stopPropagation()}>
        <img
          src={photo.url}
          alt={photo.name}
          className="max-h-[72vh] max-w-full object-contain rounded-lg shadow-2xl"
        />
        <div className="flex items-center gap-3 text-white/80 text-sm">
          <span className="font-medium">{photo.customer}</span>
          {photo.quote_number && <span className="font-mono text-primary">{photo.quote_number}</span>}
          <span className={`text-xs px-2 py-0.5 rounded-full ${
            photo.source === 'Quote' ? 'bg-blue-500/60' :
            photo.source === 'Lead Photo' ? 'bg-emerald-500/60' :
            'bg-amber-500/60'
          }`}>{photo.source}</span>
          <a href={photo.url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>
            <ExternalLink className="w-4 h-4 hover:text-white transition-colors" />
          </a>
        </div>
        <p className="text-white/50 text-xs truncate max-w-full px-4">{photo.name}</p>

        {photos.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1 px-2 max-w-full">
            {photos.map((p, i) => (
              <button
                key={p.id}
                onClick={() => setCurrent(i)}
                className={`shrink-0 w-12 h-12 rounded-md overflow-hidden border-2 transition-all ${i === current ? 'border-primary' : 'border-white/20 opacity-60 hover:opacity-100'}`}
              >
                <img src={p.url} alt={p.name} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      {photos.length > 1 && (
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