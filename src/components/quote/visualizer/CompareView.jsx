import React, { useState } from 'react';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowLeftRight, X } from 'lucide-react';

export default function CompareView({ results, onClose }) {
  const photoResults = results.filter(r => !r.isDrawing);
  const [leftId, setLeftId] = useState(photoResults[0]?.id || null);
  const [rightId, setRightId] = useState(photoResults[1]?.id || null);

  const left = photoResults.find(r => r.id === leftId);
  const right = photoResults.find(r => r.id === rightId);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ArrowLeftRight className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold">Side-by-Side Comparison</h3>
        </div>
        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* Left picker */}
        <div>
          <Label className="text-xs text-muted-foreground mb-1 block">Option A</Label>
          <select
            className="w-full text-xs border border-input rounded-md px-2 py-1.5 bg-transparent focus:outline-none h-8"
            value={leftId || ''}
            onChange={e => setLeftId(Number(e.target.value))}
          >
            {photoResults.map(r => (
              <option key={r.id} value={r.id}>{r.surface} · {r.material.slice(0, 30)}</option>
            ))}
          </select>
        </div>
        {/* Right picker */}
        <div>
          <Label className="text-xs text-muted-foreground mb-1 block">Option B</Label>
          <select
            className="w-full text-xs border border-input rounded-md px-2 py-1.5 bg-transparent focus:outline-none h-8"
            value={rightId || ''}
            onChange={e => setRightId(Number(e.target.value))}
          >
            {photoResults.map(r => (
              <option key={r.id} value={r.id}>{r.surface} · {r.material.slice(0, 30)}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {[left, right].map((r, i) => r ? (
          <div key={i} className="rounded-xl overflow-hidden border border-border">
            <img src={r.imageUrl} alt={r.material} className="w-full object-cover aspect-square" />
            <div className="p-2 bg-muted/30">
              <Badge variant="secondary" className="text-[10px]">{r.surface}</Badge>
              <p className="text-xs text-foreground mt-1 font-medium">{r.material}</p>
              {r.note && <p className="text-[11px] text-muted-foreground mt-0.5 italic">{r.note}</p>}
            </div>
          </div>
        ) : (
          <div key={i} className="rounded-xl border-2 border-dashed border-border flex items-center justify-center aspect-square text-xs text-muted-foreground">
            Select a visualization
          </div>
        ))}
      </div>
    </div>
  );
}