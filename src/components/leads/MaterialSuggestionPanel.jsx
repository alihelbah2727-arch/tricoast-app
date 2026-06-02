import React, { useState } from 'react';
import { Package, DollarSign, ChevronDown, ChevronUp } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const DEFAULT_WASTE_PCT = 10;

const MATERIAL_TYPES = [
  {
    id: 'ceramic_tile',
    label: 'Ceramic Tile',
    category: 'Tile',
    defaultPricePerSqFt: 3.5,
    defaultInstallPerSqFt: 8,
    unit: 'tile',
    commonSizes: [
      { label: '12" × 12"', sqFt: 1 },
      { label: '18" × 18"', sqFt: 2.25 },
      { label: '24" × 24"', sqFt: 4 },
      { label: '12" × 24"', sqFt: 2 },
    ],
  },
  {
    id: 'porcelain_tile',
    label: 'Porcelain Tile',
    category: 'Tile',
    defaultPricePerSqFt: 5.5,
    defaultInstallPerSqFt: 9,
    unit: 'tile',
    commonSizes: [
      { label: '12" × 12"', sqFt: 1 },
      { label: '18" × 18"', sqFt: 2.25 },
      { label: '24" × 24"', sqFt: 4 },
      { label: '12" × 24"', sqFt: 2 },
    ],
  },
  {
    id: 'subway_tile',
    label: 'Subway Tile',
    category: 'Tile',
    defaultPricePerSqFt: 4.0,
    defaultInstallPerSqFt: 10,
    unit: 'tile',
    commonSizes: [
      { label: '3" × 6"', sqFt: 0.125 },
      { label: '4" × 8"', sqFt: 0.222 },
      { label: '4" × 12"', sqFt: 0.333 },
    ],
  },
  {
    id: 'lvp',
    label: 'Luxury Vinyl Plank (LVP)',
    category: 'Flooring',
    defaultPricePerSqFt: 4.5,
    defaultInstallPerSqFt: 3,
    unit: 'plank',
    commonSizes: [
      { label: '6" × 48" plank', sqFt: 2 },
      { label: '7" × 48" plank', sqFt: 2.33 },
      { label: '9" × 60" plank', sqFt: 3.75 },
    ],
  },
  {
    id: 'hardwood',
    label: 'Hardwood',
    category: 'Flooring',
    defaultPricePerSqFt: 8.0,
    defaultInstallPerSqFt: 5,
    unit: 'board',
    commonSizes: [
      { label: '3" × 36" strip', sqFt: 0.75 },
      { label: '5" × 48" plank', sqFt: 1.67 },
      { label: '7" × 60" plank', sqFt: 2.92 },
    ],
  },
  {
    id: 'laminate',
    label: 'Laminate',
    category: 'Flooring',
    defaultPricePerSqFt: 3.0,
    defaultInstallPerSqFt: 2.5,
    unit: 'plank',
    commonSizes: [
      { label: '5" × 48" plank', sqFt: 1.67 },
      { label: '7" × 48" plank', sqFt: 2.33 },
    ],
  },
  {
    id: 'carpet',
    label: 'Carpet',
    category: 'Flooring',
    defaultPricePerSqFt: 3.5,
    defaultInstallPerSqFt: 1.5,
    unit: 'sq ft',
    commonSizes: [{ label: 'Sold by sq ft', sqFt: 1 }],
  },
  {
    id: 'mosaic_tile',
    label: 'Mosaic / Backsplash Tile',
    category: 'Tile',
    defaultPricePerSqFt: 12.0,
    defaultInstallPerSqFt: 12,
    unit: 'sheet',
    commonSizes: [
      { label: '12" × 12" sheet', sqFt: 1 },
      { label: '12" × 24" sheet', sqFt: 2 },
    ],
  },
];

function Stat({ label, value, highlight }) {
  return (
    <div className="text-center">
      <div className={`text-base font-bold leading-tight ${highlight ? 'text-emerald-900' : 'text-emerald-800'}`}>{value}</div>
      <div className="text-xs text-emerald-600">{label}</div>
    </div>
  );
}

const BASEBOARD_PRICES = [
  { label: 'Basic MDF ($/ln ft)', default: 1.5 },
  { label: 'Hardwood ($/ln ft)', default: 4.0 },
  { label: 'PVC/Vinyl ($/ln ft)', default: 2.0 },
];

