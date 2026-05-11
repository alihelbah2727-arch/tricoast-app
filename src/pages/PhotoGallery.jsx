import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, Images, X, Tag, CheckSquare, Square, Paperclip } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import PhotoLightbox from '@/components/gallery/PhotoLightbox';
import AttachPhotosDialog from '@/components/gallery/AttachPhotosDialog';

const isImage = (url, name) => /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(name || url || '');

const ROOM_TYPES = ['Bathroom', 'Kitchen', 'Basement', 'Living Room', 'Bedroom', 'Hallway', 'Other'];
const STAGES = ['Before', 'During', 'After', 'General'];

const STAGE_COLORS = {
  Before:  'bg-amber-500/80',
  During:  'bg-blue-500/80',
  After:   'bg-emerald-500/80',
  General: 'bg-slate-500/80',
};

export default function PhotoGallery() {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('All');
  const [roomFilter, setRoomFilter] = useState('All');
  const [stageFilter, setStageFilter] = useState('All');
  const [lightboxPhotos, setLightboxPhotos] = useState(null);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [taggingId, setTaggingId] = useState(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [showAttachDialog, setShowAttachDialog] = useState(false);
  const queryClient = useQueryClient();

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

    leads.forEach(lead => {
      (lead.project_photos || []).forEach(p => {
        if (p.url && isImage(p.url, p.name)) {
          photos.push({ id: `lead-pp-${lead.id}-${p.url}`, url: p.url, name: p.name || 'Photo', source: 'Lead Photo', customer: lead.customer_name, room_type: null, stage: null });
        }
      });
      (lead.email_attachments || []).forEach(a => {
        if (a.url && isImage(a.url, a.name)) {
          photos.push({ id: `lead-ea-${lead.id}-${a.url}`, url: a.url, name: a.name || 'Attachment', source: 'Lead Email', customer: lead.customer_name, room_type: null, stage: null });
        }
      });
    });

    attachments.forEach(att => {
      if (att.file_url && isImage(att.file_url, att.file_name)) {
        const quote = quoteMap[att.quote_id];
        photos.push({
          id: `quote-att-${att.id}`,
          _attId: att.id,
          url: att.file_url,
          name: att.file_name || 'Photo',
          source: 'Quote',
          customer: quote?.customer_name || '',
          quote_number: quote?.quote_number,
          room_type: att.room_type || null,
          stage: att.stage || null,
        });
      }
    });

    return photos;
  }, [leads, attachments, quoteMap]);

  const filtered = useMemo(() => {
    return allPhotos.filter(p => {
      if (sourceFilter !== 'All' && p.source !== sourceFilter) return false;
      if (roomFilter !== 'All' && p.room_type !== roomFilter) return false;
      if (stageFilter !== 'All' && p.stage !== stageFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        if (!p.customer?.toLowerCase().includes(q) && !p.name?.toLowerCase().includes(q) && !p.quote_number?.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [allPhotos, search, sourceFilter, roomFilter, stageFilter]);

  const toggleSelect = (photoId) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(photoId)) next.delete(photoId);
      else next.add(photoId);
      return next;
    });
  };

  const selectedPhotos = useMemo(() => filtered.filter(p => selectedIds.has(p.id)), [filtered, selectedIds]);

  const handleTag = async (attId, field, value) => {
    await base44.entities.QuoteAttachment.update(attId, { [field]: value });
    queryClient.invalidateQueries({ queryKey: ['gallery-attachments'] });
  };

  const openLightbox = (index) => {
    setLightboxPhotos(filtered);
    setLightboxIndex(index);
  };

  const isLoading = leadsLoading || attachmentsLoading;
  const sources = ['All', 'Lead Photo', 'Lead Email', 'Quote'];

  // Group by room type when a room filter is active, otherwise flat
  const grouped = useMemo(() => {
    if (roomFilter !== 'All') return { [roomFilter]: filtered };
    const g = {};
    filtered.forEach(p => {
      const key = p.room_type || 'Untagged';
      if (!g[key]) g[key] = [];
      g[key].push(p);
    });
    // Sort: tagged rooms first, Untagged last
    const sorted = {};
    [...ROOM_TYPES, 'Untagged'].forEach(r => { if (g[r]) sorted[r] = g[r]; });
    return sorted;
  }, [filtered, roomFilter]);

  return (
    <div className="space-y-6">
      {lightboxPhotos && (
        <PhotoLightbox photos={lightboxPhotos} startIndex={lightboxIndex} onClose={() => setLightboxPhotos(null)} />
      )}
      {showAttachDialog && (
        <AttachPhotosDialog
          open={showAttachDialog}
          onOpenChange={(o) => { setShowAttachDialog(o); if (!o) { setSelectMode(false); setSelectedIds(new Set()); } }}
          selectedPhotos={selectedPhotos}
        />
      )}

      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Photo Gallery</h1>
          <p className="text-sm text-muted-foreground mt-1">All photos from leads and quotes, organized by room & stage</p>
        </div>
        <div className="flex items-center gap-2">
          {selectMode && selectedIds.size > 0 && (
            <Button size="sm" className="gap-2" onClick={() => setShowAttachDialog(true)}>
              <Paperclip className="w-4 h-4" />
              Attach {selectedIds.size} to Report
            </Button>
          )}
          <Button
            size="sm"
            variant={selectMode ? 'secondary' : 'outline'}
            className="gap-2"
            onClick={() => { setSelectMode(v => !v); setSelectedIds(new Set()); }}
          >
            {selectMode ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
            {selectMode ? 'Cancel Select' : 'Select Photos'}
          </Button>
        </div>
      </div>

      <Card className="p-4 space-y-3">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search by customer, quote number or file name..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          {search && <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>}
        </div>

        {/* Filter chips row */}
        <div className="flex flex-wrap gap-4">
          {/* Source */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-muted-foreground font-medium">Source:</span>
            {sources.map(s => (
              <button key={s} onClick={() => setSourceFilter(s)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${sourceFilter === s ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
                {s}
              </button>
            ))}
          </div>

          {/* Stage */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-muted-foreground font-medium">Stage:</span>
            {['All', ...STAGES].map(s => (
              <button key={s} onClick={() => setStageFilter(s)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${stageFilter === s ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
                {s}
              </button>
            ))}
          </div>

          {/* Room */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-muted-foreground font-medium">Room:</span>
            {['All', ...ROOM_TYPES].map(r => (
              <button key={r} onClick={() => setRoomFilter(r)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${roomFilter === r ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
                {r}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <Images className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No photos found</p>
        </Card>
      ) : (
        <div className="space-y-8">
          {Object.entries(grouped).map(([roomKey, photos]) => (
            <div key={roomKey}>
              <div className="flex items-center gap-2 mb-3">
                <h2 className="text-base font-semibold">{roomKey}</h2>
                <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">{photos.length}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                {photos.map((photo, i) => {
                  const globalIndex = filtered.indexOf(photo);
                  const isTagging = taggingId === photo._attId;
                  return (
                    <div key={photo.id} className="relative group">
                      <button
                        onClick={() => selectMode ? toggleSelect(photo.id) : openLightbox(globalIndex)}
                        className={`w-full aspect-square rounded-lg overflow-hidden border-2 hover:shadow-md transition-all block ${
                          selectMode && selectedIds.has(photo.id)
                            ? 'border-primary shadow-md'
                            : 'border-border/50 hover:border-primary/50'
                        }`}
                      >
                        <img src={photo.url} alt={photo.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200" />
                        <div className={`absolute inset-0 transition-colors rounded-lg ${selectMode && selectedIds.has(photo.id) ? 'bg-primary/20' : 'bg-black/0 group-hover:bg-black/30'}`} />
                        {/* Select checkmark */}
                        {selectMode && (
                          <div className={`absolute top-1.5 left-1.5 w-5 h-5 rounded-full flex items-center justify-center border-2 transition-all ${selectedIds.has(photo.id) ? 'bg-primary border-primary' : 'bg-black/30 border-white/70'}`}>
                            {selectedIds.has(photo.id) && <svg viewBox="0 0 12 12" className="w-3 h-3 text-white fill-none stroke-white stroke-2"><polyline points="2,6 5,9 10,3" /></svg>}
                          </div>
                        )}
                        {/* Stage badge */}
                        {!selectMode && photo.stage && photo.stage !== 'General' && (
                          <div className={`absolute top-1.5 left-1.5 text-xs font-bold px-1.5 py-0.5 rounded-full text-white ${STAGE_COLORS[photo.stage] || 'bg-slate-500/80'}`}>
                            {photo.stage}
                          </div>
                        )}
                        <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/70 to-transparent opacity-0 group-hover:opacity-100 transition-opacity rounded-b-lg">
                          <p className="text-white text-xs font-medium truncate">{photo.customer}</p>
                          {photo.quote_number && <p className="text-white/70 text-xs font-mono">{photo.quote_number}</p>}
                        </div>
                      </button>

                      {/* Tag button — only for quote attachments */}
                      {photo._attId && (
                        <button
                          onClick={e => { e.stopPropagation(); setTaggingId(isTagging ? null : photo._attId); }}
                          className="absolute top-1.5 right-1.5 bg-black/50 hover:bg-black/70 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity z-10"
                          title="Tag photo"
                        >
                          <Tag className="w-3 h-3" />
                        </button>
                      )}

                      {/* Inline tag panel */}
                      {isTagging && (
                        <div className="absolute top-8 right-0 z-20 bg-white border border-border rounded-xl shadow-xl p-3 w-44 space-y-2" onClick={e => e.stopPropagation()}>
                          <p className="text-xs font-semibold text-foreground mb-1">Tag this photo</p>
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">Room</p>
                            <Select value={photo.room_type || ''} onValueChange={v => handleTag(photo._attId, 'room_type', v)}>
                              <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Select room" /></SelectTrigger>
                              <SelectContent>
                                {ROOM_TYPES.map(r => <SelectItem key={r} value={r} className="text-xs">{r}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">Stage</p>
                            <Select value={photo.stage || ''} onValueChange={v => handleTag(photo._attId, 'stage', v)}>
                              <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Select stage" /></SelectTrigger>
                              <SelectContent>
                                {STAGES.map(s => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                          <button onClick={() => setTaggingId(null)} className="text-xs text-muted-foreground hover:text-foreground w-full text-right pt-1">Done</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}