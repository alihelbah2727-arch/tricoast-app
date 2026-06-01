import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Wand2, Paperclip, Mail, ArrowLeftRight, ChevronDown, ChevronUp } from 'lucide-react';
import { toast } from 'sonner';
import AISuggestionsPanel from './visualizer/AISuggestionsPanel';
import CompareView from './visualizer/CompareView';
import ShareVisualizationDialog from './visualizer/ShareVisualizationDialog';
import { STYLE_PALETTES } from './visualizer/StylePalettes';

const SURFACES = [
  { label: 'Floor Tiles', value: 'floor tiles' },
  { label: 'Shower Tiles', value: 'shower tiles' },
  { label: 'Backsplash', value: 'backsplash' },
  { label: 'Countertops', value: 'countertops' },
  { label: 'Vanity', value: 'vanity' },
  { label: 'Bathtub / Tub Surround', value: 'bathtub/tub surround' },
  { label: 'Wall Paint', value: 'walls' },
  { label: 'Cabinet Doors', value: 'cabinet doors' },
];

let nextId = 1;

export default function RenovationVisualizer({ quoteId, renovationType, customerEmail, customerName }) {
  const [surface, setSurface] = useState(SURFACES[0]);
  const [material, setMaterial] = useState('');
  const [extraNote, setExtraNote] = useState('');
  const [generating, setGenerating] = useState(false);
  const [results, setResults] = useState([]);
  const [showAI, setShowAI] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);
  const [savingId, setSavingId] = useState(null);

  const handleGenerate = async () => {
    if (!material.trim()) { toast.error('Please describe the material'); return; }
    setGenerating(true);
    try {
      const prompt = `A photorealistic interior design visualization of ${surface.value} with ${material}${extraNote ? `, ${extraNote}` : ''}. Professional renovation photography, well-lit, high quality.`;
      const { url } = await base44.integrations.Core.GenerateImage({ prompt });
      setResults(prev => [{ id: nextId++, surface: surface.label, material, note: extraNote, imageUrl: url, isDrawing: false }, ...prev]);
    } catch {
      toast.error('Failed to generate visualization');
    }
    setGenerating(false);
  };

  const handleSaveToAttachments = async (result) => {
    if (!quoteId) { toast.error('No quote ID available'); return; }
    setSavingId(result.id);
    try {
      const res = await fetch(result.imageUrl);
      const blob = await res.blob();
      const file = new File([blob], `visualization-${result.surface.replace(/\s+/g, '-').toLowerCase()}.png`, { type: 'image/png' });
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      await base44.entities.QuoteAttachment.create({
        quote_id: quoteId,
        file_name: `Visualization - ${result.surface} - ${result.material.slice(0, 40)}`,
        file_url,
        file_type: 'image/png',
        attachment_type: 'Photo',
        stage: 'General',
      });
      toast.success('Saved to attachments');
    } catch {
      toast.error('Failed to save attachment');
    }
    setSavingId(null);
  };

  const photoResults = results.filter(r => !r.isDrawing);

  return (
    <div className="space-y-4">
      {/* Style Palettes */}
      <div>
        <Label className="text-xs text-muted-foreground mb-2 block">Style Presets</Label>
        <div className="flex flex-wrap gap-1.5">
          {STYLE_PALETTES.map(p => (
            <button
              key={p.label}
              onClick={() => {
                const first = p.items[0];
                setSurface(first.surface);
                setMaterial(first.material);
              }}
              className="px-2.5 py-1 rounded-full border border-border text-xs hover:border-primary/50 hover:bg-primary/5 transition-all"
            >
              {p.emoji} {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Surface / Area</Label>
          <Select value={surface.value} onValueChange={v => setSurface(SURFACES.find(s => s.value === v))}>
            <SelectTrigger className="h-9 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SURFACES.map(s => (
                <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Material / Description</Label>
          <input
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            placeholder="e.g. white marble tiles"
            value={material}
            onChange={e => setMaterial(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleGenerate()}
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">Additional Notes (optional)</Label>
        <Textarea
          placeholder="e.g. modern style, warm lighting, open concept"
          value={extraNote}
          onChange={e => setExtraNote(e.target.value)}
          className="h-16 text-sm resize-none"
        />
      </div>

      <div className="flex gap-2">
        <Button onClick={handleGenerate} disabled={generating} className="flex-1 gap-2">
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
          {generating ? 'Generating…' : 'Visualize'}
        </Button>
        {photoResults.length >= 2 && (
          <Button variant="outline" size="icon" onClick={() => setShowCompare(v => !v)} title="Compare side by side">
            <ArrowLeftRight className="w-4 h-4" />
          </Button>
        )}
        <Button variant="outline" size="icon" onClick={() => setShowAI(v => !v)} title="AI Suggestions">
          {showAI ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </Button>
      </div>

      {/* AI Suggestions */}
      {showAI && (
        <div className="rounded-xl border border-border bg-muted/20 p-3">
          <AISuggestionsPanel
            renovationType={renovationType}
            onSelect={({ surface: s, material: m }) => {
              setSurface(s);
              setMaterial(m);
            }}
          />
        </div>
      )}

      {/* Compare View */}
      {showCompare && photoResults.length >= 2 && (
        <div className="rounded-xl border border-border bg-muted/20 p-4">
          <CompareView results={photoResults} onClose={() => setShowCompare(false)} />
        </div>
      )}

      {/* Results */}
      {results.length > 0 && (
        <div className="space-y-3">
          <Label className="text-xs text-muted-foreground">Generated Visualizations</Label>
          <div className="grid grid-cols-1 gap-3">
            {results.map(r => (
              <div key={r.id} className="rounded-xl overflow-hidden border border-border group relative">
                <img src={r.imageUrl} alt={r.material} className="w-full object-cover" />
                <div className="p-3 bg-muted/30 flex items-start justify-between gap-2">
                  <div>
                    <Badge variant="secondary" className="text-[10px] mb-1">{r.surface}</Badge>
                    <p className="text-xs font-medium text-foreground">{r.material}</p>
                    {r.note && <p className="text-[11px] text-muted-foreground mt-0.5 italic">{r.note}</p>}
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button
                      variant="ghost" size="icon" className="h-7 w-7"
                      title="Save to attachments"
                      disabled={savingId === r.id}
                      onClick={() => handleSaveToAttachments(r)}
                    >
                      {savingId === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Paperclip className="w-3.5 h-3.5" />}
                    </Button>
                    <Button
                      variant="ghost" size="icon" className="h-7 w-7"
                      title="Share with client"
                      onClick={() => setShareTarget(r)}
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Share Dialog */}
      {shareTarget && (
        <ShareVisualizationDialog
          open={!!shareTarget}
          onClose={() => setShareTarget(null)}
          visualization={shareTarget}
          customerEmail={customerEmail}
          customerName={customerName}
        />
      )}
    </div>
  );
}