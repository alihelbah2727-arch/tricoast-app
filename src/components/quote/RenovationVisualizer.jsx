import React, { useState, useRef, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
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
import { Upload, Wand2, Loader2, Download, Trash2, ImageIcon, StickyNote, PenLine, Send, Mail, ShoppingCart, Search } from 'lucide-react';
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

const MATERIAL_STYLES = [
  { label: 'White Marble', value: 'white marble', color: '#F5F5F5' },
  { label: 'Black Granite', value: 'black granite', color: '#2C2C2C' },
  { label: 'Grey Concrete', value: 'grey concrete', color: '#9E9E9E' },
  { label: 'Warm Beige', value: 'warm beige travertine', color: '#C4A882' },
  { label: 'Navy Blue', value: 'navy blue ceramic tiles', color: '#1A3A5C' },
  { label: 'Sage Green', value: 'sage green tiles', color: '#7D9B76' },
  { label: 'Terracotta', value: 'terracotta tiles', color: '#C17A5B' },
  { label: 'Slate Grey', value: 'slate grey stone', color: '#607D8B' },
  { label: 'Cream White', value: 'cream white subway tiles', color: '#FFF8E7' },
  { label: 'Charcoal', value: 'charcoal dark tiles', color: '#3C3C3C' },
  { label: 'Blush Pink', value: 'blush pink tiles', color: '#E8B4A0' },
  { label: 'Forest Green', value: 'deep forest green tiles', color: '#2D5016' },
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

  const selectTemplate = (tpl) => {
    setSelectedTemplate(tpl);
    setDimensions({});
  };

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
      setResults(prev => [{
        id: Date.now(),
        imageUrl: url,
        surface: selectedTemplate ? selectedTemplate.label : 'Custom',
        material: 'Drawing',
        color: '#607D8B',
        note: '',
        isDrawing: true,
      }, ...prev]);
      toast.success('Drawing generated!');
    } catch {
      toast.error('Failed to generate drawing');
    }
    setGenerating(false);
  };

  const updateNote = (idx, note) => setResults(prev => prev.map((r, i) => i === idx ? { ...r, note } : r));
  const removeResult = (idx) => setResults(prev => prev.filter((_, i) => i !== idx));
  const downloadImage = (url, label) => {
    const a = document.createElement('a');
    a.href = url; a.download = `drawing-${label.replace(/\s+/g, '-').toLowerCase()}.png`; a.target = '_blank'; a.click();
  };

  const drawingResults = results.filter(r => r.isDrawing);

  return (
    <div className="space-y-5">
      {/* Template picker */}
      <div>
        <Label className="text-xs text-muted-foreground mb-2 block">1. Choose a drawing template</Label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {DRAWING_TEMPLATES.map(tpl => (
            <button
              key={tpl.id}
              onClick={() => selectTemplate(tpl)}
              className={`flex flex-col items-start gap-1 p-3 rounded-lg border text-left transition-all ${
                selectedTemplate?.id === tpl.id
                  ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                  : 'border-border hover:border-primary/40 bg-background'
              }`}
            >
              <span className="text-lg">{tpl.icon}</span>
              <span className="text-xs font-semibold leading-tight">{tpl.label}</span>
              <span className="text-[10px] text-muted-foreground leading-tight">{tpl.description}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Dimension fields */}
      {selectedTemplate && (
        <div>
          <Label className="text-xs text-muted-foreground mb-2 block">2. Enter dimensions & details</Label>
          <div className="grid grid-cols-2 gap-3 p-4 rounded-lg bg-muted/40 border border-border">
            {selectedTemplate.fields.map(f => (
              <div key={f.key}>
                <Label className="text-[11px] text-muted-foreground mb-1 block">{f.label}</Label>
                <Input
                  value={dimensions[f.key] || ''}
                  onChange={e => setDimensions(prev => ({ ...prev, [f.key]: e.target.value }))}
                  placeholder={f.placeholder}
                  className="h-8 text-xs"
                />
              </div>
            ))}
          </div>
          {/* Preview the prompt */}
          <div className="mt-2 p-3 rounded-lg bg-slate-50 border border-border">
            <p className="text-[10px] text-muted-foreground mb-1 font-medium uppercase tracking-wide">Generated prompt preview</p>
            <p className="text-xs text-foreground/70 leading-relaxed">{selectedTemplate.buildPrompt(dimensions)}</p>
          </div>
        </div>
      )}

      {/* Or custom prompt */}
      <div>
        <Label className="text-xs text-muted-foreground mb-2 block">{selectedTemplate ? 'Or override with a custom prompt' : '2. Or write a custom prompt'}</Label>
        <Textarea
          value={customPrompt}
          onChange={e => { setCustomPrompt(e.target.value); if (e.target.value) setSelectedTemplate(null); }}
          placeholder="e.g. Floor plan of a 9x7 ft bathroom with a corner shower, floating vanity and heated floors..."
          rows={3}
          className="text-xs"
        />
      </div>

      <Button onClick={handleGenerate} disabled={generating} className="w-full gap-2">
        {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <PenLine className="w-4 h-4" />}
        {generating ? 'Generating drawing...' : 'Generate Drawing'}
      </Button>
      <p className="text-xs text-muted-foreground text-center">Uses AI image generation — takes ~10 seconds</p>

      {/* Drawing results */}
      {drawingResults.length > 0 && (
        <div>
          <Label className="text-xs text-muted-foreground mb-3 block">Generated Drawings ({drawingResults.length})</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {drawingResults.map((r, idx) => {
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
                      <button className="flex items-start gap-2 w-full text-left group/note" onClick={() => setEditingNoteIdx(r.id)}>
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

function HomeDepotMaterialSelector({ results, setResults }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [productData, setProductData] = useState(null);
  const [selectedSurface, setSelectedSurface] = useState(null);
  const [uploadedImage, setUploadedImage] = useState(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [editingNoteIdx, setEditingNoteIdx] = useState(null);
  const fileInputRef = useRef(null);

  const handleSearch = async () => {
    if (!searchQuery.trim()) { toast.error('Please enter a product name'); return; }
    setSearching(true);
    try {
      const response = await base44.functions.invoke('searchHomeDepotProduct', { productName: searchQuery });
      if (response.data.success) {
        setProductData(response.data.product);
        toast.success('Product found!');
      } else {
        toast.error('Product not found');
      }
    } catch {
      toast.error('Failed to search product');
    }
    setSearching(false);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedImage(URL.createObjectURL(file));
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setUploadedImageUrl(file_url);
      toast.success('Image uploaded');
    } catch { toast.error('Failed to upload image'); }
  };

  const handleGenerate = async () => {
    if (!uploadedImageUrl) { toast.error('Please upload a room photo first'); return; }
    if (!selectedSurface) { toast.error('Please select a surface type'); return; }
    if (!productData) { toast.error('Please search for a product first'); return; }
    
    const prompt = `Interior renovation visualization: Take this bathroom/kitchen photo and realistically replace the ${selectedSurface.value} with ${productData.description || productData.product_name}. The material should match the style and appearance from this product image: ${productData.image_url}. Keep everything else in the room exactly the same — lighting, fixtures, cabinetry, layout. Make it look like a professional renovation photo, photorealistic.`;
    
    setGenerating(true);
    try {
      const { url } = await base44.integrations.Core.GenerateImage({ prompt, existing_image_urls: [uploadedImageUrl, productData.image_url].filter(Boolean) });
      setResults(prev => [{
        id: Date.now(), imageUrl: url,
        surface: selectedSurface.label,
        material: productData.product_name,
        color: '#607D8B',
        note: productData.description || '',
        isDrawing: false,
        productUrl: productData.product_url,
        productSku: productData.sku,
      }, ...prev]);
      toast.success('Visualization generated!');
    } catch { toast.error('Failed to generate visualization'); }
    setGenerating(false);
  };

  const updateNote = (idx, note) => setResults(prev => prev.map((r, i) => i === idx ? { ...r, note } : r));
  const removeResult = (idx) => setResults(prev => prev.filter((_, i) => i !== idx));
  const downloadImage = (url, label) => {
    const a = document.createElement('a');
    a.href = url; a.download = `visualization-${label.replace(/\s+/g, '-').toLowerCase()}.png`; a.target = '_blank'; a.click();
  };

  const photoResults = results.filter(r => !r.isDrawing);

  return (
    <div className="space-y-6">
      {/* Step 1: Upload room photo */}
      <div>
        <Label className="text-xs text-muted-foreground mb-2 block">1. Upload a photo of the space</Label>
        <div
          className="border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-primary/50 hover:bg-muted/30 transition-all"
          style={{ minHeight: 200 }}
          onClick={() => fileInputRef.current?.click()}
        >
          {uploadedImage ? <img src={uploadedImage} alt="Uploaded space" className="w-full object-contain rounded-lg max-h-72" />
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

      {/* Step 2: Search Home Depot product */}
      <div>
        <Label className="text-xs text-muted-foreground mb-2 block">2. Search Home Depot product</Label>
        <div className="flex gap-2">
          <Input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="e.g. TrafficMaster 12x24 White Marble Tile"
            className="flex-1"
            onKeyDown={e => e.key === 'Enter' && handleSearch()}
          />
          <Button onClick={handleSearch} disabled={searching} className="gap-2">
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search
          </Button>
        </div>
        
        {productData && (
          <Card className="mt-3 p-4 bg-slate-50 border-border">
            <div className="flex gap-4">
              {productData.image_url && (
                <img src={productData.image_url} alt={productData.product_name} className="w-24 h-24 object-cover rounded-lg border" />
              )}
              <div className="flex-1">
                <h4 className="text-sm font-semibold text-foreground">{productData.product_name}</h4>
                {productData.sku && <p className="text-xs text-muted-foreground mt-1">SKU: {productData.sku}</p>}
                {productData.price && <p className="text-xs text-primary font-medium mt-1">{productData.price}</p>}
                {productData.description && <p className="text-xs text-muted-foreground mt-2 line-clamp-2">{productData.description}</p>}
                {productData.product_url && (
                  <a href={productData.product_url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline mt-2 inline-block">
                    View on Home Depot <ShoppingCart className="w-3 h-3 inline ml-1" />
                  </a>
                )}
              </div>
            </div>
          </Card>
        )}
      </div>

      {/* Step 3: Select surface */}
      <div>
        <Label className="text-xs text-muted-foreground mb-2 block">3. Select surface to change</Label>
        <div className="flex flex-wrap gap-2">
          {SURFACE_TYPES.map(s => (
            <button key={s.value} onClick={() => setSelectedSurface(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${selectedSurface?.value === s.value ? 'bg-primary text-primary-foreground border-primary' : 'bg-background border-border hover:border-primary/50'}`}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <Button onClick={handleGenerate} disabled={generating || !uploadedImageUrl || !productData || !selectedSurface} className="w-full gap-2">
        {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
        {generating ? 'Generating visualization...' : 'Generate Visualization'}
      </Button>
      <p className="text-xs text-muted-foreground text-center">Uses AI image generation — takes ~10 seconds</p>

      {/* Results */}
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
                      <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => downloadImage(r.imageUrl, `${r.surface}-${r.material}`)}>
                        <Download className="w-3.5 h-3.5" />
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
                    {r.productUrl && (
                      <a href={r.productUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline mb-2 block">
                        <ShoppingCart className="w-3 h-3 inline mr-1" /> View Product
                      </a>
                    )}
                    {editingNoteIdx === r.id ? (
                      <div className="space-y-2">
                        <Textarea value={r.note} onChange={e => updateNote(globalIdx, e.target.value)} placeholder="Add notes..." rows={2} className="text-xs" autoFocus />
                        <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => setEditingNoteIdx(null)}>Done</Button>
                      </div>
                    ) : (
                      <button className="flex items-start gap-2 w-full text-left group/note" onClick={() => setEditingNoteIdx(r.id)}>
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
          <p className="text-sm">No visualizations yet. Upload a photo, search a product, and generate.</p>
        </div>
      )}
    </div>
  );
}

function PhotoVisualizer({ results, setResults }) {
  const [uploadedImage, setUploadedImage] = useState(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState(null);
  const [materialImage, setMaterialImage] = useState(null);
  const [materialImageUrl, setMaterialImageUrl] = useState(null);
  const [materialImageUrlInput, setMaterialImageUrlInput] = useState('');
  const [selectedSurface, setSelectedSurface] = useState(null);
  const [selectedMaterial, setSelectedMaterial] = useState(null);
  const [customColor, setCustomColor] = useState('#FFFFFF');
  const [customColorName, setCustomColorName] = useState('');
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editingNoteIdx, setEditingNoteIdx] = useState(null);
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
    try {
      const { url } = await base44.integrations.Core.GenerateImage({ prompt, existing_image_urls: imageUrls });
      setResults(prev => [{
        id: Date.now(), imageUrl: url,
        surface: selectedSurface.label,
        material: materialImageUrl ? 'Custom Material (from URL)' : customColorName,
        color: '#607D8B',
        note: '', isDrawing: false,
      }, ...prev]);
      toast.success('Visualization generated!');
    } catch { toast.error('Failed to generate visualization'); }
    setGenerating(false);
  };

  const updateNote = (idx, note) => setResults(prev => prev.map((r, i) => i === idx ? { ...r, note } : r));
  const removeResult = (idx) => setResults(prev => prev.filter((_, i) => i !== idx));
  const downloadImage = (url, label) => {
    const a = document.createElement('a');
    a.href = url; a.download = `visualization-${label.replace(/\s+/g, '-').toLowerCase()}.png`; a.target = '_blank'; a.click();
  };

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
            <Label className="text-xs text-muted-foreground mb-2 block">3. Paste material image URL (optional)</Label>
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
                <img src={materialImage} alt="Material from URL" className="w-full object-cover rounded max-h-32 border" />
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
              onChange={e => { setCustomColorName(e.target.value); setSelectedMaterial(null); }}
              className="w-full h-9 px-3 text-sm rounded-md border border-input bg-transparent placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
          </div>

          <Button onClick={handleGenerate} disabled={generating || uploading || (!materialImageUrl && !customColorName)} className="w-full gap-2">
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {generating ? 'Generating visualization...' : 'Generate Visualization'}
          </Button>
          <p className="text-xs text-muted-foreground text-center">Uses AI image generation — takes ~10 seconds</p>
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
                      <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => downloadImage(r.imageUrl, `${r.surface}-${r.material}`)}>
                        <Download className="w-3.5 h-3.5" />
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

  return (
    <div>
      <div className="flex justify-end mb-4">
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
            <Wand2 className="w-3.5 h-3.5" /> Photo Visualizer
          </TabsTrigger>
          <TabsTrigger value="homedepot" className="gap-2">
            <ShoppingCart className="w-3.5 h-3.5" /> Home Depot Materials
          </TabsTrigger>
          <TabsTrigger value="drawing" className="gap-2">
            <PenLine className="w-3.5 h-3.5" /> Drawings & Floor Plans
          </TabsTrigger>
        </TabsList>
        <TabsContent value="photo" className="mt-0">
          <PhotoVisualizer results={results} setResults={setResults} />
        </TabsContent>
        <TabsContent value="homedepot" className="mt-0">
          <HomeDepotMaterialSelector results={results} setResults={setResults} />
        </TabsContent>
        <TabsContent value="drawing" className="mt-0">
          <DrawingGenerator results={results} setResults={setResults} />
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