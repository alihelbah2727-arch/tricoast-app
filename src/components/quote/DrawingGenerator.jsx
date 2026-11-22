import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Download, Trash2, PenLine, Loader2, StickyNote } from 'lucide-react';
import { toast } from 'sonner';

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

export default function DrawingGenerator({ results, setResults }) {
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [dimensions, setDimensions] = useState({});
  const [customPrompt, setCustomPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [editingNoteIdx, setEditingNoteIdx] = useState(null);

  const handleGenerate = async () => {
    const prompt = customPrompt.trim() || (selectedTemplate ? selectedTemplate.buildPrompt(dimensions) : '');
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
              onClick={() => { setSelectedTemplate(tpl); setDimensions({}); }}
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