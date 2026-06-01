import React, { useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Upload, Wand2, Loader2, Download, Trash2, ImageIcon, StickyNote, PenLine, Sparkles, GitCompare, Paperclip, Mail } from 'lucide-react';
import { toast } from 'sonner';

const SURFACE_TYPES = [
  { label: 'Backsplash', value: 'backsplash' },
  { label: 'Floor Tiles', value: 'floor tiles' },
  { label: 'Countertops', value: 'countertops' },
  { label: 'Vanity', value: 'vanity' },
  { label: 'Shower Tiles', value: 'shower tiles' },
  { label: 'Bathtub', value: 'bathtub/tub surround' },
  { label: 'Tub to Shower', value: 'tub — remove the bathtub completely and replace it with a walk-in shower' },
];

const STYLE_PALETTES = [
  {
    label: 'Modern Minimalist',
    icon: '⬜',
    surface: SURFACE_TYPES[0],
    material: 'white large-format porcelain tiles with matte finish',
  },
  {
    label: 'Warm Farmhouse',
    icon: '🌾',
    surface: SURFACE_TYPES[2],
    material: 'warm butcher block wood countertop with white ceramic farmhouse sink',
  },
  {
    label: 'Coastal Retreat',
    icon: '🌊',
    surface: SURFACE_TYPES[4],
    material: 'soft blue-grey mosaic glass tiles with sandy grout',
  },
  {
    label: 'Luxe Dark',
    icon: '🖤',
    surface: SURFACE_TYPES[1],
    material: 'dark charcoal slate floor tiles with matte black fixtures',
  },
  {
    label: 'Scandinavian',
    icon: '🪵',
    surface: SURFACE_TYPES[3],
    material: 'light oak floating vanity with white quartz countertop',
  },
  {
    label: 'Earthy Spa',
    icon: '🌿',
    surface: SURFACE_TYPES[4],
    material: 'warm travertine stone tiles with natural veining and warm beige tones',
  },
];