export default function MaterialSuggestionPanel({ areaSqFt, perimeterFt }) {
  const [selectedMaterialId, setSelectedMaterialId] = useState('ceramic_tile');
  const [selectedSizeIdx, setSelectedSizeIdx] = useState('0');
  const [pricePerSqFt, setPricePerSqFt] = useState(null); // null = use default
  const [installPerSqFt, setInstallPerSqFt] = useState(null);
  const [showInstall, setShowInstall] = useState(false);
  const [baseboardPriceIdx, setBaseboardPriceIdx] = useState('0');
  const [baseboardPriceOverride, setBaseboardPriceOverride] = useState(null);
  const [wastePct, setWastePct] = useState(DEFAULT_WASTE_PCT);

  const hasArea = areaSqFt && areaSqFt > 0;
  const hasPerimeter = perimeterFt && perimeterFt > 0;
  if (!hasArea && !hasPerimeter) return null;

  const mat = MATERIAL_TYPES.find(m => m.id === selectedMaterialId) || MATERIAL_TYPES[0];
  const size = mat.commonSizes[Number(selectedSizeIdx)] || mat.commonSizes[0];

  const effectivePrice = pricePerSqFt !== null ? pricePerSqFt : mat.defaultPricePerSqFt;
  const effectiveInstall = installPerSqFt !== null ? installPerSqFt : mat.defaultInstallPerSqFt;

  const areaWithWaste = areaSqFt ? areaSqFt * (1 + wastePct / 100) : 0;
  const unitsNeeded = Math.ceil(areaWithWaste / size.sqFt);
  const materialCost = areaWithWaste * effectivePrice;
  const installCost = showInstall ? areaWithWaste * effectiveInstall : 0;
  const totalCost = materialCost + installCost;

  const handleMaterialChange = (id) => {
    setSelectedMaterialId(id);
    setSelectedSizeIdx('0');
    setPricePerSqFt(null);
    setInstallPerSqFt(null);
  };

  const fmt = (n) => `$${n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;

  // Baseboard calcs — use same waste % as flooring
  const baseboardLinFt = perimeterFt ? perimeterFt * (1 + wastePct / 100) : null;
  const baseboardUnitPrice = baseboardPriceOverride !== null
    ? baseboardPriceOverride
    : BASEBOARD_PRICES[Number(baseboardPriceIdx)].default;
  const baseboardCost = baseboardLinFt ? baseboardLinFt * baseboardUnitPrice : null;

  return (
    <div className="mx-4 mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-emerald-600" />
          <span className="text-xs font-semibold text-emerald-800">
            Material Cost Estimate{hasArea ? ` — ${areaSqFt.toFixed(1)} sq ft` : ''}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-emerald-600">Waste:</span>
          <input
            type="number"
            min="0"
            max="50"
            step="1"
            value={wastePct}
            onChange={e => setWastePct(Math.max(0, Math.min(50, parseFloat(e.target.value) || 0)))}
            className="h-6 w-14 px-2 text-xs border border-emerald-300 rounded-md bg-white text-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-400"
          />
          <span className="text-xs text-emerald-600">%</span>
        </div>
      </div>

      {/* Row 1: Material type + size — only shown when area is known */}
      {!hasArea && <p className="text-xs text-emerald-600 italic">Close a shape to unlock flooring estimates.</p>}
      <div className={`flex flex-wrap gap-2 items-center ${!hasArea ? 'opacity-40 pointer-events-none' : ''}`}>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-emerald-700 whitespace-nowrap">Material:</span>
          <Select value={selectedMaterialId} onValueChange={handleMaterialChange}>
            <SelectTrigger className="h-7 text-xs w-52 border-emerald-300 bg-white text-emerald-800">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {['Tile', 'Flooring'].map(cat => (
                <React.Fragment key={cat}>
                  <div className="px-2 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide">{cat}</div>
                  {MATERIAL_TYPES.filter(m => m.category === cat).map(m => (
                    <SelectItem key={m.id} value={m.id} className="text-xs pl-4">{m.label}</SelectItem>
                  ))}
                </React.Fragment>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-xs text-emerald-700 whitespace-nowrap">Size:</span>
          <Select value={selectedSizeIdx} onValueChange={setSelectedSizeIdx}>
            <SelectTrigger className="h-7 text-xs w-40 border-emerald-300 bg-white text-emerald-800">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {mat.commonSizes.map((s, i) => (
                <SelectItem key={i} value={String(i)} className="text-xs">{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Row 2: Price inputs */}
      <div className={`flex flex-wrap gap-3 items-center ${!hasArea ? 'opacity-40 pointer-events-none' : ''}`}>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-emerald-700 whitespace-nowrap">Material $/sq ft:</span>
          <div className="relative">
            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-emerald-600">$</span>
            <input
              type="number"
              min="0"
              step="0.25"
              value={pricePerSqFt !== null ? pricePerSqFt : mat.defaultPricePerSqFt}
              onChange={e => setPricePerSqFt(parseFloat(e.target.value) || 0)}
              className="h-7 w-20 pl-5 pr-2 text-xs border border-emerald-300 rounded-md bg-white text-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-400"
            />
          </div>
        </div>

        <button
          onClick={() => setShowInstall(s => !s)}
          className="flex items-center gap-1 text-xs text-emerald-700 underline underline-offset-2 hover:text-emerald-900"
        >
          {showInstall ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          {showInstall ? 'Hide install cost' : '+ Add install cost'}
        </button>

        {showInstall && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-emerald-700 whitespace-nowrap">Install $/sq ft:</span>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-emerald-600">$</span>
              <input
                type="number"
                min="0"
                step="0.25"
                value={installPerSqFt !== null ? installPerSqFt : mat.defaultInstallPerSqFt}
                onChange={e => setInstallPerSqFt(parseFloat(e.target.value) || 0)}
                className="h-7 w-20 pl-5 pr-2 text-xs border border-emerald-300 rounded-md bg-white text-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-400"
              />
            </div>
          </div>
        )}
      </div>

      {/* Row 3: Calculated results */}
      <div className={`flex flex-wrap gap-4 items-center pt-1 border-t border-emerald-200 ${!hasArea ? 'opacity-40 pointer-events-none' : ''}`}>
        <Stat label={`${mat.unit}s needed`} value={unitsNeeded.toLocaleString()} />
        <Stat label="Area w/ waste" value={`${areaWithWaste.toFixed(1)} sq ft`} />
        <Stat label="Material cost" value={fmt(materialCost)} />
        {showInstall && <Stat label="Install cost" value={fmt(installCost)} />}
        <div className="ml-auto flex items-center gap-1.5 bg-emerald-700 text-white rounded-md px-3 py-1.5">
          <DollarSign className="w-3.5 h-3.5" />
          <div>
            <div className="text-base font-bold leading-tight">{fmt(totalCost)}</div>
            <div className="text-xs opacity-80">Flooring Total</div>
          </div>
        </div>
      </div>

      {/* Baseboard / Molding section — shows as soon as any segments are drawn */}
      {baseboardLinFt && (
        <div className="pt-2 border-t border-emerald-200 space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-emerald-800">Baseboard / Molding</span>
            <span className="text-xs text-emerald-600">— {perimeterFt.toFixed(1)} ln ft perimeter (+{wastePct}% waste = {baseboardLinFt.toFixed(1)} ln ft)</span>
          </div>
          <div className="flex flex-wrap gap-3 items-center">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-emerald-700 whitespace-nowrap">Material:</span>
              <Select value={baseboardPriceIdx} onValueChange={(v) => { setBaseboardPriceIdx(v); setBaseboardPriceOverride(null); }}>
                <SelectTrigger className="h-7 text-xs w-44 border-emerald-300 bg-white text-emerald-800">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BASEBOARD_PRICES.map((b, i) => (
                    <SelectItem key={i} value={String(i)} className="text-xs">{b.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-emerald-700 whitespace-nowrap">$/ln ft:</span>
              <div className="relative">
                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-emerald-600">$</span>
                <input
                  type="number"
                  min="0"
                  step="0.25"
                  value={baseboardPriceOverride !== null ? baseboardPriceOverride : BASEBOARD_PRICES[Number(baseboardPriceIdx)].default}
                  onChange={e => setBaseboardPriceOverride(parseFloat(e.target.value) || 0)}
                  className="h-7 w-20 pl-5 pr-2 text-xs border border-emerald-300 rounded-md bg-white text-emerald-800 focus:outline-none focus:ring-1 focus:ring-emerald-400"
                />
              </div>
            </div>
            <div className="ml-auto flex items-center gap-1.5 bg-slate-700 text-white rounded-md px-3 py-1.5">
              <DollarSign className="w-3.5 h-3.5" />
              <div>
                <div className="text-base font-bold leading-tight">{fmt(baseboardCost)}</div>
                <div className="text-xs opacity-80">Baseboard Est.</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}