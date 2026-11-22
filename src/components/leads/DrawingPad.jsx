import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Eraser, Trash2, Save, Loader2, Pen, Ruler, Send, ImageIcon, Search, User, Undo2, Upload, Sparkles, ScanLine, Spline, Circle } from 'lucide-react';
import RoomScanner from './RoomScanner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';
import MaterialSuggestionPanel from './MaterialSuggestionPanel';
import RoomTemplates from './RoomTemplates';

const COLORS = ['#1e293b', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899', '#ffffff'];
const THICKNESSES = [2, 4, 8, 14];
const TOOLS = [
  { key: 'line', label: 'Line', icon: Ruler },
  { key: 'free', label: 'Free Draw', icon: Spline },
  { key: 'circle', label: 'Circle', icon: Circle },
];
const SCALE_OPTIONS = [
  { label: '1ft = 20px', value: 20 },
  { label: '1ft = 40px', value: 40 },
  { label: '1ft = 80px', value: 80 },
];
const SNAP_THRESHOLD = 24;
const ROOM_COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#f97316', '#8b5cf6', '#ec4899', '#14b8a6', '#f59e0b'];

let nextSegId = 1;

// Parse measurement strings like "12'6"", "12.5", "12 6", "150" (inches if no ft marker)
function parseMeasurementToFt(str) {
  const s = str.trim();
  // Feet and inches: 12'6" or 12' 6" or 12'6 or 12 6
  const ftIn = s.match(/^(\d+(?:\.\d+)?)['\s]+(\d+(?:\.\d+)?)[""]?$/);
  if (ftIn) return parseFloat(ftIn[1]) + parseFloat(ftIn[2]) / 12;
  // Feet only: 12' or 12ft
  const ftOnly = s.match(/^(\d+(?:\.\d+)?)['ft]/);
  if (ftOnly) return parseFloat(ftOnly[1]);
  // Inches only: 6" or 6in
  const inOnly = s.match(/^(\d+(?:\.\d+)?)["in]/);
  if (inOnly) return parseFloat(inOnly[1]) / 12;
  // Plain number => feet
  const plain = s.match(/^(\d+(?:\.\d+)?)$/);
  if (plain) return parseFloat(plain[1]);
  return null;
}

function formatFt(totalFt) {
  const totalInches = Math.round(totalFt * 12);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  if (feet > 0 && inches > 0) return `${feet}' ${inches}"`;
  if (feet > 0) return `${feet}'`;
  return `${inches}"`;
}

export default function DrawingPad({ open, onClose, onSave, initialSketchUrl = null, customerEmail = '', customerName = '' }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canvasRef = useRef(null);
  const overlayRef = useRef(null);

  // ── Tool state ─────────────────────────────────────────────────────────────
  const [tool, setTool] = useState('line');
  const [color, setColor] = useState('#1e293b');
  const [thickness, setThickness] = useState(4);
  const [isEraser, setIsEraser] = useState(false);
  const [straightenMode, setStraightenMode] = useState(true);
  const [pixelsPerFoot, setPixelsPerFoot] = useState(40);
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState('');

  // ── Vector segment state ───────────────────────────────────────────────────
  // Each segment: { id, roomId, start:{x,y}, end:{x,y}, color, thickness }
  const [segments, setSegments] = useState([]);
  const segmentsRef = useRef([]);
  useEffect(() => { segmentsRef.current = segments; }, [segments]);

  // Freehand strokes: { id, points:[{x,y}...], color, thickness }
  const [strokes, setStrokes] = useState([]);
  const strokesRef = useRef([]);
  useEffect(() => { strokesRef.current = strokes; }, [strokes]);

  // Circles / ellipses: { id, cx, cy, rx, ry, color, thickness }
  const [shapes, setShapes] = useState([]);
  const shapesRef = useRef([]);
  useEffect(() => { shapesRef.current = shapes; }, [shapes]);

  // ── Drawing in progress ────────────────────────────────────────────────────
  const isDrawing = useRef(false);
  const drawStart = useRef(null);
  const strokePoints = useRef([]);
  const [isDrawingState, setIsDrawingState] = useState(false); // for cursor

  // ── Measurement label editing ──────────────────────────────────────────────
  const [editingSegId, setEditingSegId] = useState(null);
  const [editValue, setEditValue] = useState('');
  // Position of the floating input in canvas CSS space
  const [editPos, setEditPos] = useState({ x: 0, y: 0 });
  const editInputRef = useRef(null);

  // ── Rooms ──────────────────────────────────────────────────────────────────
  const [rooms, setRooms] = useState([{ id: 1, name: 'Room 1', color: ROOM_COLORS[0] }]);
  const [activeRoomId, setActiveRoomId] = useState(1);
  const nextRoomId = useRef(2);
  const [renamingRoomId, setRenamingRoomId] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  // ── Undo stack (array of segment arrays) ──────────────────────────────────
  const undoStack = useRef([]);

  // ── Refs for callbacks ─────────────────────────────────────────────────────
  const colorRef = useRef(color);
  const thicknessRef = useRef(thickness);
  const isEraserRef = useRef(isEraser);
  const straightenModeRef = useRef(straightenMode);
  const pixelsPerFootRef = useRef(pixelsPerFoot);
  const activeRoomIdRef = useRef(activeRoomId);
  const activeRoomColorRef = useRef(ROOM_COLORS[0]);
  const toolRef = useRef('line');

  useEffect(() => { colorRef.current = color; }, [color]);
  useEffect(() => { thicknessRef.current = thickness; }, [thickness]);
  useEffect(() => { isEraserRef.current = isEraser; }, [isEraser]);
  useEffect(() => { straightenModeRef.current = straightenMode; }, [straightenMode]);
  useEffect(() => { pixelsPerFootRef.current = pixelsPerFoot; }, [pixelsPerFoot]);
  useEffect(() => { activeRoomIdRef.current = activeRoomId; }, [activeRoomId]);
  useEffect(() => { toolRef.current = tool; }, [tool]);
  useEffect(() => {
    const room = rooms.find(r => r.id === activeRoomId);
    if (room) activeRoomColorRef.current = room.color;
  }, [activeRoomId, rooms]);

  // ── Room Scanner state ─────────────────────────────────────────────────────
  const [scannerOpen, setScannerOpen] = useState(false);

  // ── AI Trace state ─────────────────────────────────────────────────────────
  const [tracing, setTracing] = useState(false);
  const uploadInputRef = useRef(null);
  // IDs of segments that came from the last AI trace (for highlight + review panel)
  const [tracedSegIds, setTracedSegIds] = useState(new Set());
  const [showTraceReview, setShowTraceReview] = useState(false);

  const handleTraceUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setTracing(true);
    toast('Uploading and tracing drawing…', { icon: '🤖' });
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    const canvas = canvasRef.current;
    const response = await base44.functions.invoke('traceDrawing', {
      image_url: file_url,
      canvas_width: canvas.width,
      canvas_height: canvas.height,
    });
    const tracedSegs = response.data?.segments || [];
    if (tracedSegs.length === 0) {
      toast.error('No wall segments detected. Try a clearer image.');
      setTracing(false);
      return;
    }

    const ROOM_COLORS_LOCAL = ['#3b82f6', '#ef4444', '#22c55e', '#f97316', '#8b5cf6', '#ec4899', '#14b8a6', '#f59e0b'];
    const roomIndexes = [...new Set(tracedSegs.map(s => s.roomIndex))].sort((a, b) => a - b);
    const newRooms = [];
    const roomIdMap = {};
    roomIndexes.forEach((ri, i) => {
      const id = nextRoomId.current++;
      roomIdMap[ri] = id;
      newRooms.push({ id, name: `Room ${id}`, color: ROOM_COLORS_LOCAL[i % ROOM_COLORS_LOCAL.length] });
    });

    const newSegs = tracedSegs.map(s => ({
      id: nextSegId++,
      roomId: roomIdMap[s.roomIndex],
      start: s.start,
      end: s.end,
      color: newRooms.find(r => r.id === roomIdMap[s.roomIndex])?.color || '#1e293b',
      thickness: 4,
    }));

    undoStack.current.push({ segments: [...segmentsRef.current], strokes: [...strokesRef.current], shapes: [...shapesRef.current] });
    setRooms(prev => [...prev, ...newRooms]);
    setSegments(prev => [...prev, ...newSegs]);
    if (newRooms.length > 0) setActiveRoomId(newRooms[0].id);
    setTracedSegIds(new Set(newSegs.map(s => s.id)));
    setShowTraceReview(true);
    setTracing(false);
    toast.success(`Traced ${newSegs.length} wall segments across ${newRooms.length} room(s)! Review below.`);
  };

  // ── Send dialog state ──────────────────────────────────────────────────────
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [sendEmail, setSendEmail] = useState('');
  const [sendMessage, setSendMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);

  // ── Grid ──────────────────────────────────────────────────────────────────
  const drawGrid = useCallback((ctx, canvas) => {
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
  }, []);

  // ── Derived room metrics ───────────────────────────────────────────────────
  const getRoomMetrics = useCallback((roomId, segs) => {
    const roomSegs = segs.filter(s => s.roomId === roomId);
    if (roomSegs.length === 0) return { areaSqFt: null, perimeterFt: null };
    const pixPerFt = pixelsPerFootRef.current;
    const totalPerimPx = roomSegs.reduce((sum, seg) =>
      sum + Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y), 0);
    const perimeterFt = totalPerimPx / pixPerFt;

    const polygon = findClosedPolygon(roomSegs);
    const areaSqFt = polygon ? polygonArea(polygon) / (pixPerFt * pixPerFt) : null;
    return { areaSqFt, perimeterFt };
  }, []);

  // ── Full canvas redraw from vector data ────────────────────────────────────
  const redrawCanvas = useCallback((segs, currentRooms) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    drawGrid(ctx, canvas);

    const pixPerFt = pixelsPerFootRef.current;

    // Draw freehand strokes (rendered under wall segments)
    strokesRef.current.forEach(st => {
      if (!st.points || st.points.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(st.points[0].x, st.points[0].y);
      for (let i = 1; i < st.points.length; i++) ctx.lineTo(st.points[i].x, st.points[i].y);
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.thickness;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    });

    // Draw circles / ellipses (rendered under wall segments)
    shapesRef.current.forEach(sh => {
      const rx = Math.max(0.5, sh.rx);
      const ry = Math.max(0.5, sh.ry);
      ctx.beginPath();
      ctx.ellipse(sh.cx, sh.cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.strokeStyle = sh.color;
      ctx.lineWidth = sh.thickness;
      ctx.stroke();
    });

    // Draw segments grouped by room
    const roomMap = {};
    (currentRooms || rooms).forEach(r => { roomMap[r.id] = r; });

    segs.forEach(seg => {
      const isTraced = tracedSegIds.has(seg.id);
      const isEditing = editingSegId === seg.id;

      // Glow / highlight for AI-traced segments
      if (isTraced) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(seg.start.x, seg.start.y);
        ctx.lineTo(seg.end.x, seg.end.y);
        ctx.strokeStyle = 'rgba(139,92,246,0.35)';
        ctx.lineWidth = seg.thickness + 8;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }

      ctx.beginPath();
      ctx.moveTo(seg.start.x, seg.start.y);
      ctx.lineTo(seg.end.x, seg.end.y);
      ctx.strokeStyle = isTraced ? '#7c3aed' : seg.color;
      ctx.lineWidth = seg.thickness;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Draw endpoint dots for traced segments
      if (isTraced) {
        [seg.start, seg.end].forEach(pt => {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#7c3aed';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        });
      }

      // Measurement label
      const len = Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y);
      const totalFt = len / pixPerFt;
      const label = formatFt(totalFt);
      const midX = (seg.start.x + seg.end.x) / 2;
      const midY = (seg.start.y + seg.end.y) / 2;
      const angle = Math.atan2(seg.end.y - seg.start.y, seg.end.x - seg.start.x);
      const perpX = -Math.sin(angle) * 14;
      const perpY = Math.cos(angle) * 14;

      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = isEditing ? 'rgba(59,130,246,0.15)' : isTraced ? 'rgba(237,233,254,0.95)' : 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.roundRect(midX + perpX - tw / 2 - 4, midY + perpY - 9, tw + 8, 18, 4);
      ctx.fill();
      ctx.strokeStyle = isEditing ? '#3b82f6' : isTraced ? '#7c3aed' : 'rgba(0,0,0,0.08)';
      ctx.lineWidth = isTraced ? 1.5 : 1;
      ctx.stroke();
      ctx.fillStyle = isEditing ? '#1d4ed8' : isTraced ? '#5b21b6' : '#1e293b';
      ctx.fillText(label, midX + perpX, midY + perpY);
    });

    // Draw area fill + label for closed polygons per room
    const roomGroups = {};
    segs.forEach(s => { if (!roomGroups[s.roomId]) roomGroups[s.roomId] = []; roomGroups[s.roomId].push(s); });
    Object.entries(roomGroups).forEach(([rid, rSegs]) => {
      const polygon = findClosedPolygon(rSegs);
      if (polygon) drawAreaLabel(ctx, polygon, pixPerFt, roomMap[rid]?.color);
    });
  }, [rooms, editingSegId, tracedSegIds, drawGrid]);

  // Redraw whenever segments or rooms change
  useEffect(() => {
    redrawCanvas(segments, rooms);
  }, [segments, rooms, editingSegId, strokes, shapes]);

  // ── Init on open ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    setStraightenMode(true);
    straightenModeRef.current = true;
    setTool('line');
    toolRef.current = 'line';
    setSegments([]);
    setStrokes([]);
    setShapes([]);
    setRooms([{ id: 1, name: 'Room 1', color: ROOM_COLORS[0] }]);
    setActiveRoomId(1);
    undoStack.current = [];
    setEditingSegId(null);
    setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      drawGrid(ctx, canvas);
      if (initialSketchUrl) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        img.src = initialSketchUrl;
      }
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

  // Convert canvas pixel coords to CSS pixel coords (for floating input)
  const canvasToCss = (canvasPt) => {
    const canvas = canvasRef.current;
    if (!canvas) return canvasPt;
    const rect = canvas.getBoundingClientRect();
    return {
      x: canvasPt.x * (rect.width / canvas.width) + rect.left,
      y: canvasPt.y * (rect.height / canvas.height) + rect.top,
    };
  };

  // ── Snap helpers ───────────────────────────────────────────────────────────
  const getNearestEndpoint = (pt, threshold = SNAP_THRESHOLD) => {
    let nearest = null, bestDist = Infinity;
    for (const seg of segmentsRef.current) {
      for (const ep of [seg.start, seg.end]) {
        const d = Math.hypot(pt.x - ep.x, pt.y - ep.y);
        if (d < threshold && d < bestDist) { bestDist = d; nearest = ep; }
      }
    }
    return nearest;
  };

  // ── Snap indicator overlay ─────────────────────────────────────────────────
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

  // Draw a live preview line on overlay
  const drawPreviewLine = (start, end) => {
    const ov = overlayRef.current;
    if (!ov) return;
    const ctx = ov.getContext('2d');
    ctx.clearRect(0, 0, ov.width, ov.height);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = activeRoomColorRef.current;
    ctx.lineWidth = thicknessRef.current;
    ctx.lineCap = 'round';
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  // ── Hit-test: is a point near a segment's midpoint label? ─────────────────
  const hitTestLabel = (pt, canvas) => {
    const pixPerFt = pixelsPerFootRef.current;
    const ctx = canvas.getContext('2d');
    ctx.font = 'bold 13px sans-serif';
    for (const seg of segmentsRef.current) {
      const midX = (seg.start.x + seg.end.x) / 2;
      const midY = (seg.start.y + seg.end.y) / 2;
      const angle = Math.atan2(seg.end.y - seg.start.y, seg.end.x - seg.start.x);
      const perpX = -Math.sin(angle) * 14;
      const perpY = Math.cos(angle) * 14;
      const len = Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y);
      const label = formatFt(len / pixPerFt);
      const tw = ctx.measureText(label).width;
      const lx = midX + perpX;
      const ly = midY + perpY;
      if (pt.x >= lx - tw / 2 - 6 && pt.x <= lx + tw / 2 + 6 &&
          pt.y >= ly - 10 && pt.y <= ly + 10) {
        return seg;
      }
    }
    return null;
  };

  // ── Mouse handlers ─────────────────────────────────────────────────────────
  const handleMouseDown = useCallback((e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const pos = getPos(e, canvas);

    // Check if clicking a label to edit (line tool only)
    if (toolRef.current === 'line' && straightenModeRef.current && !isEraserRef.current) {
      const hitSeg = hitTestLabel(pos, canvas);
      if (hitSeg) {
        const pixPerFt = pixelsPerFootRef.current;
        const len = Math.hypot(hitSeg.end.x - hitSeg.start.x, hitSeg.end.y - hitSeg.start.y);
        setEditValue(formatFt(len / pixPerFt));
        setEditingSegId(hitSeg.id);

        const midX = (hitSeg.start.x + hitSeg.end.x) / 2;
        const midY = (hitSeg.start.y + hitSeg.end.y) / 2;
        const angle = Math.atan2(hitSeg.end.y - hitSeg.start.y, hitSeg.end.x - hitSeg.start.x);
        const perpX = -Math.sin(angle) * 14;
        const perpY = Math.cos(angle) * 14;
        const cssPos = canvasToCss({ x: midX + perpX, y: midY + perpY });
        setEditPos(cssPos);
        setTimeout(() => editInputRef.current?.focus(), 50);
        return;
      }
    }

    // Close any open editor
    setEditingSegId(null);

    if (isEraserRef.current) {
      // Erase nearest segment, freehand stroke, or circle/ellipse
      const ERASE_RADIUS = 16;
      const remaining = segmentsRef.current.filter(seg => {
        const dx = seg.end.x - seg.start.x;
        const dy = seg.end.y - seg.start.y;
        const len2 = dx * dx + dy * dy;
        let t = len2 > 0 ? ((pos.x - seg.start.x) * dx + (pos.y - seg.start.y) * dy) / len2 : 0;
        t = Math.max(0, Math.min(1, t));
        const nearX = seg.start.x + t * dx;
        const nearY = seg.start.y + t * dy;
        return Math.hypot(pos.x - nearX, pos.y - nearY) > ERASE_RADIUS;
      });
      const remainingStrokes = strokesRef.current.filter(st =>
        !st.points.some(p => Math.hypot(p.x - pos.x, p.y - pos.y) <= ERASE_RADIUS));
      const remainingShapes = shapesRef.current.filter(sh => {
        const ddx = pos.x - sh.cx, ddy = pos.y - sh.cy;
        const inside = (ddx * ddx) / (sh.rx * sh.rx) + (ddy * ddy) / (sh.ry * sh.ry) <= 1;
        return !inside;
      });
      if (remaining.length !== segmentsRef.current.length ||
          remainingStrokes.length !== strokesRef.current.length ||
          remainingShapes.length !== shapesRef.current.length) {
        undoStack.current.push({ segments: [...segmentsRef.current], strokes: [...strokesRef.current], shapes: [...shapesRef.current] });
        setSegments(remaining);
        setStrokes(remainingStrokes);
        setShapes(remainingShapes);
      }
      return;
    }

    // Start drawing
    let start = pos;
    if (toolRef.current === 'line' && straightenModeRef.current) {
      const snap = getNearestEndpoint(pos);
      if (snap) start = snap;
    }
    isDrawing.current = true;
    drawStart.current = start;
    strokePoints.current = [start];
    setIsDrawingState(true);
  }, []);

  const handleMouseMove = useCallback((e) => {
    const canvas = canvasRef.current;
    const pos = getPos(e, canvas);

    if (toolRef.current === 'line' && straightenModeRef.current && !isEraserRef.current) {
      const snap = getNearestEndpoint(pos);
      if (snap && !isDrawing.current) {
        drawSnapIndicator(snap);
      } else if (!isDrawing.current) {
        clearOverlay();
      }
    } else {
      clearOverlay();
    }

    if (!isDrawing.current) return;
    e.preventDefault();

    if (toolRef.current === 'free') {
      strokePoints.current.push(pos);
      const ov = overlayRef.current;
      const ctx = ov.getContext('2d');
      ctx.clearRect(0, 0, ov.width, ov.height);
      const pts = strokePoints.current;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = colorRef.current;
      ctx.lineWidth = thicknessRef.current;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      return;
    }

    if (toolRef.current === 'circle') {
      strokePoints.current = [pos];
      const ov = overlayRef.current;
      const ctx = ov.getContext('2d');
      ctx.clearRect(0, 0, ov.width, ov.height);
      const start = drawStart.current;
      const cx = (start.x + pos.x) / 2;
      const cy = (start.y + pos.y) / 2;
      const rx = Math.abs(pos.x - start.x) / 2;
      const ry = Math.abs(pos.y - start.y) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
      ctx.strokeStyle = colorRef.current;
      ctx.lineWidth = thicknessRef.current;
      ctx.stroke();
      return;
    }

    // Line tool
    strokePoints.current.push(pos);
    if (straightenModeRef.current) {
      let end = pos;
      const snap = getNearestEndpoint(pos);
      if (snap && Math.hypot(snap.x - drawStart.current.x, snap.y - drawStart.current.y) > 5) end = snap;
      drawPreviewLine(drawStart.current, end);
    }
  }, []);

  const handleMouseUp = useCallback((e) => {
    if (!isDrawing.current) return;
    isDrawing.current = false;
    setIsDrawingState(false);
    clearOverlay();

    if (toolRef.current === 'free') {
      const pts = strokePoints.current;
      strokePoints.current = [];
      if (pts.length < 2) return;
      undoStack.current.push({ segments: [...segmentsRef.current], strokes: [...strokesRef.current], shapes: [...shapesRef.current] });
      setStrokes(prev => [...prev, { id: nextSegId++, points: pts, color: colorRef.current, thickness: thicknessRef.current }]);
      return;
    }

    if (toolRef.current === 'circle') {
      const start = drawStart.current;
      const end = strokePoints.current[strokePoints.current.length - 1] || start;
      strokePoints.current = [];
      const rx = Math.abs(end.x - start.x) / 2;
      const ry = Math.abs(end.y - start.y) / 2;
      if (rx < 4 && ry < 4) return;
      undoStack.current.push({ segments: [...segmentsRef.current], strokes: [...strokesRef.current], shapes: [...shapesRef.current] });
      setShapes(prev => [...prev, {
        id: nextSegId++,
        cx: (start.x + end.x) / 2,
        cy: (start.y + end.y) / 2,
        rx, ry,
        color: colorRef.current,
        thickness: thicknessRef.current,
      }]);
      return;
    }

    // Line tool
    const points = strokePoints.current;
    strokePoints.current = [];
    if (points.length < 2) return;

    const rawStart = drawStart.current;
    const rawEnd = points[points.length - 1];

    if (!straightenModeRef.current) {
      return;
    }

    const dx = rawEnd.x - rawStart.x;
    const dy = rawEnd.y - rawStart.y;
    const len = Math.hypot(dx, dy);
    if (len < 10) return;

    // Check if mostly straight
    const maxDeviation = points.reduce((max, p) => {
      const t = ((p.x - rawStart.x) * dx + (p.y - rawStart.y) * dy) / (len * len);
      const projX = rawStart.x + t * dx;
      const projY = rawStart.y + t * dy;
      return Math.max(max, Math.hypot(p.x - projX, p.y - projY));
    }, 0);
    if (maxDeviation / len >= 0.25) return;

    const snappedStart = getNearestEndpoint(rawStart) || rawStart;
    const snappedEnd = getNearestEndpoint(rawEnd) || rawEnd;

    const newSeg = {
      id: nextSegId++,
      roomId: activeRoomIdRef.current,
      start: snappedStart,
      end: snappedEnd,
      color: activeRoomColorRef.current,
      thickness: thicknessRef.current,
    };

    undoStack.current.push({ segments: [...segmentsRef.current], strokes: [...strokesRef.current], shapes: [...shapesRef.current] });
    setSegments(prev => [...prev, newSeg]);
  }, []);

  // ── Commit measurement edit ────────────────────────────────────────────────
  const commitEdit = useCallback(() => {
    if (!editingSegId) return;
    const newFt = parseMeasurementToFt(editValue);
    if (newFt !== null && newFt > 0) {
      setSegments(prev => prev.map(seg => {
        if (seg.id !== editingSegId) return seg;
        const dx = seg.end.x - seg.start.x;
        const dy = seg.end.y - seg.start.y;
        const currentLen = Math.hypot(dx, dy);
        if (currentLen === 0) return seg;
        const newLen = newFt * pixelsPerFootRef.current;
        const scale = newLen / currentLen;
        return {
          ...seg,
          end: {
            x: seg.start.x + dx * scale,
            y: seg.start.y + dy * scale,
          }
        };
      }));
    }
    setEditingSegId(null);
    setEditValue('');
  }, [editingSegId, editValue]);

  const cancelEdit = useCallback(() => {
    setEditingSegId(null);
    setEditValue('');
  }, []);

  // ── Undo ──────────────────────────────────────────────────────────────────
  const handleUndo = useCallback(() => {
    if (undoStack.current.length === 0) return;
    const snap = undoStack.current.pop();
    setSegments(snap.segments || []);
    setStrokes(snap.strokes || []);
    setShapes(snap.shapes || []);
    setTracedSegIds(new Set());
    setShowTraceReview(false);
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); handleUndo(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleUndo]);

  // ── Polygon helpers ───────────────────────────────────────────────────────
  const findClosedPolygon = (segs) => {
    if (segs.length < 3) return null;
    const SNAP = SNAP_THRESHOLD;
    const keyOf = (p) => `${Math.round(p.x / SNAP) * SNAP},${Math.round(p.y / SNAP) * SNAP}`;
    const adj = {};
    for (const seg of segs) {
      const a = keyOf(seg.start), b = keyOf(seg.end);
      if (!adj[a]) adj[a] = [];
      if (!adj[b]) adj[b] = [];
      adj[a].push(b);
      adj[b].push(a);
    }
    for (const startKey of Object.keys(adj)) {
      const visited = new Set();
      const path = [];
      const dfs = (key, prevKey) => {
        if (visited.has(key)) {
          if (key === startKey && path.length >= 3) return [...path];
          return null;
        }
        visited.add(key); path.push(key);
        for (const n of (adj[key] || [])) {
          if (n === prevKey) continue;
          const res = dfs(n, key);
          if (res) return res;
        }
        path.pop(); visited.delete(key);
        return null;
      };
      const cycle = dfs(startKey, null);
      if (cycle) return cycle.map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; });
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

  const drawAreaLabel = (ctx, pts, pixPerFt, roomColor = '#3b82f6') => {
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
    ctx.fillStyle = roomColor + '18';
    ctx.fill();
    ctx.strokeStyle = roomColor + '60';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();

    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = roomColor + 'ee';
    ctx.beginPath();
    ctx.roundRect(c.x - tw / 2 - 8, c.y - 11, tw + 16, 22, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, c.x, c.y);
  };

  // ── Room metrics for MaterialSuggestionPanel ───────────────────────────────
  const roomsWithMetrics = rooms.map(r => {
    const m = getRoomMetrics(r.id, segments);
    return { ...r, areaSqFt: m.areaSqFt, perimeterFt: m.perimeterFt };
  });

  // ── Apply Scanned Room ────────────────────────────────────────────────────
  const applyScannedRoom = ({ segments: segs, sqFt, roomName }) => {
    // Create a new room for the scanned result
    const id = nextRoomId.current++;
    const col = ROOM_COLORS[(id - 1) % ROOM_COLORS.length];
    const newRoom = { id, name: roomName || `Scanned Room`, color: col };
    const newSegs = segs.map(seg => ({
      id: nextSegId++,
      roomId: id,
      start: seg.start,
      end: seg.end,
      color: col,
      thickness: 4,
    }));
    undoStack.current.push({ segments: [...segmentsRef.current], strokes: [...strokesRef.current], shapes: [...shapesRef.current] });
    setRooms(prev => [...prev, newRoom]);
    setSegments(prev => [...prev, ...newSegs]);
    setActiveRoomId(id);
  };

  // ── Apply Template ────────────────────────────────────────────────────────
  const applyTemplate = (template) => {
    const canvas = canvasRef.current;
    const segs = template.segments(canvas.width, canvas.height);
    const rid = activeRoomIdRef.current;
    const col = activeRoomColorRef.current;
    const newSegs = segs.map(seg => ({
      id: nextSegId++,
      roomId: rid,
      start: seg.start,
      end: seg.end,
      color: col,
      thickness: thicknessRef.current,
    }));
    undoStack.current.push({ segments: [...segmentsRef.current], strokes: [...strokesRef.current], shapes: [...shapesRef.current] });
    setSegments(prev => [...prev, ...newSegs]);
    setStraightenMode(true);
  };

  // ── Rooms management ──────────────────────────────────────────────────────
  const addRoom = () => {
    const id = nextRoomId.current++;
    const col = ROOM_COLORS[(id - 1) % ROOM_COLORS.length];
    setRooms(prev => [...prev, { id, name: `Room ${id}`, color: col }]);
    setActiveRoomId(id);
  };

  const removeRoom = (id) => {
    if (rooms.length === 1) return;
    setSegments(prev => prev.filter(s => s.roomId !== id));
    setRooms(prev => {
      const next = prev.filter(r => r.id !== id);
      if (activeRoomId === id) setActiveRoomId(next[0].id);
      return next;
    });
  };

  const startRename = (room, e) => { e.stopPropagation(); setRenamingRoomId(room.id); setRenameValue(room.name); };
  const commitRename = () => {
    if (renameValue.trim()) setRooms(prev => prev.map(r => r.id === renamingRoomId ? { ...r, name: renameValue.trim() } : r));
    setRenamingRoomId(null);
  };

  // ── Clear ─────────────────────────────────────────────────────────────────
  const clearCanvas = () => {
    setSegments([]);
    setStrokes([]);
    setShapes([]);
    setRooms([{ id: 1, name: 'Room 1', color: ROOM_COLORS[0] }]);
    setActiveRoomId(1);
    nextRoomId.current = 2;
    undoStack.current = [];
    setEditingSegId(null);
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

  // ── Send to Customer ──────────────────────────────────────────────────────
  const openSendDialog = async () => {
    setSendEmail(customerEmail || '');
    setCustomerSearch('');
    setSendMessage(`Hi ${customerName || 'there'},\n\nPlease find attached the room sketch and material estimate for your upcoming renovation project.\n\nFeel free to reach out if you have any questions.\n\nBest regards`);
    setSendDialogOpen(true);
    const list = await base44.entities.Customer.list('-created_date', 200);
    setCustomers(list || []);
  };

  const handleSendToCustomer = async () => {
    if (!sendEmail) { toast.error('Please enter a recipient email'); return; }
    setSending(true);
    const canvas = canvasRef.current;
    canvas.toBlob(async (blob) => {
      const file = new File([blob], `sketch-${Date.now()}.png`, { type: 'image/png' });
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      await base44.integrations.Core.SendEmail({
        to: sendEmail,
        subject: `Room Sketch & Material Estimate${customerName ? ' for ' + customerName : ''}`,
        body: `${sendMessage}\n\n<img src="${file_url}" alt="Room Sketch" style="max-width:100%;border-radius:8px;border:1px solid #e2e8f0;" />`,
      });
      setSending(false);
      setSendDialogOpen(false);
      toast.success(`Sketch sent to ${sendEmail}`);
    }, 'image/png');
  };

  const cursorStyle = isEraserRef.current ? 'cell' : editingSegId ? 'text' : 'crosshair';

  return (
    <>
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-7xl w-[95vw] p-0 overflow-hidden max-h-[95vh] flex flex-col">
        <DialogHeader className="px-5 pt-5 pb-3 border-b">
          <DialogTitle className="flex items-center gap-2">
            <Pen className="w-4 h-4 text-primary" /> Design Sketch
          </DialogTitle>
        </DialogHeader>

        {/* Toolbar */}
        <div className="bg-muted/30 border-b">
          {/* Row 1: Drawing tools */}
          <div className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <div className="flex items-center gap-1.5">
              {COLORS.map(c => (
                <button key={c} onClick={() => { setColor(c); setIsEraser(false); }}
                  className={`w-6 h-6 rounded-full border-2 transition-transform hover:scale-110 ${color === c && !isEraser ? 'border-primary scale-110 shadow' : 'border-transparent'}`}
                  style={{ backgroundColor: c, boxShadow: c === '#ffffff' ? 'inset 0 0 0 1px #cbd5e1' : undefined }}
                />
              ))}
            </div>

            <div className="w-px h-6 bg-border" />

            <div className="flex items-center gap-1.5">
              {THICKNESSES.map(t => (
                <button key={t} onClick={() => setThickness(t)}
                  className={`rounded-full bg-slate-400 transition-all hover:bg-slate-600 ${thickness === t ? 'bg-slate-700 ring-2 ring-primary ring-offset-1' : ''}`}
                  style={{ width: t + 8, height: t + 8 }}
                />
              ))}
            </div>

            <div className="w-px h-6 bg-border" />

            {/* Tool selector: Line / Free Draw / Circle */}
            <div className="flex items-center gap-1.5">
              {TOOLS.map(t => {
                const Icon = t.icon;
                const active = tool === t.key && !isEraser;
                return (
                  <button key={t.key} onClick={() => { setTool(t.key); setIsEraser(false); }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${active ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:border-foreground'}`}
                    title={t.label}>
                    <Icon className="w-3.5 h-3.5" /> {t.label}
                  </button>
                );
              })}
            </div>

            <div className="w-px h-6 bg-border" />

            <button onClick={() => setIsEraser(e => !e)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${isEraser ? 'bg-secondary text-secondary-foreground border-secondary' : 'border-border text-muted-foreground hover:border-foreground'}`}>
              <Eraser className="w-3.5 h-3.5" /> Eraser
            </button>

            {tool === 'line' && (
              <button onClick={() => setStraightenMode(s => !s)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${straightenMode ? 'bg-blue-50 text-blue-700 border-blue-300' : 'border-border text-muted-foreground hover:border-foreground'}`}
                title="Auto-straighten lines + endpoint snapping">
                <Ruler className="w-3.5 h-3.5" /> Auto-Straighten
              </button>
            )}

            {tool === 'line' && straightenMode && (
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

            <RoomTemplates onApply={applyTemplate} />

            {tool === 'line' && straightenMode && (
              <div className="text-xs text-blue-600 bg-blue-50 border border-blue-200 rounded-lg px-2 py-1">
                💡 Click a label to edit
              </div>
            )}
          </div>

          {/* Row 2: Actions */}
          <div className="flex items-center gap-2 px-4 py-2 border-t border-border/50">
            {/* Hidden file input */}
            <input ref={uploadInputRef} type="file" accept="image/*" className="hidden" onChange={handleTraceUpload} />
            <button
              onClick={() => uploadInputRef.current?.click()}
              disabled={tracing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all border-violet-300 text-violet-700 bg-violet-50 hover:bg-violet-100 disabled:opacity-60"
              title="Upload a photo or scan and AI will trace the walls">
              {tracing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {tracing ? 'Tracing…' : 'AI Trace'}
            </button>
            <button
              onClick={() => setScannerOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
              title="Use phone camera to scan room and auto-generate floor plan">
              <ScanLine className="w-3.5 h-3.5" /> Room Scan
            </button>
            <div className="flex-1" />
            <Button variant="outline" size="sm" onClick={handleUndo} className="gap-1.5 text-xs" title="Undo (Ctrl+Z)">
              <Undo2 className="w-3.5 h-3.5" /> Undo
            </Button>
            <Button variant="outline" size="sm" onClick={clearCanvas} className="gap-1.5 text-xs">
              <Trash2 className="w-3.5 h-3.5" /> Clear
            </Button>
            <Button variant="outline" size="sm" onClick={openSendDialog} className="gap-1.5 text-xs border-blue-200 text-blue-700 hover:bg-blue-50">
              <Send className="w-3.5 h-3.5" /> Send to Customer
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving} className="gap-1.5 text-xs">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : 'Save Sketch'}
            </Button>
          </div>
        </div>

        {/* Rooms tab bar */}
        <div className="flex items-center gap-1.5 px-4 py-2 bg-slate-50 border-b overflow-x-auto">
          {rooms.map(room => (
            <div key={room.id} className="flex items-center gap-1">
              {renamingRoomId === room.id ? (
                <input autoFocus value={renameValue}
                  onChange={e => setRenameValue(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenamingRoomId(null); }}
                  className="px-2 py-0.5 rounded-lg text-xs font-medium border border-primary ring-1 ring-primary/30 outline-none w-28"
                  style={{ borderColor: room.color }}
                />
              ) : (
                <button onClick={() => setActiveRoomId(room.id)} onDoubleClick={(e) => startRename(room, e)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-all whitespace-nowrap ${activeRoomId === room.id ? 'text-white border-transparent shadow' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'}`}
                  style={activeRoomId === room.id ? { backgroundColor: room.color, borderColor: room.color } : {}}
                  title="Double-click to rename">
                  <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: room.color }} />
                  {room.name}
                  {(() => { const m = getRoomMetrics(room.id, segments); return m.areaSqFt ? ` (${m.areaSqFt.toFixed(0)} sq ft)` : ''; })()}
                </button>
              )}
              {rooms.length > 1 && renamingRoomId !== room.id && (
                <button onClick={() => removeRoom(room.id)} className="text-slate-300 hover:text-red-400 transition-colors text-xs leading-none" title="Remove room">×</button>
              )}
            </div>
          ))}
          <button onClick={addRoom}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border border-dashed border-slate-300 text-slate-500 hover:border-primary hover:text-primary transition-all whitespace-nowrap">
            + Add Room
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto">
          {isAdmin && <MaterialSuggestionPanel rooms={roomsWithMetrics} />}

          <div className="px-4 pt-3 pb-1 border-t bg-background">
            <Textarea value={notes} onChange={e => setNotes(e.target.value)}
              placeholder="Add notes about this sketch (optional)..."
              rows={2} className="text-sm resize-none" />
          </div>

          {/* AI Trace Review Panel */}
          {showTraceReview && tracedSegIds.size > 0 && (
            <div className="mx-4 mt-3 mb-1 rounded-xl border-2 border-violet-300 bg-violet-50">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-violet-200">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-600" />
                  <span className="text-sm font-semibold text-violet-800">AI Trace Review — {tracedSegIds.size} segments detected</span>
                  <span className="text-xs text-violet-600">Click any measurement to edit it</span>
                </div>
                <button
                  onClick={() => { setShowTraceReview(false); setTracedSegIds(new Set()); }}
                  className="text-xs font-medium text-violet-700 hover:text-violet-900 px-2 py-1 rounded hover:bg-violet-100 transition-colors"
                >
                  ✓ Looks Good — Dismiss
                </button>
              </div>
              <div className="p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-40 overflow-y-auto">
                {segments.filter(s => tracedSegIds.has(s.id)).map((seg, i) => {
                  const len = Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y);
                  const totalFt = len / pixelsPerFoot;
                  const label = formatFt(totalFt);
                  return (
                    <div key={seg.id} className="flex items-center gap-1.5 bg-white rounded-lg border border-violet-200 px-2 py-1.5 shadow-sm">
                      <span className="text-[10px] text-violet-400 font-mono w-4 shrink-0">#{i + 1}</span>
                      <input
                        className="flex-1 text-xs font-mono text-violet-900 bg-transparent outline-none border-b border-violet-200 focus:border-violet-500 w-0 min-w-0"
                        defaultValue={label}
                        onBlur={e => {
                          const newFt = parseMeasurementToFt(e.target.value);
                          if (newFt && newFt > 0) {
                            setSegments(prev => prev.map(s => {
                              if (s.id !== seg.id) return s;
                              const dx = s.end.x - s.start.x;
                              const dy = s.end.y - s.start.y;
                              const curLen = Math.hypot(dx, dy);
                              if (curLen === 0) return s;
                              const newLen = newFt * pixelsPerFoot;
                              const scale = newLen / curLen;
                              return { ...s, end: { x: s.start.x + dx * scale, y: s.start.y + dy * scale } };
                            }));
                          } else {
                            e.target.value = label; // reset if invalid
                          }
                        }}
                        onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = label; e.target.blur(); } }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Canvas stack */}
          <div className="p-4 bg-slate-100">
            <div className="relative w-full">
              <canvas ref={canvasRef} width={1200} height={640}
                className="w-full rounded-lg shadow-inner border border-slate-200 touch-none block"
                style={{ background: '#f8fafc' }}
              />
              {/* Overlay for snap + preview */}
              <canvas ref={overlayRef} width={1200} height={640}
                className="absolute inset-0 w-full h-full rounded-lg touch-none"
                style={{ cursor: cursorStyle, pointerEvents: 'auto' }}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={() => { if (isDrawing.current) handleMouseUp(); clearOverlay(); }}
                onTouchStart={handleMouseDown}
                onTouchMove={handleMouseMove}
                onTouchEnd={handleMouseUp}
              />

              {/* Floating measurement editor */}
              {editingSegId && (
                <div
                  className="fixed z-[9999] transform -translate-x-1/2 -translate-y-full -mt-2"
                  style={{ left: editPos.x, top: editPos.y - 4 }}
                >
                  <div className="bg-white border-2 border-blue-400 rounded-lg shadow-xl p-2 flex items-center gap-2 min-w-[160px]">
                    <input
                      ref={editInputRef}
                      value={editValue}
                      onChange={e => setEditValue(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') commitEdit();
                        if (e.key === 'Escape') cancelEdit();
                      }}
                      className="flex-1 text-sm font-mono border border-slate-200 rounded px-2 py-1 outline-none focus:border-blue-400 w-20"
                      placeholder="e.g. 12'6&quot;"
                    />
                    <button onClick={commitEdit} className="text-xs bg-blue-500 text-white px-2 py-1 rounded hover:bg-blue-600 font-medium">✓</button>
                    <button onClick={cancelEdit} className="text-xs text-slate-400 hover:text-slate-600">✕</button>
                  </div>
                  <div className="text-[10px] text-slate-500 text-center mt-1">Enter ft, ft+in, or inches</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>

    {/* Room Scanner */}
    <RoomScanner
      open={scannerOpen}
      onClose={() => setScannerOpen(false)}
      onApplyToCanvas={applyScannedRoom}
    />

    {/* Send to Customer Dialog */}
    <Dialog open={sendDialogOpen} onOpenChange={setSendDialogOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="w-4 h-4 text-blue-600" /> Send Sketch to Customer
          </DialogTitle>
          <DialogDescription>The current sketch will be captured and emailed as an image.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Search Existing Customer</label>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
              <Input value={customerSearch}
                onChange={e => { setCustomerSearch(e.target.value); setShowCustomerDropdown(true); }}
                onFocus={() => setShowCustomerDropdown(true)}
                onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 150)}
                placeholder="Type name to search..."
                className="pl-8 text-sm" autoComplete="off"
              />
              {showCustomerDropdown && customerSearch.length > 0 && (() => {
                const filtered = customers.filter(c =>
                  c.name?.toLowerCase().includes(customerSearch.toLowerCase()) ||
                  c.email?.toLowerCase().includes(customerSearch.toLowerCase())
                ).slice(0, 10);
                return (
                  <div className="absolute z-[200] w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl max-h-52 overflow-y-auto">
                    {filtered.length === 0 ? (
                      <div className="px-3 py-2 text-sm text-muted-foreground">No customers found</div>
                    ) : filtered.map(c => (
                      <button key={c.id} type="button"
                        className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 text-left border-b border-slate-50 last:border-0"
                        onMouseDown={e => {
                          e.preventDefault();
                          setSendEmail(c.email || '');
                          setCustomerSearch(c.name || '');
                          setShowCustomerDropdown(false);
                          setSendMessage(`Hi ${c.name || 'there'},\n\nPlease find attached the room sketch and material estimate for your upcoming renovation project.\n\nFeel free to reach out if you have any questions.\n\nBest regards`);
                        }}>
                        <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <div className="min-w-0">
                          <div className="font-medium truncate">{c.name}</div>
                          {c.email && <div className="text-xs text-muted-foreground truncate">{c.email}</div>}
                        </div>
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Recipient Email</label>
            <Input value={sendEmail} onChange={e => setSendEmail(e.target.value)} placeholder="customer@email.com" type="email" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Message</label>
            <Textarea value={sendMessage} onChange={e => setSendMessage(e.target.value)} rows={5} className="text-sm resize-none" />
          </div>
          <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-lg text-xs text-blue-700">
            <ImageIcon className="w-4 h-4 shrink-0" />
            The current canvas will be embedded as an image in the email.
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setSendDialogOpen(false)}>Cancel</Button>
          <Button onClick={handleSendToCustomer} disabled={sending} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : 'Send Email'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}