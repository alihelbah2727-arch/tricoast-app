import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Eraser, Trash2, Save, Loader2, Pen, Ruler, Send, ImageIcon, Search, User, Undo2 } from 'lucide-react';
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

const ROOM_COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#f97316', '#8b5cf6', '#ec4899', '#14b8a6', '#f59e0b'];

export default function DrawingPad({ open, onClose, onSave, initialSketchUrl = null, customerEmail = '', customerName = '' }) {
  const canvasRef = useRef(null);
  const overlayRef = useRef(null); // snap indicator layer
  const undoStack = useRef([]); // stack of ImageData snapshots
  const [isDrawing, setIsDrawing] = useState(false);
  const [color, setColor] = useState('#1e293b');
  const [thickness, setThickness] = useState(4);
  const [isEraser, setIsEraser] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState('');
  const lastPos = useRef(null);
  const strokePoints = useRef([]);
  const snapshotBeforeStroke = useRef(null);
  const [straightenMode, setStraightenMode] = useState(true);
  const [pixelsPerFoot, setPixelsPerFoot] = useState(40);
  const snappedSegments = useRef([]);
  const [detectedAreaSqFt, setDetectedAreaSqFt] = useState(null);
  const [perimeterFt, setPerimeterFt] = useState(null);

  // ── Multi-room state ───────────────────────────────────────────────────────
  const [rooms, setRooms] = useState([{ id: 1, name: 'Room 1', areaSqFt: null, perimeterFt: null, color: ROOM_COLORS[0] }]);
  const [activeRoomId, setActiveRoomId] = useState(1);
  const roomSegments = useRef({ 1: [] }); // roomId -> segments[]
  const nextRoomId = useRef(2);
  // Refs for values used in callbacks to avoid stale closures
  const straightenModeRef = useRef(true);
  const isEraserRef = useRef(false);
  const colorRef = useRef('#1e293b');
  const thicknessRef = useRef(4);
  const pixelsPerFootRef = useRef(40);

  useEffect(() => { straightenModeRef.current = straightenMode; }, [straightenMode]);
  useEffect(() => { isEraserRef.current = isEraser; }, [isEraser]);
  useEffect(() => { colorRef.current = color; }, [color]);
  useEffect(() => { thicknessRef.current = thickness; }, [thickness]);
  useEffect(() => { pixelsPerFootRef.current = pixelsPerFoot; }, [pixelsPerFoot]);

  const activeRoomIdRef = useRef(activeRoomId);
  useEffect(() => { activeRoomIdRef.current = activeRoomId; }, [activeRoomId]);
  const activeRoomColorRef = useRef(ROOM_COLORS[0]);
  useEffect(() => {
    const room = rooms.find(r => r.id === activeRoomId);
    if (room) activeRoomColorRef.current = room.color;
  }, [activeRoomId, rooms]);

  // Helper: get/set segments for active room
  const getActiveSegs = () => roomSegments.current[activeRoomIdRef.current] || [];
  const setActiveSegs = (segs) => { roomSegments.current[activeRoomIdRef.current] = segs; snappedSegments.current = segs; };

  // Sync snappedSegments ref when active room changes
  useEffect(() => {
    snappedSegments.current = roomSegments.current[activeRoomId] || [];
    // Update perimeter/area display for the newly active room
    const room = rooms.find(r => r.id === activeRoomId);
    setDetectedAreaSqFt(room?.areaSqFt || null);
    setPerimeterFt(room?.perimeterFt || null);
  }, [activeRoomId]);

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

  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [sendEmail, setSendEmail] = useState('');
  const [sendMessage, setSendMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const customerSearchRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setStraightenMode(true);
    straightenModeRef.current = true;
    setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      drawGrid(ctx, canvas);
      // Load existing sketch image if provided
      if (initialSketchUrl) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        };
        img.src = initialSketchUrl;
      }
    }, 50);
  }, [open, initialSketchUrl]);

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
    const segs = getActiveSegs();
    for (const seg of segs) {
      for (const ep of [seg.start, seg.end]) {
        const d = Math.hypot(pt.x - ep.x, pt.y - ep.y);
        if (d < threshold && d < bestDist) { bestDist = d; nearest = ep; }
      }
    }
    return nearest;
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

    // Always save undo snapshot before drawing
    const ctx = canvas.getContext('2d');
    undoStack.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (undoStack.current.length > 40) undoStack.current.shift(); // cap at 40 steps

    if (straightenModeRef.current && !isEraserRef.current) {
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

      // Draw clean line using active room color in straighten mode
      ctx.beginPath();
      ctx.moveTo(snappedStart.x, snappedStart.y);
      ctx.lineTo(snappedEnd.x, snappedEnd.y);
      ctx.strokeStyle = activeRoomColorRef.current;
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
      const newSegments = [...getActiveSegs(), { start: snappedStart, end: snappedEnd }];
      setActiveSegs(newSegments);

      // Always update running perimeter
      const totalPerimPx = newSegments.reduce((sum, seg) =>
        sum + Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y), 0);
      const newPerimFt = totalPerimPx / pixPerFt;
      setPerimeterFt(newPerimFt);

      const polygon = findClosedPolygon(newSegments);
      let newAreaSqFt = null;
      if (polygon) {
        drawAreaLabel(ctx, polygon, pixPerFt);
        newAreaSqFt = polygonArea(polygon) / (pixPerFt * pixPerFt);
        setDetectedAreaSqFt(newAreaSqFt);
      }

      // Update rooms state
      const rid = activeRoomIdRef.current;
      setRooms(prev => prev.map(r => r.id === rid
        ? { ...r, perimeterFt: newPerimFt, areaSqFt: newAreaSqFt !== null ? newAreaSqFt : r.areaSqFt }
        : r
      ));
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
      ctx.strokeStyle = activeRoomColorRef.current;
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
    const newSegs = [...getActiveSegs(), ...segs];
    setActiveSegs(newSegs);

    // Update perimeter
    const totalPerimPx = newSegs.reduce((sum, seg) =>
      sum + Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y), 0);
    const newPerimFt = totalPerimPx / pixPerFt;
    setPerimeterFt(newPerimFt);

    // Check for closed polygon and show area
    const polygon = findClosedPolygon(newSegs);
    let newAreaSqFt = null;
    if (polygon) {
      drawAreaLabel(ctx, polygon, pixPerFt);
      newAreaSqFt = polygonArea(newSegs) / (pixPerFt * pixPerFt);
      setDetectedAreaSqFt(newAreaSqFt);
    }

    // Update rooms state
    const rid = activeRoomIdRef.current;
    setRooms(prev => prev.map(r => r.id === rid
      ? { ...r, perimeterFt: newPerimFt, areaSqFt: newAreaSqFt }
      : r
    ));

    // Auto-enable straighten mode for clean editing
    setStraightenMode(true);
  };

  // ── Add Room ──────────────────────────────────────────────────────────────
  const addRoom = () => {
    const id = nextRoomId.current++;
    const colorIdx = (id - 1) % ROOM_COLORS.length;
    const newRoom = { id, name: `Room ${id}`, areaSqFt: null, perimeterFt: null, color: ROOM_COLORS[colorIdx] };
    roomSegments.current[id] = [];
    setRooms(prev => [...prev, newRoom]);
    setActiveRoomId(id);
  };

  const removeRoom = (id) => {
    if (rooms.length === 1) return; // keep at least one
    delete roomSegments.current[id];
    setRooms(prev => {
      const next = prev.filter(r => r.id !== id);
      if (activeRoomId === id) setActiveRoomId(next[0].id);
      return next;
    });
    // Redraw canvas from scratch
    setTimeout(() => redrawAll(), 0);
  };

  const redrawAll = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    drawGrid(ctx, canvas);
    // Re-draw all rooms' segments and labels
    Object.entries(roomSegments.current).forEach(([rid, segs]) => {
      const room = rooms.find(r => r.id === Number(rid));
      const col = room?.color || '#1e293b';
      segs.forEach(seg => {
        ctx.beginPath();
        ctx.moveTo(seg.start.x, seg.start.y);
        ctx.lineTo(seg.end.x, seg.end.y);
        ctx.strokeStyle = col;
        ctx.lineWidth = thicknessRef.current;
        ctx.lineCap = 'round';
        ctx.stroke();
      });
    });
  };

  // ── Undo ──────────────────────────────────────────────────────────────────
  const handleUndo = useCallback(() => {
    if (undoStack.current.length === 0) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const snapshot = undoStack.current.pop();
    ctx.putImageData(snapshot, 0, 0);
    // Also pop the last segment from the active room
    const segs = getActiveSegs();
    if (segs.length > 0) {
      setActiveSegs(segs.slice(0, -1));
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo]);

  // ── Room renaming ─────────────────────────────────────────────────────────
  const [renamingRoomId, setRenamingRoomId] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  const startRename = (room, e) => {
    e.stopPropagation();
    setRenamingRoomId(room.id);
    setRenameValue(room.name);
  };

  const commitRename = () => {
    if (renameValue.trim()) {
      setRooms(prev => prev.map(r => r.id === renamingRoomId ? { ...r, name: renameValue.trim() } : r));
    }
    setRenamingRoomId(null);
  };

  // ── Clear ─────────────────────────────────────────────────────────────────
  const clearCanvas = () => {
    // Reset all rooms to just one
    roomSegments.current = { 1: [] };
    nextRoomId.current = 2;
    const freshRoom = { id: 1, name: 'Room 1', areaSqFt: null, perimeterFt: null, color: ROOM_COLORS[0] };
    setRooms([freshRoom]);
    setActiveRoomId(1);
    snappedSegments.current = [];
    setDetectedAreaSqFt(null);
    setPerimeterFt(null);
    clearOverlay();
    const canvas = canvasRef.current;
    drawGrid(canvas.getContext('2d'), canvas);
  };

  // ── Auto-use active room color for drawing ─────────────────────────────────
  const activeRoomColor = rooms.find(r => r.id === activeRoomId)?.color || '#1e293b';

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

  // ── Send to Customer ───────────────────────────────────────────────────────
  const openSendDialog = async () => {
    setSendEmail(customerEmail || '');
    setCustomerSearch('');
    setSendMessage(`Hi ${customerName || 'there'},\n\nPlease find attached the room sketch and material estimate for your upcoming renovation project.\n\nFeel free to reach out if you have any questions.\n\nBest regards`);
    setSendDialogOpen(true);
    // Load customers for picker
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
        body: `${sendMessage}\n\n<img src="${file_url}" alt="Room Sketch" style="max-width:100%;border-radius:8px;border:1px solid #e2e8f0;" />\n\n<p style="font-size:12px;color:#64748b;">This sketch was created using the design tool. The material estimates shown are approximate and subject to change.</p>`,
      });
      setSending(false);
      setSendDialogOpen(false);
      toast.success(`Sketch sent to ${sendEmail}`);
    }, 'image/png');
  };

  return (
    <>
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl p-0 overflow-hidden max-h-[95vh] flex flex-col">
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

          <RoomTemplates onApply={(t) => { applyTemplate(t); }} />

          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleUndo} className="gap-1.5 text-xs" title="Undo (Ctrl+Z)">
              <Undo2 className="w-3.5 h-3.5" /> Undo
            </Button>
            <Button variant="outline" size="sm" onClick={clearCanvas} className="gap-1.5 text-xs">
              <Trash2 className="w-3.5 h-3.5" /> Clear
            </Button>
            {(customerEmail || true) && (
              <Button variant="outline" size="sm" onClick={openSendDialog} className="gap-1.5 text-xs border-blue-200 text-blue-700 hover:bg-blue-50">
                <Send className="w-3.5 h-3.5" /> Send to Customer
              </Button>
            )}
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
                <input
                  autoFocus
                  value={renameValue}
                  onChange={e => setRenameValue(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenamingRoomId(null); }}
                  className="px-2 py-0.5 rounded-lg text-xs font-medium border border-primary ring-1 ring-primary/30 outline-none w-28"
                  style={{ borderColor: room.color }}
                />
              ) : (
              <button
                onClick={() => setActiveRoomId(room.id)}
                onDoubleClick={(e) => startRename(room, e)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-all whitespace-nowrap ${
                  activeRoomId === room.id
                    ? 'text-white border-transparent shadow'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'
                }`}
                style={activeRoomId === room.id ? { backgroundColor: room.color, borderColor: room.color } : {}}
                title="Double-click to rename"
              >
                <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: room.color }} />
                {room.name}
                {room.areaSqFt ? ` (${room.areaSqFt.toFixed(0)} sq ft)` : ''}
              </button>
              )}
              {rooms.length > 1 && renamingRoomId !== room.id && (
                <button
                  onClick={() => removeRoom(room.id)}
                  className="text-slate-300 hover:text-red-400 transition-colors text-xs leading-none"
                  title="Remove room"
                >×</button>
              )}
            </div>
          ))}
          <button
            onClick={addRoom}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border border-dashed border-slate-300 text-slate-500 hover:border-primary hover:text-primary transition-all whitespace-nowrap"
          >
            + Add Room
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto">

        {/* Material suggestion panel — shows totals across all rooms */}
        <MaterialSuggestionPanel rooms={rooms} />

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
        </div>{/* end scrollable body */}
      </DialogContent>
    </Dialog>

    {/* Send to Customer Dialog */}
    <Dialog open={sendDialogOpen} onOpenChange={setSendDialogOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="w-4 h-4 text-blue-600" /> Send Sketch to Customer
          </DialogTitle>
          <DialogDescription>
            The current sketch will be captured and emailed as an image.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {/* Customer picker */}
          <div className="space-y-1.5" ref={customerSearchRef}>
            <label className="text-xs font-medium text-muted-foreground">Search Existing Customer</label>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
              <Input
                value={customerSearch}
                onChange={e => {
                  setCustomerSearch(e.target.value);
                  setShowCustomerDropdown(true);
                }}
                onFocus={() => setShowCustomerDropdown(true)}
                onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 150)}
                placeholder="Type name to search..."
                className="pl-8 text-sm"
                autoComplete="off"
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
                      <button
                        key={c.id}
                        type="button"
                        className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 text-left border-b border-slate-50 last:border-0"
                        onMouseDown={e => {
                          e.preventDefault(); // prevent blur firing first
                          setSendEmail(c.email || '');
                          setCustomerSearch(c.name || '');
                          setShowCustomerDropdown(false);
                          setSendMessage(`Hi ${c.name || 'there'},\n\nPlease find attached the room sketch and material estimate for your upcoming renovation project.\n\nFeel free to reach out if you have any questions.\n\nBest regards`);
                        }}
                      >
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
            <Input
              value={sendEmail}
              onChange={e => setSendEmail(e.target.value)}
              placeholder="customer@email.com"
              type="email"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Message</label>
            <Textarea
              value={sendMessage}
              onChange={e => setSendMessage(e.target.value)}
              rows={5}
              className="text-sm resize-none"
            />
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