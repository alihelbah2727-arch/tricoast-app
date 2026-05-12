import React, { useState, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Upload, Wand2, Loader2, Download, Trash2, ImageIcon, StickyNote } from 'lucide-react';
import { toast } from 'sonner';

const SURFACE_TYPES = [
  { label: 'Backsplash', value: 'backsplash' },
  { label: 'Floor Tiles', value: 'floor tiles' },
  { label: 'Countertops', value: 'countertops' },
  { label: 'Vanity', value: 'vanity' },
  { label: 'Shower Tiles', value: 'shower tiles' },
  { label: 'Bathtub', value: 'bathtub/tub surround' },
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

export default function RenovationVisualizer({ quoteId }) {
  const [uploadedImage, setUploadedImage] = useState(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState(null);
  const [selectedSurface, setSelectedSurface] = useState(null);
  const [selectedMaterial, setSelectedMaterial] = useState(null);
  const [customColor, setCustomColor] = useState('#FFFFFF');
  const [customColorName, setCustomColorName] = useState('');
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [results, setResults] = useState([]);
  const [editingNoteIdx, setEditingNoteIdx] = useState(null);
  const fileInputRef = useRef(null);

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const localUrl = URL.createObjectURL(file);
    setUploadedImage(localUrl);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setUploadedImageUrl(file_url);
      toast.success('Image uploaded');
    } catch {
      toast.error('Failed to upload image');
    }
    setUploading(false);
  };

  const handleGenerate = async () => {
    if (!uploadedImageUrl) { toast.error('Please upload a photo first'); return; }
    if (!selectedSurface) { toast.error('Please select a surface type'); return; }
    if (!selectedMaterial && !customColorName) { toast.error('Please select or describe a material/color'); return; }

    const materialDesc = selectedMaterial ? selectedMaterial.value : `${customColorName} colored`;
    const prompt = `Interior renovation visualization: Take this bathroom/kitchen photo and realistically replace the ${selectedSurface.value} with ${materialDesc}. Keep everything else in the room exactly the same — lighting, fixtures, cabinetry, layout. Make it look like a professional renovation photo, photorealistic.`;

    setGenerating(true);
    try {
      const { url } = await base44.integrations.Core.GenerateImage({
        prompt,
        existing_image_urls: [uploadedImageUrl],
      });
      setResults(prev => [{
        id: Date.now(),
        imageUrl: url,
        surface: selectedSurface.label,
        material: selectedMaterial ? selectedMaterial.label : customColorName,
        color: selectedMaterial ? selectedMaterial.color : customColor,
        note: '',
      }, ...prev]);
      toast.success('Visualization generated!');
    } catch {
      toast.error('Failed to generate visualization');
    }
    setGenerating(false);
  };

  const updateNote = (idx, note) => {
    setResults(prev => prev.map((r, i) => i === idx ? { ...r, note } : r));
  };

  const removeResult = (idx) => {
    setResults(prev => prev.filter((_, i) => i !== idx));
  };

  const downloadImage = (url, label) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `visualization-${label.replace(/\s+/g, '-').toLowerCase()}.png`;
    a.target = '_blank';
    a.click();
  };

  return (
    <div className="space-y-6">
      {/* Upload */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <Label className="text-xs text-muted-foreground mb-2 block">1. Upload a photo of the space</Label>
          <div
            className="border-2 border-dashed border-border rounded-xl flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-primary/50 hover:bg-muted/30 transition-all"
            style={{ minHeight: 200 }}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            ) : uploadedImage ? (
              <img src={uploadedImage} alt="Uploaded space" className="w-full h-48 object-cover rounded-lg" />
            ) : (
              <>
                <div className="p-3 rounded-full bg-muted">
                  <Upload className="w-6 h-6 text-muted-foreground" />
                </div>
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
          {/* Surface selection */}
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">2. Select surface to change</Label>
            <div className="flex flex-wrap gap-2">
              {SURFACE_TYPES.map(s => (
                <button
                  key={s.value}
                  onClick={() => setSelectedSurface(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                    selectedSurface?.value === s.value
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background border-border hover:border-primary/50'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Material / Color selection */}
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">3. Choose material / color</Label>
            <div className="grid grid-cols-4 gap-2">
              {MATERIAL_STYLES.map(m => (
                <button
                  key={m.value}
                  onClick={() => { setSelectedMaterial(m); setCustomColorName(''); }}
                  title={m.label}
                  className={`flex flex-col items-center gap-1 p-2 rounded-lg border transition-all ${
                    selectedMaterial?.value === m.value
                      ? 'border-primary ring-2 ring-primary/30'
                      : 'border-border hover:border-primary/40'
                  }`}
                >
                  <div
                    className="w-8 h-8 rounded-md border border-border/50 shadow-sm"
                    style={{ backgroundColor: m.color }}
                  />
                  <span className="text-[10px] text-center leading-tight text-muted-foreground">{m.label}</span>
                </button>
              ))}
            </div>

            {/* Custom color */}
            <div className="mt-3 flex items-center gap-3 p-3 rounded-lg bg-muted/40 border border-border">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={customColor}
                  onChange={e => { setCustomColor(e.target.value); setSelectedMaterial(null); }}
                  className="w-9 h-9 rounded cursor-pointer border border-border"
                />
                <span className="text-xs text-muted-foreground">Custom</span>
              </div>
              <input
                type="text"
                placeholder="Describe (e.g. midnight blue gloss)"
                value={customColorName}
                onChange={e => { setCustomColorName(e.target.value); setSelectedMaterial(null); }}
                className="flex-1 text-xs bg-transparent border-none outline-none placeholder:text-muted-foreground/60"
              />
            </div>
          </div>

          <Button onClick={handleGenerate} disabled={generating || uploading} className="w-full gap-2">
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {generating ? 'Generating visualization...' : 'Generate Visualization'}
          </Button>
          <p className="text-xs text-muted-foreground text-center">Uses AI image generation — takes ~10 seconds</p>
        </div>
      </div>

      {/* Results */}
      {results.length > 0 && (
        <div>
          <Label className="text-xs text-muted-foreground mb-3 block">Saved Visualizations ({results.length})</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {results.map((r, idx) => (
              <Card key={r.id} className="overflow-hidden">
                <div className="relative group">
                  <img src={r.imageUrl} alt={`${r.surface} - ${r.material}`} className="w-full h-52 object-cover" />
                  <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => downloadImage(r.imageUrl, `${r.surface}-${r.material}`)}>
                      <Download className="w-3.5 h-3.5" />
                    </Button>
                    <Button size="icon" variant="destructive" className="h-7 w-7" onClick={() => removeResult(idx)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                  <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
                    <div className="w-4 h-4 rounded-full border border-white/60 shadow" style={{ backgroundColor: r.color }} />
                    <Badge variant="secondary" className="text-[10px] bg-black/50 text-white border-0">{r.surface} · {r.material}</Badge>
                  </div>
                </div>
                <div className="p-3">
                  {editingNoteIdx === idx ? (
                    <div className="space-y-2">
                      <Textarea
                        value={r.note}
                        onChange={e => updateNote(idx, e.target.value)}
                        placeholder="Add notes about this visualization..."
                        rows={2}
                        className="text-xs"
                        autoFocus
                      />
                      <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => setEditingNoteIdx(null)}>Done</Button>
                    </div>
                  ) : (
                    <button
                      className="flex items-start gap-2 w-full text-left group/note"
                      onClick={() => setEditingNoteIdx(idx)}
                    >
                      <StickyNote className="w-3.5 h-3.5 mt-0.5 text-muted-foreground shrink-0" />
                      <span className={`text-xs ${r.note ? 'text-foreground' : 'text-muted-foreground group-hover/note:text-foreground'}`}>
                        {r.note || 'Add a note...'}
                      </span>
                    </button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {results.length === 0 && !generating && (
        <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
          <ImageIcon className="w-10 h-10 mb-3 opacity-30" />
          <p className="text-sm">No visualizations yet. Upload a photo and generate your first one above.</p>
        </div>
      )}
    </div>
  );
}