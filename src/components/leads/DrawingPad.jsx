import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Eraser, Trash2, Save, Loader2, Pen, Ruler } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const COLORS = ['#1e293b', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899', '#ffffff'];
const THICKNESSES = [2, 4, 8, 14];
// Scale options: pixels per foot
const SCALE_OPTIONS = [
  { label: '1ft = 20px', value: 20 },
  { label: '1ft = 40px', value: 40 },
  { label: '1ft = 80px', value: 80 },
];

export default function DrawingPad({ open, onClose, onSave }) {
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [color, setColor] = useState('#1e293b');
  const [thickness, setThickness] = useState(4);
  const [isEraser, setIsEraser] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState('');
  const lastPos = useRef(null);
  const strokePoints = useRef([]);
  const snapshotBeforeStroke = useRef(null);
  const [straightenMode, setStraightenMode] = useState(false);
  const [pixelsPerFoot, setPixelsPerFoot] = useState(40);
  // Tracks all snapped straight-line segments for area calculation
  const snappedSegments = useRef([]);

  const drawGrid = (ctx, canvas) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.5;
    const spacing = 40;
    for (let x = 0; x <= canvas.width; x += spacing) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += spacing) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
  };

  useEffect(() => {
    if (!open) return;
    setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      drawGrid(canvas.getContext('2d'), canvas);
    }, 50);
  }, [open]);

  const getPos = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const startDraw = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    setIsDrawing(true);
    const pos = getPos(e, canvas);
    lastPos.current = pos;
    strokePoints.current = [pos];
    // Save canvas state before this stroke so we can restore it if we straighten
    if (straightenMode && !isEraser) {
      const ctx = canvas.getContext('2d');
      snapshotBeforeStroke.current = ctx.getImageData(0, 0, canvas.width, canvas.height);
    } else {
      snapshotBeforeStroke.current = null;
    }
  };

  const draw = useCallback((e) => {
    e.preventDefault();
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pos = getPos(e, canvas);
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = isEraser ? '#f8fafc' : color;
    ctx.lineWidth = isEraser ? thickness * 3 : thickness;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastPos.current = pos;
    strokePoints.current.push(pos);
  }, [isDrawing, color, thickness, isEraser]);

  const stopDraw = useCallback(() => {
    if (!isDrawing) return;
    setIsDrawing(false);

    if (!straightenMode || isEraser) {
      strokePoints.current = [];
      return;
    }

    const points = strokePoints.current;
    strokePoints.current = [];
    if (points.length < 2) return;

    const start = points[0];
    const end = points[points.length - 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 10) return;

    // Calculate max perpendicular deviation from the straight line start→end
    const maxDeviation = points.reduce((max, p) => {
      const t = ((p.x - start.x) * dx + (p.y - start.y) * dy) / (len * len);
      const projX = start.x + t * dx;
      const projY = start.y + t * dy;
      const dev = Math.sqrt((p.x - projX) ** 2 + (p.y - projY) ** 2);
      return Math.max(max, dev);
    }, 0);

    // If deviation is small relative to length, it's a "straight" stroke — snap it
    if (maxDeviation / len < 0.25) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');

      // Snap start/end to nearby existing endpoints for cleaner polygon closure
      const snappedStart = snapToNearestEndpoint(start);
      const snappedEnd = snapToNearestEndpoint(end);

      // Restore canvas to before the freehand stroke, then draw a clean straight line
      if (snapshotBeforeStroke.current) {
        ctx.putImageData(snapshotBeforeStroke.current, 0, 0);
      }
      ctx.beginPath();
      ctx.moveTo(snappedStart.x, snappedStart.y);
      ctx.lineTo(snappedEnd.x, snappedEnd.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = thickness;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Draw measurement label
      const snappedLen = Math.hypot(snappedEnd.x - snappedStart.x, snappedEnd.y - snappedStart.y);
      const totalInches = Math.round((snappedLen / pixelsPerFoot) * 12);
      const feet = Math.floor(totalInches / 12);
      const inches = totalInches % 12;
      const label = feet > 0 ? (inches > 0 ? `${feet}' ${inches}"` : `${feet}'`) : `${inches}"`;

      const midX = (snappedStart.x + snappedEnd.x) / 2;
      const midY = (snappedStart.y + snappedEnd.y) / 2;
      const angle = Math.atan2(snappedEnd.y - snappedStart.y, snappedEnd.x - snappedStart.x);
      const perpX = -Math.sin(angle) * 14;
      const perpY = Math.cos(angle) * 14;

      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const textWidth = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.roundRect(midX + perpX - textWidth / 2 - 4, midY + perpY - 9, textWidth + 8, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.fillText(label, midX + perpX, midY + perpY);

      // Register segment and check for closed polygon
      snappedSegments.current = [...snappedSegments.current, { start: snappedStart, end: snappedEnd }];
      const polygon = findClosedPolygon(snappedSegments.current);
      if (polygon) {
        drawAreaLabel(ctx, polygon, pixelsPerFoot);
      }
    }
    snapshotBeforeStroke.current = null;
  }, [isDrawing, straightenMode, isEraser, color, thickness, pixelsPerFoot]);

  // --- Area detection helpers ---

  // Snap a point to the nearest existing segment endpoint within a threshold
  const snapToNearestEndpoint = (pt, threshold = 20) => {
    let nearest = null;
    let bestDist = Infinity;
    for (const seg of snappedSegments.current) {
      for (const ep of [seg.start, seg.end]) {
        const d = Math.hypot(pt.x - ep.x, pt.y - ep.y);
        if (d < threshold && d < bestDist) { bestDist = d; nearest = ep; }
      }
    }
    return nearest || pt;
  };

  // Build adjacency list and find a closed polygon loop starting from a given node key
  const findClosedPolygon = (segments) => {
    if (segments.length < 3) return null;
    const SNAP = 20;
    const keyOf = (p) => `${Math.round(p.x / SNAP) * SNAP},${Math.round(p.y / SNAP) * SNAP}`;

    // Build adjacency
    const adj = {};
    for (const seg of segments) {
      const a = keyOf(seg.start), b = keyOf(seg.end);
      if (!adj[a]) adj[a] = [];
      if (!adj[b]) adj[b] = [];
      adj[a].push({ key: b, pt: seg.end });
      adj[b].push({ key: a, pt: seg.start });
    }

    // DFS to find a cycle of length >= 3
    const nodes = Object.keys(adj);
    for (const startKey of nodes) {
      const visited = new Map();
      const path = [];
      const dfs = (key, prevKey) => {
        if (visited.has(key)) {
          if (key === startKey && path.length >= 3) return [...path];
          return null;
        }
        visited.set(key, true);
        path.push(key);
        for (const neighbor of (adj[key] || [])) {
          if (neighbor.key === prevKey) continue;
          const result = dfs(neighbor.key, key);
          if (result) return result;
        }
        path.pop();
        visited.delete(key);
        return null;
      };
      const cycle = dfs(startKey, null);
      if (cycle) {
        // Convert keys back to points
        const pts = cycle.map(k => {
          const [x, y] = k.split(',').map(Number);
          return { x, y };
        });
        return pts;
      }
    }
    return null;
  };

  // Shoelace formula — area in square pixels
  const polygonArea = (pts) => {
    let area = 0;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      area += pts[i].x * pts[j].y;
      area -= pts[j].x * pts[i].y;
    }
    return Math.abs(area) / 2;
  };

  // Centroid of polygon
  const polygonCentroid = (pts) => {
    const n = pts.length;
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p.x; cy += p.y; }
    return { x: cx / n, y: cy / n };
  };

  const drawAreaLabel = (ctx, pts, pixPerFt) => {
    const areaSqPx = polygonArea(pts);
    const areaSqFt = areaSqPx / (pixPerFt * pixPerFt);
    const label = areaSqFt < 1
      ? `${Math.round(areaSqFt * 144)} sq in`
      : `${areaSqFt.toFixed(1)} sq ft`;

    const c = polygonCentroid(pts);

    // Shaded fill
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(59,130,246,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(59,130,246,0.4)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();

    // Area label badge
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(label).width;
    const pad = 8, rh = 22;
    ctx.fillStyle = 'rgba(59,130,246,0.92)';
    ctx.beginPath();
    ctx.roundRect(c.x - tw / 2 - pad, c.y - rh / 2, tw + pad * 2, rh, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, c.x, c.y);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    drawGrid(canvas.getContext('2d'), canvas);
    snappedSegments.current = [];
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    setSaving(true);
    canvas.toBlob(async (blob) => {
      const file = new File([blob], `sketch-${Date.now()}.png`, { type: 'image/png' });
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      onSave(file_url, notes);
      setSaving(false);
      toast.success('Sketch saved!');
      onClose();
    }, 'image/png');
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden">
        <DialogHeader className="px-5 pt-5 pb-3 border-b">
          <DialogTitle className="flex items-center gap-2">
            <Pen className="w-4 h-4 text-primary" /> Design Sketch
          </DialogTitle>
        </DialogHeader>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 bg-muted/30 border-b">
          {/* Colors */}
          <div className="flex items-center gap-1.5">
            {COLORS.map(c => (
              <button
                key={c}
                onClick={() => { setColor(c); setIsEraser(false); }}
                className={`w-6 h-6 rounded-full border-2 transition-transform hover:scale-110 ${
                  color === c && !isEraser ? 'border-primary scale-110 shadow' : 'border-transparent'
                }`}
                style={{ backgroundColor: c, boxShadow: c === '#ffffff' ? 'inset 0 0 0 1px #cbd5e1' : undefined }}
              />
            ))}
          </div>

          <div className="w-px h-6 bg-border" />

          {/* Thickness */}
          <div className="flex items-center gap-1.5">
            {THICKNESSES.map(t => (
              <button
                key={t}
                onClick={() => setThickness(t)}
                className={`rounded-full bg-slate-400 transition-all hover:bg-slate-600 ${
                  thickness === t ? 'bg-slate-700 ring-2 ring-primary ring-offset-1' : ''
                }`}
                style={{ width: t + 8, height: t + 8 }}
              />
            ))}
          </div>

          <div className="w-px h-6 bg-border" />

          {/* Eraser */}
          <button
            onClick={() => setIsEraser(e => !e)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
              isEraser ? 'bg-secondary text-secondary-foreground border-secondary' : 'border-border text-muted-foreground hover:border-foreground'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" /> Eraser
          </button>

          {/* Auto-straighten */}
          <button
            onClick={() => setStraightenMode(s => !s)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
              straightenMode ? 'bg-blue-50 text-blue-700 border-blue-300' : 'border-border text-muted-foreground hover:border-foreground'
            }`}
            title="Auto-straighten lines when enabled"
          >
            <Ruler className="w-3.5 h-3.5" /> Auto-Straighten
          </button>

          {/* Scale selector — only shown when straighten mode is active */}
          {straightenMode && (
            <Select value={String(pixelsPerFoot)} onValueChange={v => setPixelsPerFoot(Number(v))}>
              <SelectTrigger className="h-7 text-xs w-28 border-blue-300 text-blue-700 bg-blue-50">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SCALE_OPTIONS.map(o => (
                  <SelectItem key={o.value} value={String(o.value)} className="text-xs">{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={clearCanvas} className="gap-1.5 text-xs">
              <Trash2 className="w-3.5 h-3.5" /> Clear
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving} className="gap-1.5 text-xs">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : 'Save Sketch'}
            </Button>
          </div>
        </div>

        {/* Notes */}
        <div className="px-4 pt-3 pb-1 border-t bg-background">
          <Textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Add notes about this sketch (optional)..."
            rows={2}
            className="text-sm resize-none"
          />
        </div>

        {/* Canvas */}
        <div className="p-4 bg-slate-100">
          <canvas
            ref={canvasRef}
            width={800}
            height={480}
            className="w-full rounded-lg shadow-inner border border-slate-200 touch-none"
            style={{ cursor: isEraser ? 'cell' : 'crosshair', background: '#f8fafc' }}
            onMouseDown={startDraw}
            onMouseMove={draw}
            onMouseUp={stopDraw}
            onMouseLeave={stopDraw}
            onTouchStart={startDraw}
            onTouchMove={draw}
            onTouchEnd={stopDraw}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}