// Premade drawing prompt templates with dimension fields
const DRAWING_TEMPLATES = [
  {
    id: 'bathroom_floorplan',
    label: 'Bathroom Floor Plan',
    icon: '🛁',
    description: 'Top-down layout with fixtures',
    fields: [
      { key: 'width', label: 'Room Width', placeholder: 'e.g. 8 ft', unit: 'ft' },
      { key: 'length', label: 'Room Length', placeholder: 'e.g. 10 ft', unit: 'ft' },
      { key: 'toilet_location', label: 'Toilet Location', placeholder: 'e.g. left wall', unit: '' },
      { key: 'vanity_size', label: 'Vanity Width', placeholder: 'e.g. 36 in', unit: '' },
    ],
    buildPrompt: (d) =>
      `Architectural floor plan drawing of a bathroom, top-down view, clean blueprint style with labels. Room dimensions: ${d.width || '?'} wide by ${d.length || '?'} long. Toilet positioned near ${d.toilet_location || 'left wall'}. Vanity width: ${d.vanity_size || '36 in'}. Include shower/tub area, door swing, dimensions labeled. Professional technical drawing style.`,
  },
  {
    id: 'kitchen_floorplan',
    label: 'Kitchen Floor Plan',
    icon: '🍳',
    description: 'Top-down kitchen layout',
    fields: [
      { key: 'width', label: 'Room Width', placeholder: 'e.g. 12 ft', unit: 'ft' },
      { key: 'length', label: 'Room Length', placeholder: 'e.g. 14 ft', unit: 'ft' },
      { key: 'island', label: 'Island Size', placeholder: 'e.g. 4x2 ft or None', unit: '' },
      { key: 'layout', label: 'Cabinet Layout', placeholder: 'e.g. L-shape, U-shape, Galley', unit: '' },
    ],
    buildPrompt: (d) =>
      `Architectural floor plan of a kitchen, top-down view, clean blueprint style. Room dimensions: ${d.width || '?'} wide by ${d.length || '?'} long. Cabinet layout: ${d.layout || 'L-shape'}. ${d.island && d.island.toLowerCase() !== 'none' ? `Kitchen island: ${d.island}.` : 'No island.'} Include fridge, stove, sink positions, dimensions labeled. Professional technical drawing.`,
  },
  {
    id: 'bathroom_3d',
    label: 'Bathroom 3D Render',
    icon: '🚿',
    description: 'Photorealistic 3D bathroom view',
    fields: [
      { key: 'width', label: 'Room Width', placeholder: 'e.g. 8 ft', unit: 'ft' },
      { key: 'length', label: 'Room Length', placeholder: 'e.g. 10 ft', unit: 'ft' },
      { key: 'style', label: 'Design Style', placeholder: 'e.g. Modern, Traditional, Spa', unit: '' },
      { key: 'tile_color', label: 'Tile Color/Material', placeholder: 'e.g. white marble tiles', unit: '' },
      { key: 'vanity_style', label: 'Vanity Style', placeholder: 'e.g. floating white oak', unit: '' },
    ],
    buildPrompt: (d) =>
      `Photorealistic 3D interior render of a ${d.style || 'modern'} bathroom. Room: ${d.width || '8 ft'} wide by ${d.length || '10 ft'} long. Floor and wall tiles: ${d.tile_color || 'white marble'}. Vanity: ${d.vanity_style || 'floating white'}. Bright, professional lighting. High-end renovation photography style.`,
  },
  {
    id: 'shower_design',
    label: 'Shower / Tub Area',
    icon: '🚿',
    description: 'Detailed shower or tub surround view',
    fields: [
      { key: 'width', label: 'Shower Width', placeholder: 'e.g. 36 in', unit: '' },
      { key: 'depth', label: 'Shower Depth', placeholder: 'e.g. 36 in', unit: '' },
      { key: 'tile', label: 'Tile Style', placeholder: 'e.g. large format grey stone', unit: '' },
      { key: 'fixture', label: 'Fixture Finish', placeholder: 'e.g. brushed nickel, matte black', unit: '' },
      { key: 'niche', label: 'Niche / Shelf', placeholder: 'e.g. single niche, built-in bench', unit: '' },
    ],
    buildPrompt: (d) =>
      `Photorealistic render of a walk-in shower, ${d.width || '36 in'} wide by ${d.depth || '36 in'} deep. Tile: ${d.tile || 'large format grey stone'}. Fixture finish: ${d.fixture || 'brushed nickel'}. ${d.niche ? `Features: ${d.niche}.` : ''} Glass door, clean modern design. Professional renovation photography.`,
  },
  {
    id: 'vanity_design',
    label: 'Vanity Design',
    icon: '🪞',
    description: 'Front-facing vanity render',
    fields: [
      { key: 'width', label: 'Vanity Width', placeholder: 'e.g. 48 in', unit: '' },
      { key: 'style', label: 'Cabinet Style', placeholder: 'e.g. shaker, flat panel, raised panel', unit: '' },
      { key: 'color', label: 'Cabinet Color', placeholder: 'e.g. white, navy, warm grey', unit: '' },
      { key: 'countertop', label: 'Countertop Material', placeholder: 'e.g. white quartz, marble', unit: '' },
      { key: 'sinks', label: 'Number of Sinks', placeholder: 'e.g. 1 or 2', unit: '' },
    ],
    buildPrompt: (d) =>
      `Photorealistic front-facing render of a ${d.width || '48 in'} bathroom vanity. Cabinet style: ${d.style || 'shaker'} in ${d.color || 'white'}. Countertop: ${d.countertop || 'white quartz'}. ${d.sinks === '2' ? 'Double sink.' : 'Single sink.'} Large mirror above, soft lighting. Professional renovation photography.`,
  },
  {
    id: 'kitchen_render',
    label: 'Kitchen 3D Render',
    icon: '🏠',
    description: 'Photorealistic kitchen view',
    fields: [
      { key: 'width', label: 'Room Width', placeholder: 'e.g. 12 ft', unit: 'ft' },
      { key: 'style', label: 'Design Style', placeholder: 'e.g. Modern, Farmhouse, Traditional', unit: '' },
      { key: 'cabinet_color', label: 'Cabinet Color', placeholder: 'e.g. white shaker, dark grey', unit: '' },
      { key: 'countertop', label: 'Countertop', placeholder: 'e.g. white quartz, butcher block', unit: '' },
      { key: 'backsplash', label: 'Backsplash', placeholder: 'e.g. subway tile, herringbone', unit: '' },
    ],
    buildPrompt: (d) =>
      `Photorealistic 3D interior render of a ${d.style || 'modern'} kitchen, approximately ${d.width || '12 ft'} wide. Cabinets: ${d.cabinet_color || 'white shaker'}. Countertop: ${d.countertop || 'white quartz'}. Backsplash: ${d.backsplash || 'white subway tile'}. Bright natural lighting, professional renovation photography.`,
  },
];

