import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Search, Images, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
import PhotoLightbox from '@/components/gallery/PhotoLightbox';

const isImage = (url, name) => {
  if (!url && !name) return false;
  return /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(name || url || '');
};

export default function PhotoGallery() {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('All');
  const [lightboxPhotos, setLightboxPhotos] = useState(null);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const { data: leads = [], isLoading: leadsLoading } = useQuery({
    queryKey: ['gallery-leads'],
    queryFn: () => base44.entities.Lead.list('-created_date', 500),
  });

  const { data: attachments = [], isLoading: attachmentsLoading } = useQuery({
    queryKey: ['gallery-attachments'],
    queryFn: () => base44.entities.QuoteAttachment.list('-created_date', 1000),
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['gallery-quotes'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
  });

  const quoteMap = useMemo(() => {
    const m = {};
    quotes.forEach(q => { m[q.id] = q; });
    return m;
  }, [quotes]);

  const allPhotos = useMemo(() => {
    const photos = [];

    // Photos from leads (project_photos array)
    leads.forEach(lead => {
      (lead.project_photos || []).forEach(p => {
        if (p.url && isImage(p.url, p.name)) {
          photos.push({
            id: `lead-pp-${lead.id}-${p.url}`,
            url: p.url,
            name: p.name || 'Photo',
            source: 'Lead Photo',
            customer: lead.customer_name,
            linked_id: lead.id,
          });
        }
      });

      // email_attachments images from leads
      (lead.email_attachments || []).forEach(a => {
        if (a.url && isImage(a.url, a.name)) {
          photos.push({
            id: `lead-ea-${lead.id}-${a.url}`,
            url: a.url,
            name: a.name || 'Attachment',
            source: 'Lead Email',
            customer: lead.customer_name,
            linked_id: lead.id,
          });
        }
      });
    });

    // Photos from quote attachments
    attachments.forEach(att => {
      if (att.file_url && isImage(att.file_url, att.file_name)) {
        const quote = quoteMap[att.quote_id];
        photos.push({
          id: `quote-att-${att.id}`,
          url: att.file_url,
          name: att.file_name || 'Photo',
          source: 'Quote',
          customer: quote?.customer_name || att.quote_id,
          linked_id: att.quote_id,
          quote_number: quote?.quote_number,
        });
      }
    });

    return photos;
  }, [leads, attachments, quoteMap]);

  const filtered = useMemo(() => {
    return allPhotos.filter(p => {
      const matchSource = sourceFilter === 'All' || p.source === sourceFilter;
      const matchSearch = !search ||
        p.customer?.toLowerCase().includes(search.toLowerCase()) ||
        p.name?.toLowerCase().includes(search.toLowerCase()) ||
        p.quote_number?.toLowerCase().includes(search.toLowerCase());
      return matchSource && matchSearch;
    });
  }, [allPhotos, search, sourceFilter]);

  const openLightbox = (index) => {
    setLightboxPhotos(filtered);
    setLightboxIndex(index);
  };

  const isLoading = leadsLoading || attachmentsLoading;

  const sources = ['All', 'Lead Photo', 'Lead Email', 'Quote'];

  return (
    <div className="space-y-6">
      {lightboxPhotos && (
        <PhotoLightbox
          photos={lightboxPhotos}
          startIndex={lightboxIndex}
          onClose={() => setLightboxPhotos(null)}
        />
      )}

      <div>
        <h1 className="text-2xl font-bold">Photo Gallery</h1>
        <p className="text-sm text-muted-foreground mt-1">All photos from leads and quotes</p>
      </div>

      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by customer, quote number or file name..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {sources.map(s => (
              <button
                key={s}
                onClick={() => setSourceFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${sourceFilter === s ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <Images className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No photos found</p>
        </Card>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{filtered.length} photo{filtered.length !== 1 ? 's' : ''}</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {filtered.map((photo, i) => (
              <button
                key={photo.id}
                onClick={() => openLightbox(i)}
                className="group relative aspect-square rounded-lg overflow-hidden border border-border/50 hover:border-primary/50 hover:shadow-md transition-all"
              >
                <img
                  src={photo.url}
                  alt={photo.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors" />
                <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/70 to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
                  <p className="text-white text-xs font-medium truncate">{photo.customer}</p>
                  {photo.quote_number && <p className="text-white/70 text-xs font-mono">{photo.quote_number}</p>}
                </div>
                <div className="absolute top-1.5 right-1.5">
                  <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity ${
                    photo.source === 'Quote' ? 'bg-blue-500/80 text-white' :
                    photo.source === 'Lead Photo' ? 'bg-emerald-500/80 text-white' :
                    'bg-amber-500/80 text-white'
                  }`}>
                    {photo.source}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}