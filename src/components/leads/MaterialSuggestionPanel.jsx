import React, { useState } from 'react';
import { Package } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// Common tile/flooring sizes in inches × inches
const TILE_SIZES = [
  { label: '12" × 12" (1 sq ft)', w: 12, h: 12 },
  { label: '18" × 18" (2.25 sq ft)', w: 18, h: 18 },
  { label: '24" × 24" (4 sq ft)', w: 24, h: 24 },
  { label: '12" × 24" (2 sq ft)', w: 12, h: 24 },
  { label: '3" × 6" Subway', w: 3, h: 6 },
  { label: '4" × 4"', w: 4, h: 4 },
  { label: '6" × 6"', w: 6, h: 6 },
  { label: '6" × 24" Plank', w: 6, h: 24 },
];

const WASTE_PCT = 10; // percent

export default function MaterialSuggestionPanel({ areaSqFt }) {
  const [selectedSize, setSelectedSize] = useState('0');

  if (!areaSqFt || areaSqFt <= 0) return null;

  const tileSize = TILE_SIZES[Number(selectedSize)];
  const tileSqFt = (tileSize.w * tileSize.h) / 144;
  const areaWithWaste = areaSqFt * (1 + WASTE_PCT / 100);
  const tilesNeeded = Math.ceil(areaWithWaste / tileSqFt);
  const boxesOf10 = Math.ceil(tilesNeeded / 10);

  return (
    <div className="mx-4 mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
      <div className="flex items-center gap-2 mb-2">
        <Package className="w-4 h-4 text-emerald-600" />
        <span className="text-xs font-semibold text-emerald-800">Material Estimate — {areaSqFt.toFixed(1)} sq ft area</span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-emerald-700">Tile / Flooring size:</span>
          <Select value={selectedSize} onValueChange={setSelectedSize}>
            <SelectTrigger className="h-7 text-xs w-44 border-emerald-300 bg-white text-emerald-800">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TILE_SIZES.map((t, i) => (
                <SelectItem key={i} value={String(i)} className="text-xs">{t.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-4 flex-wrap">
          <Stat label="Tiles needed" value={tilesNeeded} note={`+${WASTE_PCT}% waste`} />
          <Stat label="Area w/ waste" value={`${areaWithWaste.toFixed(1)} sq ft`} />
          <Stat label="Boxes of 10" value={boxesOf10} />
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, note }) {
  return (
    <div className="text-center">
      <div className="text-lg font-bold text-emerald-800 leading-tight">{value}</div>
      <div className="text-xs text-emerald-600">{label}{note ? ` (${note})` : ''}</div>
    </div>
  );
}