function DrawingGenerator({ results, setResults }) {
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [dimensions, setDimensions] = useState({});
  const [customPrompt, setCustomPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [editingNoteIdx, setEditingNoteIdx] = useState(null);

  const selectTemplate = (tpl) => { setSelectedTemplate(tpl); setDimensions({}); };

  const buildFinalPrompt = () => {
    if (customPrompt.trim()) return customPrompt.trim();
    if (selectedTemplate) return selectedTemplate.buildPrompt(dimensions);
    return '';
  };

  const handleGenerate = async () => {
    const prompt = buildFinalPrompt();
    if (!prompt) { toast.error('Please select a template or enter a custom prompt'); return; }
    setGenerating(true);
    try {
      const { url } = await base44.integrations.Core.GenerateImage({ prompt });
      setResults(prev => [{ id: Date.now(), imageUrl: url, surface: selectedTemplate ? selectedTemplate.label : 'Custom', material: 'Drawing', color: '#607D8B', note: '', isDrawing: true }, ...prev]);
      toast.success('Drawing generated!');
    } catch { toast.error('Failed to generate drawing'); }
    setGenerating(false);
  };

  const updateNote = (idx, note) => setResults(prev => prev.map((r, i) => i === idx ? { ...r, note } : r));
  const removeResult = (idx) => setResults(prev => prev.filter((_, i) => i !== idx));
  const downloadImage = (url, label) => { const a = document.createElement('a'); a.href = url; a.download = `drawing-${label.replace(/\s+/g, '-').toLowerCase()}.png`; a.target = '_blank'; a.click(); };

  const drawingResults = results.filter(r => r.isDrawing);

  return (
    <div className="space-y-5">
      <div>
        <Label className="text-xs text-muted-foreground mb-2 block">1. Choose a drawing template</Label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {DRAWING_TEMPLATES.map(tpl => (
            <button key={tpl.id} onClick={() => selectTemplate(tpl)}
              className={`flex flex-col items-start gap-1 p-3 rounded-lg border text-left transition-all ${selectedTemplate?.id === tpl.id ? 'border-primary bg-primary/5 ring-2 ring-primary/20' : 'border-border hover:border-primary/40 bg-background'}`}>
              <span className="text-lg">{tpl.icon}</span>
              <span className="text-xs font-semibold leading-tight">{tpl.label}</span>
              <span className="text-[10px] text-muted-foreground leading-tight">{tpl.description}</span>
            </button>
          ))}
        </div>
      </div>

      {selectedTemplate && (
        <div>
          <Label className="text-xs text-muted-foreground mb-2 block">2. Enter dimensions & details</Label>
          <div className="grid grid-cols-2 gap-3 p-4 rounded-lg bg-muted/40 border border-border">
            {selectedTemplate.fields.map(f => (
              <div key={f.key}>
                <Label className="text-[11px] text-muted-foreground mb-1 block">{f.label}</Label>
                <Input value={dimensions[f.key] || ''} onChange={e => setDimensions(prev => ({ ...prev, [f.key]: e.target.value }))} placeholder={f.placeholder} className="h-8 text-xs" />
              </div>
            ))}
          </div>
          <div className="mt-2 p-3 rounded-lg bg-slate-50 border border-border">
            <p className="text-[10px] text-muted-foreground mb-1 font-medium uppercase tracking-wide">Generated prompt preview</p>
            <p className="text-xs text-foreground/70 leading-relaxed">{selectedTemplate.buildPrompt(dimensions)}</p>
          </div>
        </div>
      )}

      <div>
        <Label className="text-xs text-muted-foreground mb-2 block">{selectedTemplate ? 'Or override with a custom prompt' : '2. Or write a custom prompt'}</Label>
        <Textarea value={customPrompt} onChange={e => { setCustomPrompt(e.target.value); if (e.target.value) setSelectedTemplate(null); }} placeholder="e.g. Floor plan of a 9x7 ft bathroom with a corner shower, floating vanity and heated floors..." rows={3} className="text-xs" />
      </div>

      <Button onClick={handleGenerate} disabled={generating} className="w-full gap-2">
        {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <PenLine className="w-4 h-4" />}
        {generating ? 'Generating drawing...' : 'Generate Drawing'}
      </Button>
      <p className="text-xs text-muted-foreground text-center">Uses AI image generation — takes ~10 seconds</p>

      {drawingResults.length > 0 && (
        <div>
          <Label className="text-xs text-muted-foreground mb-3 block">Generated Drawings ({drawingResults.length})</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {drawingResults.map((r) => {
              const globalIdx = results.findIndex(res => res.id === r.id);
              return (
                <Card key={r.id} className="overflow-hidden">
                  <div className="relative group">
                    <img src={r.imageUrl} alt={r.surface} className="w-full object-contain max-h-72" />
                    <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => downloadImage(r.imageUrl, r.surface)}>
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="destructive" className="h-7 w-7" onClick={() => removeResult(globalIdx)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <div className="absolute bottom-2 left-2">
                      <Badge variant="secondary" className="text-[10px] bg-black/50 text-white border-0">{r.surface}</Badge>
                    </div>
                  </div>
                  <div className="p-3">
                    {editingNoteIdx === r.id ? (
                      <div className="space-y-2">
                        <Textarea value={r.note} onChange={e => updateNote(globalIdx, e.target.value)} placeholder="Add notes..." rows={2} className="text-xs" autoFocus />
                        <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => setEditingNoteIdx(null)}>Done</Button>
                      </div>
                    ) : (
                      <button className="flex items-start gap-2 w-full text-left" onClick={() => setEditingNoteIdx(r.id)}>
                        <StickyNote className="w-3.5 h-3.5 mt-0.5 text-muted-foreground shrink-0" />
                        <span className={`text-xs ${r.note ? 'text-foreground' : 'text-muted-foreground'}`}>{r.note || 'Add a note...'}</span>
                      </button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {drawingResults.length === 0 && !generating && (
        <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground">
          <PenLine className="w-9 h-9 mb-3 opacity-30" />
          <p className="text-sm">No drawings yet. Select a template above and generate.</p>
        </div>
      )}
    </div>
  );
}

function PhotoVisualizer({ results, setResults, materialItems = [], quoteId, customerEmail, renovationType }) {
  const [uploadedImage, setUploadedImage] = useState(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState(null);
  const [selectedSurface, setSelectedSurface] = useState(null);
  const [customColorName, setCustomColorName] = useState('');
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editingNoteIdx, setEditingNoteIdx] = useState(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareIdxA, setCompareIdxA] = useState(null);
  const [compareIdxB, setCompareIdxB] = useState(null);
  const [aiSuggestions, setAiSuggestions] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [savingToAttachments, setSavingToAttachments] = useState(null);
  const [sharingResult, setSharingResult] = useState(null);
  const [shareEmail, setShareEmail] = useState(customerEmail || '');
  const fileInputRef = useRef(null);
  const queryClient = useQueryClient();

  const handleMaterialSuggestionClick = (item) => {
    const name = item.material || item;
    setCustomColorName(name);
    const lowerName = name.toLowerCase();
    const matched = SURFACE_TYPES.find(s =>
      lowerName.includes(s.label.toLowerCase()) || s.label.toLowerCase().split(' ').some(w => lowerName.includes(w))
    );
    if (matched) setSelectedSurface(matched);
  };

  const applyPalette = (palette) => {
    setSelectedSurface(palette.surface);
    setCustomColorName(palette.material);
  };

  const loadAiSuggestions = async () => {
    setLoadingSuggestions(true);
    try {
      const res = await base44.integrations.Core.InvokeLLM({
        prompt: `Give me 6 popular material/color combinations for ${renovationType || 'a bathroom renovation'}. For each, give a short descriptive name that an AI image generator can use (e.g. "warm travertine stone tiles with natural veining"). Return JSON.`,
        response_json_schema: {
          type: 'object',
          properties: {
            suggestions: { type: 'array', items: { type: 'string' } }
          }
        }
      });
      setAiSuggestions(res.suggestions || []);
    } catch { toast.error('Failed to load suggestions'); }
    setLoadingSuggestions(false);
  };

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

  const handleGenerate = async () => {
    if (!uploadedImageUrl) { toast.error('Please upload a photo first'); return; }
    if (!selectedSurface) { toast.error('Please select a surface type'); return; }
    if (!customColorName) { toast.error('Please describe a material/color'); return; }
    const prompt = `Interior renovation visualization: Take this bathroom/kitchen photo and realistically replace the ${selectedSurface.value} with ${customColorName}. Keep everything else in the room exactly the same — lighting, fixtures, cabinetry, layout. Make it look like a professional renovation photo, photorealistic.`;
    setGenerating(true);
    try {
      const { url } = await base44.integrations.Core.GenerateImage({ prompt, existing_image_urls: [uploadedImageUrl] });
      setResults(prev => [{ id: Date.now(), imageUrl: url, surface: selectedSurface.label, material: customColorName, color: '#607D8B', note: '', isDrawing: false, savedToAttachments: false }, ...prev]);
      toast.success('Visualization generated!');
    } catch { toast.error('Failed to generate visualization'); }
    setGenerating(false);
  };

  const saveToAttachments = async (r) => {
    if (!quoteId || quoteId === 'new') { toast.error('Save the quote first'); return; }
    setSavingToAttachments(r.id);
    try {
      // Fetch the image and upload as a file
      const blob = await fetch(r.imageUrl).then(res => res.blob());
      const file = new File([blob], `visualization-${r.surface}-${r.material}.png`, { type: 'image/png' });
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      await base44.entities.QuoteAttachment.create({
        quote_id: quoteId,
        file_name: `Visualization - ${r.surface} - ${r.material}.png`,
        file_url,
        file_type: 'image/png',
        attachment_type: 'Photo',
      });
      queryClient.invalidateQueries({ queryKey: ['attachments', quoteId] });
      setResults(prev => prev.map(item => item.id === r.id ? { ...item, savedToAttachments: true } : item));
      toast.success('Saved to attachments!');
    } catch { toast.error('Failed to save to attachments'); }
    setSavingToAttachments(null);
  };

  const shareWithClient = async () => {
    if (!shareEmail) { toast.error('Enter an email address'); return; }
    if (!sharingResult) return;
    try {
      await base44.integrations.Core.SendEmail({
        to: shareEmail,
        subject: 'Your Renovation Visualization',
        body: `<p>Hi,</p><p>Please find your renovation visualization below:</p><p><strong>${sharingResult.surface} — ${sharingResult.material}</strong></p><img src="${sharingResult.imageUrl}" style="max-width:600px;width:100%;" />${sharingResult.note ? `<p><em>Note: ${sharingResult.note}</em></p>` : ''}<p>Let us know what you think!</p>`,
      });
      toast.success(`Visualization sent to ${shareEmail}`);
      setSharingResult(null);
    } catch { toast.error('Failed to send email'); }
  };

  const updateNote = (idx, note) => setResults(prev => prev.map((r, i) => i === idx ? { ...r, note } : r));
  const removeResult = (idx) => setResults(prev => prev.filter((_, i) => i !== idx));
  const downloadImage = (url, label) => { const a = document.createElement('a'); a.href = url; a.download = `visualization-${label.replace(/\s+/g, '-').toLowerCase()}.png`; a.target = '_blank'; a.click(); };

  const photoResults = results.filter(r => !r.isDrawing);
  const stepBase = materialItems.length > 0 ? 1 : 0;

  return (
    <div className="space-y-6">
      {/* Share dialog */}
      <Dialog open={!!sharingResult} onOpenChange={open => !open && setSharingResult(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Mail className="w-4 h-4" /> Share with Client</DialogTitle></DialogHeader>
          {sharingResult && (
            <div className="space-y-4">
              <img src={sharingResult.imageUrl} className="w-full rounded-lg object-contain max-h-40" alt="preview" />
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Recipient email</Label>
                <Input value={shareEmail} onChange={e => setShareEmail(e.target.value)} placeholder="client@email.com" className="h-9" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSharingResult(null)}>Cancel</Button>
            <Button onClick={shareWithClient} className="gap-2"><Mail className="w-4 h-4" /> Send</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Compare mode panel */}
      {compareMode && (
        <div className="p-4 bg-muted/30 rounded-xl border border-border space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-semibold flex items-center gap-2"><GitCompare className="w-4 h-4" /> Compare Mode</Label>
            <Button size="sm" variant="ghost" className="text-xs h-7" onClick={() => { setCompareMode(false); setCompareIdxA(null); setCompareIdxB(null); }}>Exit</Button>
          </div>
          {photoResults.length < 2 ? (
            <p className="text-xs text-muted-foreground">Generate at least 2 visualizations to compare.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1 block">Option A</Label>
                <select className="w-full text-xs border border-input rounded-md px-2 py-1 bg-background h-8" value={compareIdxA ?? ''} onChange={e => setCompareIdxA(Number(e.target.value))}>
                  <option value="">Select...</option>
                  {photoResults.map((r, i) => <option key={r.id} value={i}>{r.surface} — {r.material.slice(0, 30)}</option>)}
                </select>
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1 block">Option B</Label>
                <select className="w-full text-xs border border-input rounded-md px-2 py-1 bg-background h-8" value={compareIdxB ?? ''} onChange={e => setCompareIdxB(Number(e.target.value))}>
                  <option value="">Select...</option>
                  {photoResults.map((r, i) => <option key={r.id} value={i}>{r.surface} — {r.material.slice(0, 30)}</option>)}
                </select>
              </div>
              {compareIdxA !== null && compareIdxB !== null && (
                <div className="col-span-2 grid grid-cols-2 gap-3 mt-1">
                  {[compareIdxA, compareIdxB].map((idx, pos) => (
                    <div key={pos}>
                      <Badge variant="outline" className="text-[10px] mb-1">{pos === 0 ? 'A' : 'B'}</Badge>
                      <img src={photoResults[idx].imageUrl} className="w-full rounded-lg object-contain max-h-52 border" alt={`Option ${pos === 0 ? 'A' : 'B'}`} />
                      <p className="text-xs text-muted-foreground mt-1 truncate">{photoResults[idx].surface} · {photoResults[idx].material}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Upload */}
        <div>
          <Label className="text-xs text-muted-foreground mb-2 block">1. Upload a photo of the space</Label>
          <div className="border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-primary/50 hover:bg-muted/30 transition-all" style={{ minHeight: 200 }} onClick={() => fileInputRef.current?.click()}>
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
            <Button variant="ghost" size="sm" className="mt-2 text-xs text-muted-foreground" onClick={() => { setUploadedImage(null); setUploadedImageUrl(null); }}>Remove photo</Button>
          )}
        </div>

        <div className="space-y-4">
          {/* Quote materials quick-fill */}
          {materialItems.length > 0 && (
            <div>
              <Label className="text-xs text-muted-foreground mb-2 block">2. Quick-fill from quote materials</Label>
              <div className="flex flex-wrap gap-1.5 p-3 bg-muted/40 rounded-lg border border-border">
                {materialItems.filter(m => m.material).map((item, i) => (
                  <button key={i} onClick={() => handleMaterialSuggestionClick(item)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-all ${customColorName === item.material ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border hover:border-primary/50 hover:bg-primary/5'}`}>
                    {item.material}
                    {item.sku && <span className="text-[10px] opacity-60 ml-1">#{item.sku}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Style palettes */}
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">{stepBase + 2}. Or pick a style palette</Label>
            <div className="grid grid-cols-2 gap-1.5">
              {STYLE_PALETTES.map(p => (
                <button key={p.label} onClick={() => applyPalette(p)}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium border transition-all text-left ${selectedSurface?.value === p.surface.value && customColorName === p.material ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border hover:border-primary/40 hover:bg-primary/5'}`}>
                  <span>{p.icon}</span><span className="truncate">{p.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* AI suggestions */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <Label className="text-xs text-muted-foreground">{stepBase + 3}. AI suggestions for {renovationType || 'your project'}</Label>
              <Button size="sm" variant="ghost" className="h-6 text-xs gap-1 text-primary" onClick={loadAiSuggestions} disabled={loadingSuggestions}>
                {loadingSuggestions ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                {aiSuggestions.length > 0 ? 'Refresh' : 'Generate'}
              </Button>
            </div>
            {aiSuggestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 p-2 bg-purple-50 rounded-lg border border-purple-100">
                {aiSuggestions.map((s, i) => (
                  <button key={i} onClick={() => handleMaterialSuggestionClick(s)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-all ${customColorName === s ? 'bg-primary text-primary-foreground border-primary' : 'bg-white border-purple-200 hover:border-primary/50 hover:bg-primary/5'}`}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Surface selector */}
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">{stepBase + 4}. Select surface to change</Label>
            <div className="flex flex-wrap gap-2">
              {SURFACE_TYPES.map(s => (
                <button key={s.value} onClick={() => setSelectedSurface(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${selectedSurface?.value === s.value ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border hover:border-primary/50'}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Material description */}
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">{stepBase + 5}. Describe material / color</Label>
            <input type="text" placeholder="e.g. white marble, midnight blue gloss tiles, warm beige travertine..."
              value={customColorName}
              onChange={e => setCustomColorName(e.target.value)}
              className="w-full h-9 px-3 text-sm rounded-md border border-input bg-transparent placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
          </div>

          <Button onClick={handleGenerate} disabled={generating || uploading} className="w-full gap-2">
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {generating ? 'Generating visualization...' : 'Generate Visualization'}
          </Button>
          <p className="text-xs text-muted-foreground text-center">Uses AI image generation — takes ~10 seconds</p>
        </div>
      </div>

      {/* Results */}
      {photoResults.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <Label className="text-xs text-muted-foreground">Saved Visualizations ({photoResults.length})</Label>
            {photoResults.length >= 2 && (
              <Button size="sm" variant={compareMode ? 'secondary' : 'outline'} className="h-7 text-xs gap-1.5" onClick={() => setCompareMode(v => !v)}>
                <GitCompare className="w-3.5 h-3.5" /> {compareMode ? 'Hide Compare' : 'Compare'}
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {photoResults.map((r) => {
              const globalIdx = results.findIndex(res => res.id === r.id);
              return (
                <Card key={r.id} className="overflow-hidden">
                  <div className="relative group">
                    <img src={r.imageUrl} alt={`${r.surface} - ${r.material}`} className="w-full object-contain max-h-72" />
                    <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button size="icon" variant="secondary" className="h-7 w-7" title="Download" onClick={() => downloadImage(r.imageUrl, `${r.surface}-${r.material}`)}>
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="secondary" className="h-7 w-7" title="Save to attachments" disabled={savingToAttachments === r.id || r.savedToAttachments} onClick={() => saveToAttachments(r)}>
                        {savingToAttachments === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Paperclip className="w-3.5 h-3.5" />}
                      </Button>
                      <Button size="icon" variant="secondary" className="h-7 w-7" title="Share with client" onClick={() => { setSharingResult(r); setShareEmail(customerEmail || ''); }}>
                        <Mail className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="destructive" className="h-7 w-7" onClick={() => removeResult(globalIdx)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
                      <Badge variant="secondary" className="text-[10px] bg-black/50 text-white border-0">{r.surface} · {r.material}</Badge>
                      {r.savedToAttachments && <Badge className="text-[10px] bg-emerald-600 text-white border-0">Saved</Badge>}
                    </div>
                  </div>
                  <div className="p-3">
                    {editingNoteIdx === r.id ? (
                      <div className="space-y-2">
                        <Textarea value={r.note} onChange={e => updateNote(globalIdx, e.target.value)} placeholder="Add notes about this visualization..." rows={2} className="text-xs" autoFocus />
                        <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => setEditingNoteIdx(null)}>Done</Button>
                      </div>
                    ) : (
                      <button className="flex items-start gap-2 w-full text-left" onClick={() => setEditingNoteIdx(r.id)}>
                        <StickyNote className="w-3.5 h-3.5 mt-0.5 text-muted-foreground shrink-0" />
                        <span className={`text-xs ${r.note ? 'text-foreground' : 'text-muted-foreground'}`}>{r.note || 'Add a note...'}</span>
                      </button>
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
    </div>
  );
}

export default function RenovationVisualizer({ quoteId, customerEmail, renovationType }) {
  const [results, setResults] = useState([]);

  const { data: materialItems = [] } = useQuery({
    queryKey: ['materialItems', quoteId],
    queryFn: () => base44.entities.MaterialLineItem.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
  });

  return (
    <Tabs defaultValue="photo">
      <TabsList className="mb-5">
        <TabsTrigger value="photo" className="gap-2">
          <Wand2 className="w-3.5 h-3.5" /> Photo Visualizer
        </TabsTrigger>
        <TabsTrigger value="drawing" className="gap-2">
          <PenLine className="w-3.5 h-3.5" /> Drawings & Floor Plans
        </TabsTrigger>
      </TabsList>
      <TabsContent value="photo" className="mt-0">
        <PhotoVisualizer
          results={results}
          setResults={setResults}
          materialItems={materialItems}
          quoteId={quoteId}
          customerEmail={customerEmail}
          renovationType={renovationType}
        />
      </TabsContent>
      <TabsContent value="drawing" className="mt-0">
        <DrawingGenerator results={results} setResults={setResults} />
      </TabsContent>
    </Tabs>
  );
}