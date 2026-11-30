import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { User, Mail, Phone, MapPin, FileText, FileSignature, ExternalLink, CheckCircle2, Clock, Image as ImageIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { formatPersonName } from '@/lib/displayName';
import AttachmentLightbox from '@/components/quote/AttachmentLightbox';

export default function CustomerProfileDialog({ customer, onClose }) {
  const navigate = useNavigate();
  const [lightbox, setLightbox] = useState(null); // { images, index }

  const { data: quotes = [], isLoading: isLoadingQuotes } = useQuery({
    queryKey: ['customer-quotes', customer?.id],
    queryFn: () => base44.entities.Quote.filter({ customer_id: customer.id }, '-created_date', 100),
    enabled: !!customer,
  });

  const quoteIds = quotes.map(q => q.id);

  const { data: attachments = [], isLoading: isLoadingAttachments } = useQuery({
    queryKey: ['customer-attachments', customer?.id, quoteIds.join(',')],
    queryFn: async () => {
      const all = await Promise.all(quoteIds.map(qid => base44.entities.QuoteAttachment.filter({ quote_id: qid })));
      return all.flat().filter(a => a.file_url);
    },
    enabled: !!customer && quoteIds.length > 0,
  });

  if (!customer) return null;

  const signedQuotes = quotes.filter(q => q.customer_signature);

  const statusColors = {
    'In-progress': 'bg-slate-100 text-slate-700',
    'Sent': 'bg-blue-50 text-blue-700',
    'Sold': 'bg-emerald-50 text-emerald-700',
    'Sold Paid in Full': 'bg-emerald-100 text-emerald-800',
    'Ready for Scheduling': 'bg-purple-50 text-purple-700',
  };

  const isImageFile = (att) =>
    att.file_type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(att.file_name || '');

  const openLightbox = (index) => {
    setLightbox({ images: attachments, index });
  };

  // Find the quote number for an attachment
  const quoteForAttachment = (att) => quotes.find(q => q.id === att.quote_id);

  return (
    <>
      <Dialog open={!!customer} onOpenChange={onClose}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center">
                <User className="w-5 h-5 text-primary" />
              </div>
              {customer.name}
            </DialogTitle>
          </DialogHeader>

          <Tabs defaultValue="details">
            <TabsList className="w-full">
              <TabsTrigger value="details" className="flex-1">Details</TabsTrigger>
              <TabsTrigger value="quotes" className="flex-1">
                Quotes {quotes.length > 0 && `(${quotes.length})`}
              </TabsTrigger>
              <TabsTrigger value="contracts" className="flex-1">
                Signed Contracts {signedQuotes.length > 0 && `(${signedQuotes.length})`}
              </TabsTrigger>
              <TabsTrigger value="photos" className="flex-1">
                Photos/Drawings {attachments.length > 0 && `(${attachments.length})`}
              </TabsTrigger>
            </TabsList>

            {/* Details Tab */}
            <TabsContent value="details" className="mt-4 space-y-3">
              {customer.email && (
                <div className="flex items-center gap-3 text-sm">
                  <Mail className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span>{customer.email}</span>
                </div>
              )}
              {customer.phone && (
                <div className="flex items-center gap-3 text-sm">
                  <Phone className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span>{customer.phone}</span>
                </div>
              )}
              {customer.address && (
                <div className="flex items-center gap-3 text-sm">
                  <MapPin className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span>{customer.address}</span>
                </div>
              )}
              {customer.region && (
                <div className="flex items-center gap-3 text-sm">
                  <span className="text-xs font-medium bg-secondary/10 text-secondary px-2 py-0.5 rounded">{customer.region}</span>
                </div>
              )}
              {customer.assigned_to_name && (
                <div className="flex items-center gap-3 text-sm">
                  <span className="text-muted-foreground">Assigned to:</span>
                  <span className="font-medium text-primary">{formatPersonName(customer.assigned_to_name)}</span>
                </div>
              )}
            </TabsContent>

            {/* Quotes Tab */}
            <TabsContent value="quotes" className="mt-4">
              {isLoadingQuotes ? (
                <div className="flex justify-center py-8">
                  <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
                </div>
              ) : quotes.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                  <FileText className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p>No quotes found for this customer.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {quotes.map(q => (
                    <div key={q.id} className="border rounded-lg p-3 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-mono font-semibold text-primary">{q.quote_number}</span>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColors[q.status] || 'bg-slate-100 text-slate-700'}`}>
                            {q.status}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {q.renovation_type} {q.quote_date ? `• ${format(new Date(q.quote_date), 'MMM d, yyyy')}` : ''}
                        </p>
                        <p className="text-xs font-semibold mt-0.5">{formatCurrency(q.total)}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="shrink-0 gap-1.5 h-8 text-xs"
                        onClick={() => { onClose(); navigate(`/quote-preview/${q.id}`); }}
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> View
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>

            {/* Signed Contracts Tab */}
            <TabsContent value="contracts" className="mt-4">
              {isLoadingQuotes ? (
                <div className="flex justify-center py-8">
                  <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
                </div>
              ) : signedQuotes.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                  <FileSignature className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p>No signed contracts yet for this customer.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {signedQuotes.map(q => (
                    <div key={q.id} className="border rounded-lg p-3 hover:bg-muted/30 transition-colors">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-mono font-semibold text-primary">{q.quote_number}</span>
                            {q.rep_signature ? (
                              <span className="text-xs text-emerald-600 font-medium flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Fully Signed
                              </span>
                            ) : (
                              <span className="text-xs text-amber-600 font-medium flex items-center gap-1">
                                <Clock className="w-3 h-3" /> Awaiting Rep
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {q.renovation_type} • {formatCurrency(q.total)}
                          </p>
                          {q.customer_signature_date && (
                            <p className="text-xs text-muted-foreground">Customer signed: {q.customer_signature_date}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {q.customer_signature && (
                            <img src={q.customer_signature} alt="Sig" className="h-8 w-16 object-contain border rounded bg-white" />
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1.5 h-8 text-xs"
                            onClick={() => { onClose(); navigate(`/quote-preview/${q.id}`); }}
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> View
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>

            {/* Photos/Drawings Tab */}
            <TabsContent value="photos" className="mt-4">
              {(isLoadingQuotes || isLoadingAttachments) ? (
                <div className="flex justify-center py-8">
                  <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
                </div>
              ) : attachments.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                  <ImageIcon className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p>No photos or drawings found for this customer.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {attachments.map((att, idx) => {
                    const q = quoteForAttachment(att);
                    return (
                      <button
                        key={att.id}
                        onClick={() => openLightbox(idx)}
                        className="group relative block w-full aspect-square overflow-hidden rounded-lg border bg-muted text-left hover:border-primary/50 transition-colors"
                      >
                        {isImageFile(att) ? (
                          <img src={att.file_url} alt={att.file_name} className="w-full h-full object-cover group-hover:opacity-90 transition-opacity" />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-2">
                            <FileText className="w-8 h-8 text-muted-foreground" />
                            <span className="text-xs text-muted-foreground truncate w-full text-center">{att.file_name}</span>
                          </div>
                        )}
                        {q && (
                          <div className="absolute bottom-0 left-0 right-0 bg-black/60 text-white text-xs px-2 py-1 truncate">
                            {q.quote_number}
                            {att.attachment_type && att.attachment_type !== 'Other' && ` · ${att.attachment_type}`}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {lightbox && (
        <AttachmentLightbox
          attachments={lightbox.images}
          startIndex={lightbox.index}
          onClose={() => setLightbox(null)}
        />
      )}
    </>
  );
}