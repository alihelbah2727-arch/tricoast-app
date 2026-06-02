import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Eraser, Trash2, Save, Loader2, Pen, Ruler } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import MaterialSuggestionPanel from './MaterialSuggestionPanel';
import RoomTemplates, { TEMPLATES } from './RoomTemplates';

const COLORS = ['#1e293b', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899', '#ffffff'];
const THICKNESSES = [2, 4, 8, 14];
const SCALE_OPTIONS = [
  { label: '1ft = 20px', value: 20 },
  { label: '1ft = 40px', value: 40 },
  { label: '1ft = 80px', value: 80 },
];
const SNAP_THRESHOLD = 24; // pixels

export default function DrawingPad({ open, onClose, onSave }) {
  const canvasRef = useRef(null);
  const overlayRef = useRef(null); // snap indicator layer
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
  const snappedSegments = useRef([]);
  const [detectedAreaSqFt, setDetectedAreaSqFt] = useState(null);
  const [perimeterFt, setPerimeterFt] = useState(null);
  // Refs for values used in callbacks to avoid stale closures
  const straightenModeRef = useRef(false);
  const isEraserRef = useRef(false);
  const colorRef = useRef('#1e293b');
  const thicknessRef = useRef(4);
  const pixelsPerFootRef = useRef(40);

  useEffect(() => { straightenModeRef.current = straightenMode; }, [straightenMode]);
  useEffect(() => { isEraserRef.current = isEraser; }, [isEraser]);
  useEffect(() => { colorRef.current = color; }, [color]);
  useEffect(() => { thicknessRef.current = thickness; }, [thickness]);
  useEffect(() => { pixelsPerFootRef.current = pixelsPerFoot; }, [pixelsPerFoot]);

  // ── Grid ──────────────────────────────────────────────────────────────────
  const drawGrid = (ctx, canvas) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.5;
    const spacing = 40;
    for (let x = 0; x <= canvas.width; x += spacing) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += spacing) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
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

  // ── Coordinate helper ─────────────────────────────────────────────────────
  const getPos = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
  };

  // ── Snap helpers ──────────────────────────────────────────────────────────
  const getNearestEndpoint = (pt, threshold = SNAP_THRESHOLD) => {
    let nearest = null;
    let bestDist = Infinity;
    for (const seg of snappedSegments.current) {
      for (const ep of [seg.start, seg.end]) {
        const d = Math.hypot(pt.x - ep.x, pt.y - ep.y);
        if (d < threshold && d < bestDist) { bestDist = d; nearest = ep; }
      }
    }
    return nearest; // null if nothing nearby
  };

  // ── Overlay: snap indicator ───────────────────────────────────────────────
  const clearOverlay = () => {
    const ov = overlayRef.current;
    if (!ov) return;
    ov.getContext('2d').clearRect(0, 0, ov.width, ov.height);
  };

  const drawSnapIndicator = (pt) => {
    const ov = overlayRef.current;
    if (!ov) return;
    const ctx = ov.getContext('2d');
    ctx.clearRect(0, 0, ov.width, ov.height);
    // Green glowing ring
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#22c55e';
    ctx.fill();
  };

  // ── Mouse/touch handlers ──────────────────────────────────────────────────
  const handleMouseMove = useCallback((e) => {
    const canvas = canvasRef.current;
    const pos = getPos(e, canvas);

    // Show snap indicator when in straighten mode and near an endpoint
    if (straightenModeRef.current && !isEraserRef.current) {
      const snap = getNearestEndpoint(pos);
      if (snap) {
        drawSnapIndicator(snap);
      } else {
        clearOverlay();
      }
    } else {
      clearOverlay();
    }

    // Normal drawing
    if (!isDrawing) return;
    e.preventDefault();
    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = isEraserRef.current ? '#f8fafc' : colorRef.current;
    ctx.lineWidth = isEraserRef.current ? thicknessRef.current * 3 : thicknessRef.current;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastPos.current = pos;
    strokePoints.current.push(pos);
  }, [isDrawing]);

  const startDraw = useCallback((e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    let pos = getPos(e, canvas);

    // Snap start point to nearest endpoint if in straighten mode
    if (straightenModeRef.current && !isEraserRef.current) {
      const snap = getNearestEndpoint(pos);
      if (snap) pos = snap;
    }

    setIsDrawing(true);
    lastPos.current = pos;
    strokePoints.current = [pos];

    if (straightenModeRef.current && !isEraserRef.current) {
      const ctx = canvas.getContext('2d');
      snapshotBeforeStroke.current = ctx.getImageData(0, 0, canvas.width, canvas.height);
    } else {
      snapshotBeforeStroke.current = null;
    }
  }, []);

  const stopDraw = useCallback(() => {
    if (!isDrawing) return;
    setIsDrawing(false);
    clearOverlay();

    if (!straightenModeRef.current || isEraserRef.current) {
      strokePoints.current = [];
      return;
    }

    const points = strokePoints.current;
    strokePoints.current = [];
    if (points.length < 2) return;

    const rawStart = points[0];
    const rawEnd = points[points.length - 1];
    const dx = rawEnd.x - rawStart.x;
    const dy = rawEnd.y - rawStart.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 10) return;

    // Perpendicular deviation check
    const maxDeviation = points.reduce((max, p) => {
      const t = ((p.x - rawStart.x) * dx + (p.y - rawStart.y) * dy) / (len * len);
      const projX = rawStart.x + t * dx;
      const projY = rawStart.y + t * dy;
      return Math.max(max, Math.hypot(p.x - projX, p.y - projY));
    }, 0);

    if (maxDeviation / len < 0.25) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');

      // Snap both endpoints (start was already snapped on mousedown, snap end here too)
      const snappedStart = getNearestEndpoint(rawStart) || rawStart;
      const snappedEnd = getNearestEndpoint(rawEnd) || rawEnd;

      if (snapshotBeforeStroke.current) {
        ctx.putImageData(snapshotBeforeStroke.current, 0, 0);
      }

      // Draw clean line
      ctx.beginPath();
      ctx.moveTo(snappedStart.x, snappedStart.y);
      ctx.lineTo(snappedEnd.x, snappedEnd.y);
      ctx.strokeStyle = colorRef.current;
      ctx.lineWidth = thicknessRef.current;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Measurement label
      const snappedLen = Math.hypot(snappedEnd.x - snappedStart.x, snappedEnd.y - snappedStart.y);
      const pixPerFt = pixelsPerFootRef.current;
      const totalInches = Math.round((snappedLen / pixPerFt) * 12);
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

      // Register segment & check for closed polygon
      const newSegments = [...snappedSegments.current, { start: snappedStart, end: snappedEnd }];
      snappedSegments.current = newSegments;

      // Always update running perimeter
      const totalPerimPx = newSegments.reduce((sum, seg) =>
        sum + Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y), 0);
      setPerimeterFt(totalPerimPx / pixPerFt);

      const polygon = findClosedPolygon(newSegments);
      if (polygon) {
        drawAreaLabel(ctx, polygon, pixPerFt);
        const areaSqFt = polygonArea(polygon) / (pixPerFt * pixPerFt);
        setDetectedAreaSqFt(areaSqFt);
      }
    }
    snapshotBeforeStroke.current = null;
  }, [isDrawing]);

  // ── Polygon helpers ───────────────────────────────────────────────────────
  const findClosedPolygon = (segments) => {
    if (segments.length < 3) return null;
    const SNAP = SNAP_THRESHOLD;
    const keyOf = (p) => `${Math.round(p.x / SNAP) * SNAP},${Math.round(p.y / SNAP) * SNAP}`;

    const adj = {};
    for (const seg of segments) {
      const a = keyOf(seg.start), b = keyOf(seg.end);
      if (!adj[a]) adj[a] = [];
      if (!adj[b]) adj[b] = [];
      adj[a].push(b);
      adj[b].push(a);
    }

    const nodes = Object.keys(adj);
    for (const startKey of nodes) {
      const visited = new Set();
      const path = [];
      const dfs = (key, prevKey) => {
        if (visited.has(key)) {
          if (key === startKey && path.length >= 3) return [...path];
          return null;
        }
        visited.add(key);
        path.push(key);
        for (const neighbor of (adj[key] || [])) {
          if (neighbor === prevKey) continue;
          const result = dfs(neighbor, key);
          if (result) return result;
        }
        path.pop();
        visited.delete(key);
        return null;
      };
      const cycle = dfs(startKey, null);
      if (cycle) {
        return cycle.map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; });
      }
    }
    return null;
  };

  const polygonArea = (pts) => {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
    }
    return Math.abs(area) / 2;
  };

  const polygonCentroid = (pts) => {
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p.x; cy += p.y; }
    return { x: cx / pts.length, y: cy / pts.length };
  };

  const drawAreaLabel = (ctx, pts, pixPerFt) => {
    const areaSqFt = polygonArea(pts) / (pixPerFt * pixPerFt);
    const label = areaSqFt < 1
      ? `${Math.round(areaSqFt * 144)} sq in`
      : `${areaSqFt.toFixed(1)} sq ft`;
    const c = polygonCentroid(pts);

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

    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(59,130,246,0.92)';
    ctx.beginPath();
    ctx.roundRect(c.x - tw / 2 - 8, c.y - 11, tw + 16, 22, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, c.x, c.y);
  };

  // ── Apply Template ────────────────────────────────────────────────────────
  const applyTemplate = (template) => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pixPerFt = pixelsPerFootRef.current;

    // Build segments using canvas dimensions
    const segs = template.segments(canvas.width, canvas.height);

    // Draw all segments and labels
    segs.forEach(seg => {
      ctx.beginPath();
      ctx.moveTo(seg.start.x, seg.start.y);
      ctx.lineTo(seg.end.x, seg.end.y);
      ctx.strokeStyle = colorRef.current;
      ctx.lineWidth = thicknessRef.current;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Measurement label per segment
      const segLen = Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y);
      const totalInches = Math.round((segLen / pixPerFt) * 12);
      const feet = Math.floor(totalInches / 12);
      const inches = totalInches % 12;
      const label = feet > 0 ? (inches > 0 ? `${feet}' ${inches}"` : `${feet}'`) : `${inches}"`;
      const midX = (seg.start.x + seg.end.x) / 2;
      const midY = (seg.start.y + seg.end.y) / 2;
      const angle = Math.atan2(seg.end.y - seg.start.y, seg.end.x - seg.start.x);
      const perpX = -Math.sin(angle) * 14;
      const perpY = Math.cos(angle) * 14;

      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.roundRect(midX + perpX - tw / 2 - 4, midY + perpY - 9, tw + 8, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.fillText(label, midX + perpX, midY + perpY);
    });

    // Register segments
    snappedSegments.current = [...snappedSegments.current, ...segs];

    // Update perimeter
    const totalPerimPx = snappedSegments.current.reduce((sum, seg) =>
      sum + Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y), 0);
    setPerimeterFt(totalPerimPx / pixPerFt);

    // Check for closed polygon and show area
    const polygon = findClosedPolygon(snappedSegments.current);
    if (polygon) {
      drawAreaLabel(ctx, polygon, pixPerFt);
      setDetectedAreaSqFt(polygonArea(polygon) / (pixPerFt * pixPerFt));
    }

    // Auto-enable straighten mode for clean editing
    setStraightenMode(true);
  };

  // ── Clear ─────────────────────────────────────────────────────────────────
  const clearCanvas = () => {
    const canvas = canvasRef.current;
    drawGrid(canvas.getContext('2d'), canvas);
    snappedSegments.current = [];
    setDetectedAreaSqFt(null);
    setPerimeterFt(null);
    clearOverlay();
  };

  // ── Save ──────────────────────────────────────────────────────────────────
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

          <button
            onClick={() => setIsEraser(e => !e)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
              isEraser ? 'bg-secondary text-secondary-foreground border-secondary' : 'border-border text-muted-foreground hover:border-foreground'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" /> Eraser
          </button>

          <button
            onClick={() => setStraightenMode(s => !s)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
              straightenMode ? 'bg-blue-50 text-blue-700 border-blue-300' : 'border-border text-muted-foreground hover:border-foreground'
            }`}
            title="Auto-straighten lines + endpoint snapping"
          >
            <Ruler className="w-3.5 h-3.5" /> Auto-Straighten
          </button>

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

          <div className="w-px h-6 bg-border" />

          <RoomTemplates onApply={(t) => { clearCanvas(); applyTemplate(t); }} />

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

        {/* Material suggestion panel — appears when a shape is closed */}
        <MaterialSuggestionPanel areaSqFt={detectedAreaSqFt} perimeterFt={perimeterFt} />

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

        {/* Canvas stack */}
        <div className="p-4 bg-slate-100">
          <div className="relative w-full">
            <canvas
              ref={canvasRef}
              width={800}
              height={480}
              className="w-full rounded-lg shadow-inner border border-slate-200 touch-none block"
              style={{ background: '#f8fafc' }}
            />
            {/* Overlay for snap indicators — pointer-events passthrough */}
            <canvas
              ref={overlayRef}
              width={800}
              height={480}
              className="absolute inset-0 w-full h-full rounded-lg touch-none"
              style={{ cursor: isEraser ? 'cell' : 'crosshair', pointerEvents: 'auto' }}
              onMouseDown={startDraw}
              onMouseMove={handleMouseMove}
              onMouseUp={stopDraw}
              onMouseLeave={stopDraw}
              onTouchStart={startDraw}
              onTouchMove={handleMouseMove}
              onTouchEnd={stopDraw}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}