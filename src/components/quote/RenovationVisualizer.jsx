import React, { useState, useRef, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { Combobox } from '@/components/ui/combobox';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Upload, Wand2, Loader2, Download, Trash2, ImageIcon, StickyNote, PenLine, Send, Mail, Eye, Pencil, Paperclip } from 'lucide-react';
import { toast } from 'sonner';
import BeforeAfterSlider from './BeforeAfterSlider';
import ImageAnnotator from './ImageAnnotator';
import DrawingGenerator from './DrawingGenerator';
import AttachToQuoteDialog from './AttachToQuoteDialog';

const SURFACE_TYPES = [
  { label: 'Backsplash', value: 'backsplash' },
  { label: 'Floor Tiles', value: 'floor tiles' },
  { label: 'Countertops', value: 'countertops' },
  { label: 'Vanity', value: 'vanity' },
  { label: 'Shower Tiles', value: 'shower tiles' },
  { label: 'Bathtub', value: 'bathtub/tub surround' },
  { label: 'Tub to Shower', value: 'tub — remove the bathtub completely and replace it with a walk-in shower' },
];

function PhotoVisualizer({ results, setResults }) {
  const [uploadedImage, setUploadedImage] = useState(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState(null);
  const [materialImage, setMaterialImage] = useState(null);
  const [materialImageUrl, setMaterialImageUrl] = useState(null);
  const [materialImageUrlInput, setMaterialImageUrlInput] = useState('');
  const [uploadingMaterial, setUploadingMaterial] = useState(false);
  const [generationStep, setGenerationStep] = useState('');
  const materialFileRef = useRef(null);
  const [selectedSurface, setSelectedSurface] = useState(null);
  const [customColorName, setCustomColorName] = useState('');
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editingNoteIdx, setEditingNoteIdx] = useState(null);
  const [viewingComparison, setViewingComparison] = useState(null);
  const [annotatingResult, setAnnotatingResult] = useState(null);
  const [attachingResult, setAttachingResult] = useState(null);
  const fileInputRef = useRef(null);

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadedImage(URL.createObjectURL(file));
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setUploadedImageUrl(file_url);
      toast.success('Image uploaded');
    } catch { toast.error('Failed to upload image'); }
    setUploading(false);
  };

  const handleMaterialFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMaterial(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setMaterialImage(URL.createObjectURL(file));
      setMaterialImageUrl(file_url);
      setMaterialImageUrlInput('');
      toast.success('Material image uploaded');
    } catch { toast.error('Failed to upload material image'); }
    setUploadingMaterial(false);
  };

  const handleMaterialUrlLoad = async () => {
    if (!materialImageUrlInput.trim()) {
      toast.error('Please enter an image URL');
      return;
    }
    try {
      new URL(materialImageUrlInput);
    } catch {
      toast.error('Please enter a valid URL');
      return;
    }
    setMaterialImage(materialImageUrlInput);
    setMaterialImageUrl(materialImageUrlInput);
    toast.success('Material image loaded');
  };

  const handleGenerate = async () => {
    if (!uploadedImageUrl) { toast.error('Please upload a photo first'); return; }
    if (!selectedSurface) { toast.error('Please select a surface type'); return; }
    if (!materialImageUrl && !customColorName) { toast.error('Please paste a material image URL OR describe a material/color'); return; }
    
    let prompt;
    let imageUrls = [uploadedImageUrl];
    
    if (materialImageUrl) {
      imageUrls.push(materialImageUrl);
      prompt = `Interior renovation visualization: Take this room photo (first image) and realistically apply the exact material texture and appearance from the second image to the ${selectedSurface.value}. Keep everything else in the room exactly the same — lighting, fixtures, cabinetry, layout. Match the texture, pattern, and color from the material image. Make it look like a professional renovation photo, photorealistic.`;
    } else {
      prompt = `Interior renovation visualization: Take this bathroom/kitchen photo and realistically replace the ${selectedSurface.value} with ${customColorName}. Keep everything else in the room exactly the same — lighting, fixtures, cabinetry, layout. Make it look like a professional renovation photo, photorealistic.`;
    }
    
    setGenerating(true);
    setGenerationStep('Uploading inputs...');
    setTimeout(() => setGenerationStep('Sending to AI model...'), 1500);
    setTimeout(() => setGenerationStep('Rendering visualization...'), 5000);
    setTimeout(() => setGenerationStep('Almost done...'), 9000);
    try {
      const { url } = await base44.integrations.Core.GenerateImage({ prompt, existing_image_urls: imageUrls });
      setGenerationStep('');
      setResults(prev => [{
        id: Date.now(), imageUrl: url,
        beforeImageUrl: uploadedImageUrl,
        surface: selectedSurface.label,
        material: materialImageUrl ? 'Custom Material (from URL)' : customColorName,
        color: '#607D8B',
        note: '',
        isDrawing: false,
        annotations: [],
      }, ...prev]);
      toast.success('Visualization generated!');
    } catch { toast.error('Failed to generate visualization'); setGenerationStep(''); }
    setGenerating(false);
  };

  const updateNote = (idx, note) => setResults(prev => prev.map((r, i) => i === idx ? { ...r, note } : r));
  const removeResult = (idx) => setResults(prev => prev.filter((_, i) => i !== idx));
  const downloadImage = (url, label) => {
    const a = document.createElement('a');
    a.href = url; a.download = `visualization-${label.replace(/\s+/g, '-').toLowerCase()}.png`; a.target = '_blank'; a.click();
  };
  const updateAnnotations = (idx, annotations) => setResults(prev => prev.map((r, i) => i === idx ? { ...r, annotations } : r));

  const photoResults = results.filter(r => !r.isDrawing);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <Label className="text-xs text-muted-foreground mb-2 block">1. Upload a photo of the space</Label>
          <div
            className="border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-primary/50 hover:bg-muted/30 transition-all"
            style={{ minHeight: 200 }}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
              : uploadedImage ? <img src={uploadedImage} alt="Uploaded space" className="w-full object-contain rounded-lg max-h-72" />
              : (
                <>
                  <div className="p-3 rounded-full bg-muted"><Upload className="w-6 h-6 text-muted-foreground" /></div>
                  <div className="text-center">
                    <p className="text-sm font-medium">Click to upload photo</p>
                    <p className="text-xs text-muted-foreground mt-1">JPG, PNG supported</p>
                  </div>
                </>
              )}
          </div>
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
          {uploadedImage && (
            <Button variant="ghost" size="sm" className="mt-2 text-xs text-muted-foreground" onClick={() => { setUploadedImage(null); setUploadedImageUrl(null); }}>
              Remove photo
            </Button>
          )}
        </div>

        <div className="space-y-4">
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">2. Select surface to change</Label>
            <div className="flex flex-wrap gap-2">
              {SURFACE_TYPES.map(s => (
                <button key={s.value} onClick={() => setSelectedSurface(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${selectedSurface?.value === s.value ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border hover:border-primary/50'}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">3. Add material image (optional)</Label>
            <div className="flex gap-2 mb-2">
              <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => materialFileRef.current?.click()} disabled={uploadingMaterial}>
                {uploadingMaterial ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                Upload swatch
              </Button>
              <input ref={materialFileRef} type="file" accept="image/*" className="hidden" onChange={handleMaterialFileUpload} />
              <span className="text-xs text-muted-foreground self-center">or paste URL:</span>
            </div>
            <div className="flex gap-2">
              <Input
                value={materialImageUrlInput}
                onChange={e => setMaterialImageUrlInput(e.target.value)}
                placeholder="https://homedepot.com/product-image.jpg"
                className="flex-1 text-xs"
              />
              <Button variant="outline" size="sm" onClick={handleMaterialUrlLoad} disabled={!materialImageUrlInput.trim()}>
                Load
              </Button>
            </div>
            {materialImage && (
              <div className="mt-2">
                <img src={materialImage} alt="Material" className="w-full object-cover rounded max-h-32 border" />
                <Button variant="ghost" size="sm" className="mt-2 text-xs text-muted-foreground w-full" onClick={() => { setMaterialImage(null); setMaterialImageUrl(null); setMaterialImageUrlInput(''); }}>
                  Remove material image
                </Button>
              </div>
            )}
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">Or describe material / color (if no URL)</Label>
            <input type="text" placeholder="e.g. white marble, midnight blue gloss tiles, warm beige travertine..."
              value={customColorName}
              onChange={e => { setCustomColorName(e.target.value); }}
              className="w-full h-9 px-3 text-sm rounded-md border border-input bg-transparent placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
          </div>

          <Button onClick={handleGenerate} disabled={generating || uploading || (!materialImageUrl && !customColorName)} className="w-full gap-2">
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {generating ? (generationStep || 'Generating visualization...') : 'Generate Visualization'}
          </Button>
          {generating && (
            <div className="flex items-center justify-center gap-1.5">
              {['Uploading inputs...', 'Sending to AI model...', 'Rendering visualization...', 'Almost done...'].map((step, i) => (
                <div key={i} className={`h-1.5 rounded-full transition-all duration-500 ${generationStep === step ? 'w-8 bg-primary' : 'w-2 bg-muted-foreground/30'}`} />
              ))}
            </div>
          )}
          {!generating && <p className="text-xs text-muted-foreground text-center">Uses AI image generation — takes ~10 seconds</p>}
          {materialImageUrl && (
            <p className="text-xs text-primary text-center">✓ Using exact material texture from URL</p>
          )}
        </div>
      </div>

      {photoResults.length > 0 && (
        <div>
          <Label className="text-xs text-muted-foreground mb-3 block">Saved Visualizations ({photoResults.length})</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {photoResults.map((r) => {
              const globalIdx = results.findIndex(res => res.id === r.id);
              return (
                <Card key={r.id} className="overflow-hidden">
                  <div className="relative group">
                    <img src={r.imageUrl} alt={`${r.surface} - ${r.material}`} className="w-full object-contain max-h-72" />
                    <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {r.beforeImageUrl && (
                        <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => setViewingComparison(r)} title="Before/After Comparison">
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => setAnnotatingResult(r)} title="Annotate Image">
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => downloadImage(r.imageUrl, `${r.surface}-${r.material}`)}>
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => setAttachingResult(r)} title="Attach to Quote">
                        <Paperclip className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="destructive" className="h-7 w-7" onClick={() => removeResult(globalIdx)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
                      <div className="w-4 h-4 rounded-full border border-white/60 shadow" style={{ backgroundColor: r.color }} />
                      <Badge variant="secondary" className="text-[10px] bg-black/50 text-white border-0">{r.surface} · {r.material}</Badge>
                    </div>
                  </div>
                  <div className="p-3">
                    {editingNoteIdx === r.id ? (
                      <div className="space-y-2">
                        <Textarea value={r.note} onChange={e => updateNote(globalIdx, e.target.value)} placeholder="Add notes about this visualization..." rows={2} className="text-xs" autoFocus />
                        <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => setEditingNoteIdx(null)}>Done</Button>
                      </div>
                    ) : (
                      <button className="flex items-start gap-2 w-full text-left group/note" onClick={() => setEditingNoteIdx(r.id)}>
                        <StickyNote className="w-3.5 h-3.5 mt-0.5 text-muted-foreground shrink-0" />
                        <span className={`text-xs ${r.note ? 'text-foreground' : 'text-muted-foreground'}`}>{r.note || 'Add a note...'}</span>
                      </button>
                    )}
                    {r.annotations && r.annotations.length > 0 && (
                      <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                        <Pencil className="w-3 h-3" /> {r.annotations.length} annotation{r.annotations.length !== 1 ? 's' : ''}
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {photoResults.length === 0 && !generating && (
        <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
          <ImageIcon className="w-10 h-10 mb-3 opacity-30" />
          <p className="text-sm">No visualizations yet. Upload a photo and generate your first one above.</p>
        </div>
      )}

      {/* Before/After Slider Modal */}
      {viewingComparison && (
        <Dialog open={!!viewingComparison} onOpenChange={() => setViewingComparison(null)}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-primary" /> Before/After Comparison
              </DialogTitle>
            </DialogHeader>
            <div className="mt-4">
              <BeforeAfterSlider
                beforeImage={viewingComparison.beforeImageUrl}
                afterImage={viewingComparison.imageUrl}
                label={viewingComparison.surface}
              />
            </div>
            <div className="mt-4 flex justify-between items-center">
              <div className="text-sm text-muted-foreground">
                <strong>{viewingComparison.surface}</strong> · {viewingComparison.material}
              </div>
              <Button variant="outline" onClick={() => setViewingComparison(null)}>Close</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Attach to Quote Dialog */}
      {attachingResult && (
        <AttachToQuoteDialog
          open={!!attachingResult}
          onClose={() => setAttachingResult(null)}
          result={attachingResult}
        />
      )}

      {/* Annotation Tool Modal */}
      {annotatingResult && (
        <ImageAnnotator
          imageUrl={annotatingResult.imageUrl}
          annotations={annotatingResult.annotations || []}
          setAnnotations={(annotations) => {
            const globalIdx = results.findIndex(res => res.id === annotatingResult.id);
            updateAnnotations(globalIdx, annotations);
            setAnnotatingResult({ ...annotatingResult, annotations });
          }}
          onClose={() => setAnnotatingResult(null)}
        />
      )}
    </div>
  );
}

function SendVisualizerDialog({ open, onClose, results, customerEmail, customerName, salesRepName }) {
  const [toEmail, setToEmail] = useState('');
  const [message, setMessage] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [sending, setSending] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const { user } = useAuth();

  const { data: customers = [] } = useQuery({
    queryKey: ['customers-visualizer-send', user?.email],
    queryFn: () => {
      if (user?.role === 'admin' || user?.role === 'sales_manager') {
        return base44.entities.Customer.list('-created_date', 300);
      }
      return base44.entities.Customer.filter({ assigned_to_email: user.email }, '-created_date', 300);
    },
    enabled: !!open && !!user,
  });

  const customerOptions = customers.map(c => ({
    value: c.id,
    label: c.name + (c.email ? ` — ${c.email}` : ''),
  }));

  const handleCustomerSelect = (customerId) => {
    setSelectedCustomerId(customerId);
    const c = customers.find(x => x.id === customerId);
    if (c) {
      setToEmail(c.email || '');
      setMessage(`Hi ${c.name || 'there'},\n\nPlease find attached the renovation visualizations we prepared for your project. These images show how different materials and design options could look in your space.\n\nFeel free to reach out if you have any questions or would like to explore other options.\n\n${salesRepName || 'Your Consultant'}\nTri Coast Renovations`);
    }
  };

  useEffect(() => {
    if (open) {
      setSelectedCustomerId('');
      setToEmail(customerEmail || '');
      setMessage(`Hi ${customerName || 'there'},\n\nPlease find attached the renovation visualizations we prepared for your project. These images show how different materials and design options could look in your space.\n\nFeel free to reach out if you have any questions or would like to explore other options.\n\n${salesRepName || 'Your Consultant'}\nTri Coast Renovations`);
      setSelectedIds(new Set(results.map(r => r.id)));
    }
  }, [open]);

  const toggleImage = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleSend = async () => {
    const selectedImages = results.filter(r => selectedIds.has(r.id));
    if (selectedImages.length === 0) { toast.error('Please select at least one image to send'); return; }
    if (!toEmail) { toast.error('Please enter a recipient email'); return; }
    setSending(true);
    try {
      const imagesHtml = selectedImages.map(r => `
        <div style="margin-bottom: 20px;">
          <div style="font-size: 12px; font-weight: 600; color: #555; margin-bottom: 6px;">${r.surface}${r.material && r.material !== 'Drawing' ? ` · ${r.material}` : ''}</div>
          <img src="${r.imageUrl}" alt="${r.surface}" style="max-width: 100%; border-radius: 8px; border: 1px solid #e5e7eb;" />
          ${r.productUrl ? `<div style="font-size: 11px; color: #F26522; margin-top: 4px;"><a href="${r.productUrl}" style="color: #F26522; text-decoration: none;">🛒 View Product on Home Depot</a></div>` : ''}
          ${r.productSku ? `<div style="font-size: 10px; color: #999; margin-top: 2px;">SKU: ${r.productSku}</div>` : ''}
          ${r.note ? `<div style="font-size: 12px; color: #666; margin-top: 6px; font-style: italic;">${r.note}</div>` : ''}
        </div>
      `).join('');

      const body = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" style="height: 48px; margin-bottom: 16px;" />
          <div style="white-space: pre-wrap; font-size: 14px; color: #333; line-height: 1.6; margin-bottom: 28px;">${message}</div>
          <hr style="border: none; border-top: 2px solid #F26522; margin-bottom: 24px;" />
          <div style="font-size: 13px; font-weight: 700; color: #1B2A4A; margin-bottom: 16px;">Renovation Visualizations</div>
          ${imagesHtml}
          <div style="margin-top: 32px; font-size: 11px; color: #999; text-align: center;">Tri Coast Renovations · 1-888-510-RENO (7366) · Home Depot Authorized Contractor</div>
        </div>
      `;

      await base44.integrations.Core.SendEmail({
        to: toEmail,
        subject: `Your Renovation Visualizations – Tri Coast Renovations`,
        body,
      });
      toast.success('Visualizations sent successfully!');
      onClose();
    } catch {
      toast.error('Failed to send email');
    }
    setSending(false);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-primary" /> Send Visualizations to Client
          </DialogTitle>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Select a Customer</Label>
            <Combobox
              options={customerOptions}
              value={selectedCustomerId}
              onValueChange={handleCustomerSelect}
              placeholder="Search customers..."
              searchPlaceholder="Search by name or email..."
              emptyText="No customers found."
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Recipient Email</Label>
            <Input value={toEmail} onChange={e => setToEmail(e.target.value)} placeholder="client@email.com" type="email" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Message</Label>
            <textarea
              className="w-full h-36 px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
              value={message}
              onChange={e => setMessage(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">Select Images to Include ({selectedIds.size} of {results.length})</Label>
            <div className="grid grid-cols-2 gap-2">
              {results.map(r => (
                <div
                  key={r.id}
                  onClick={() => toggleImage(r.id)}
                  className={`relative cursor-pointer rounded-lg border-2 overflow-hidden transition-all ${selectedIds.has(r.id) ? 'border-primary ring-2 ring-primary/20' : 'border-border opacity-60'}`}
                >
                  <img src={r.imageUrl} alt={r.surface} className="w-full h-24 object-cover" />
                  <div className="absolute bottom-0 left-0 right-0 bg-black/50 px-2 py-1">
                    <span className="text-[10px] text-white font-medium truncate block">{r.surface}{r.material && r.material !== 'Drawing' ? ` · ${r.material}` : ''}</span>
                  </div>
                  {selectedIds.has(r.id) && (
                    <div className="absolute top-1.5 right-1.5 w-5 h-5 bg-primary rounded-full flex items-center justify-center">
                      <span className="text-white text-[10px] font-bold">✓</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter className="mt-4">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending || selectedIds.size === 0 || !toEmail} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : `Send ${selectedIds.size} Image${selectedIds.size !== 1 ? 's' : ''}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function RenovationVisualizer({ quoteId, customerEmail, customerName, salesRepName, defaultTab = 'photo' }) {
  const [results, setResults] = useState([]);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const queryClient = useQueryClient();

  // Load saved visualizer results from QuoteAttachment
  // Reads the SHARED ['attachments', quoteId] query — the exact records the
  // Attachments panel on the same page reads — and keeps only the Visualizer
  // rows here, instead of issuing a second QuoteAttachment read of the same
  // quote under a Visualizer-only key. One read per quote page, either way.
  const { data: quoteAttachments = [] } = useQuery({
    queryKey: ['attachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });
  const savedAttachments = useMemo(
    () => (quoteAttachments || []).filter((a) => a.attachment_type === 'Visualizer'),
    [quoteAttachments],
  );

  // Initialize results from saved attachments on first load
  useEffect(() => {
    if (savedAttachments.length > 0 && results.length === 0) {
      const loaded = savedAttachments.map(a => {
        try { return JSON.parse(a.file_name); } catch { return null; }
      }).filter(Boolean);
      if (loaded.length > 0) setResults(loaded);
    }
  }, [savedAttachments]);

  // Save mutation — syncs all results to QuoteAttachment records
  const saveMutation = useMutation({
    mutationFn: async (currentResults) => {
      if (!quoteId) return;
      // Delete existing visualizer attachments
      for (const att of savedAttachments) {
        await base44.entities.QuoteAttachment.delete(att.id);
      }
      // Re-create one record per result
      for (const r of currentResults) {
        await base44.entities.QuoteAttachment.create({
          quote_id: quoteId,
          attachment_type: 'Visualizer',
          file_url: r.imageUrl,
          file_name: JSON.stringify(r),
          file_type: 'application/json',
        });
      }
      queryClient.invalidateQueries({ queryKey: ['attachments', quoteId] });
    },
  });

  // Wrap setResults to auto-save after any change when quoteId is present
  const setResultsAndSave = (updater) => {
    setResults(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (quoteId) {
        // Debounce save slightly to avoid double-saves on rapid updates
        setTimeout(() => saveMutation.mutate(next), 300);
      }
      return next;
    });
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        {quoteId ? (
          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
            {saveMutation.isPending ? <><Loader2 className="w-3 h-3 animate-spin" /> Saving...</> : results.length > 0 ? '✓ Auto-saved to quote' : ''}
          </span>
        ) : <span />}
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          disabled={results.length === 0}
          onClick={() => setSendDialogOpen(true)}
        >
          <Mail className="w-4 h-4" /> Send to Client
        </Button>
      </div>
      <Tabs defaultValue={defaultTab}>
        <TabsList className="mb-5">
          <TabsTrigger value="photo" className="gap-2">
            <Wand2 className="w-3.5 h-3.5" /> Room Visualizer
          </TabsTrigger>
          <TabsTrigger value="drawing" className="gap-2">
            <PenLine className="w-3.5 h-3.5" /> Drawings & Floor Plans
          </TabsTrigger>
        </TabsList>
        <TabsContent value="photo" className="mt-0">
          <PhotoVisualizer results={results} setResults={setResultsAndSave} />
        </TabsContent>
        <TabsContent value="drawing" className="mt-0">
          <DrawingGenerator results={results} setResults={setResultsAndSave} />
        </TabsContent>
      </Tabs>
      <SendVisualizerDialog
        open={sendDialogOpen}
        onClose={() => setSendDialogOpen(false)}
        results={results}
        customerEmail={customerEmail}
        customerName={customerName}
        salesRepName={salesRepName}
      />
    </div>
  );
}