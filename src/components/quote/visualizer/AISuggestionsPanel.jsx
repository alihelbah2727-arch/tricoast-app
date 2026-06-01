import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

export default function AISuggestionsPanel({ renovationType, onSelect }) {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);

  const generate = async () => {
    setLoading(true);
    try {
      const result = await base44.integrations.Core.InvokeLLM({
        prompt: `You are a professional interior designer specializing in home renovations. 
For a "${renovationType || 'bathroom'}" renovation, suggest 6 popular material/color combinations that clients love. 
Each suggestion should include a surface type and a material description.
Return exactly 6 suggestions.`,
        response_json_schema: {
          type: 'object',
          properties: {
            suggestions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  surface: { type: 'string', description: 'e.g. Floor Tiles, Backsplash, Countertops, Vanity, Shower Tiles' },
                  material: { type: 'string', description: 'Descriptive material/color, e.g. warm beige travertine tiles' },
                  style_name: { type: 'string', description: 'Short style label, e.g. Modern Spa' },
                },
              },
            },
          },
        },
      });
      setSuggestions(result.suggestions || []);
      setGenerated(true);
    } catch {
      toast.error('Failed to generate suggestions');
    }
    setLoading(false);
  };

  const SURFACE_MAP = {
    'Floor Tiles': { label: 'Floor Tiles', value: 'floor tiles' },
    'Backsplash': { label: 'Backsplash', value: 'backsplash' },
    'Countertops': { label: 'Countertops', value: 'countertops' },
    'Vanity': { label: 'Vanity', value: 'vanity' },
    'Shower Tiles': { label: 'Shower Tiles', value: 'shower tiles' },
    'Bathtub': { label: 'Bathtub', value: 'bathtub/tub surround' },
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-muted-foreground">AI Material Suggestions</Label>
        <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs" onClick={generate} disabled={loading}>
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          {generated ? 'Regenerate' : 'Generate Ideas'}
        </Button>
      </div>

      {suggestions.length > 0 && (
        <div className="grid grid-cols-1 gap-1.5">
          {suggestions.map((s, i) => {
            const surfaceObj = SURFACE_MAP[s.surface] || { label: s.surface, value: s.surface.toLowerCase() };
            return (
              <button
                key={i}
                onClick={() => onSelect({ surface: surfaceObj, material: s.material })}
                className="flex items-start gap-2 px-3 py-2 rounded-lg border border-border hover:border-primary/50 hover:bg-primary/5 text-left transition-all group"
              >
                <Sparkles className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0 opacity-60 group-hover:opacity-100" />
                <div>
                  <span className="text-xs font-medium text-foreground">{s.style_name}</span>
                  <span className="text-xs text-muted-foreground ml-1.5">· {s.surface}</span>
                  <p className="text-[11px] text-muted-foreground mt-0.5">{s.material}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {!generated && !loading && (
        <p className="text-[11px] text-muted-foreground italic">Click "Generate Ideas" to get AI-powered material suggestions based on the renovation type.</p>
      )}
    </div>
  );
}