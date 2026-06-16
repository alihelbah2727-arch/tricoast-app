import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Camera, CameraOff, ArrowRight, ArrowLeft, Check, Scan, RotateCcw, Info, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';

const WALL_STEPS = [
  { label: 'Front Wall', description: 'Point camera at the wall directly in front of you', icon: '⬆️', color: '#3b82f6' },
  { label: 'Right Wall', description: 'Turn 90° right — point camera at the wall to your right', icon: '➡️', color: '#22c55e' },
  { label: 'Back Wall', description: 'Turn 90° right again — point camera at the wall behind you', icon: '⬇️', color: '#ef4444' },
  { label: 'Left Wall', description: 'Turn 90° right — point camera at the wall to your left', icon: '⬅️', color: '#f97316' },
];

// Build wall segments from 4 measurements (rectangular room)
function buildRectSegments(measurements, canvasW, canvasH) {
  const [front, right, back, left] = measurements;
  // Use the longer axis for scale
  const maxFt = Math.max(front, right, back, left);
  const margin = 0.12;
  const usableW = canvasW * (1 - margin * 2);
  const usableH = canvasH * (1 - margin * 2);

  const widthFt = Math.max(front, back);
  const heightFt = Math.max(right, left);
  const scale = Math.min(usableW / widthFt, usableH / heightFt);

  const roomW = widthFt * scale;
  const roomH = heightFt * scale;
  const ox = (canvasW - roomW) / 2;
  const oy = (canvasH - roomH) / 2;

  return [
    // Top wall (front)
    { start: { x: ox, y: oy }, end: { x: ox + roomW, y: oy } },
    // Right wall
    { start: { x: ox + roomW, y: oy }, end: { x: ox + roomW, y: oy + roomH } },
    // Bottom wall (back)
    { start: { x: ox + roomW, y: oy + roomH }, end: { x: ox, y: oy + roomH } },
    // Left wall
    { start: { x: ox, y: oy + roomH }, end: { x: ox, y: oy } },
  ];
}

export default function RoomScanner({ open, onClose, onApplyToCanvas }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [step, setStep] = useState(0); // 0 = intro, 1-4 = wall steps, 5 = review
  const [measurements, setMeasurements] = useState(['', '', '', '']);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const [roomName, setRoomName] = useState('Scanned Room');
  const previewCanvasRef = useRef(null);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      setCameraError('Camera access denied or not available on this device.');
      setCameraActive(false);
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setStep(0);
      setMeasurements(['', '', '', '']);
      setInputValue('');
    }
  }, [open, stopCamera]);

  useEffect(() => {
    if (step >= 1 && step <= 4 && open) {
      startCamera();
    } else {
      stopCamera();
    }
  }, [step, open]);

  // Draw preview floor plan
  useEffect(() => {
    if (step !== 5) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, W, H);

    // Grid
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.5;
    for (let x = 0; x <= W; x += 30) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 30) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const nums = measurements.map(m => parseFloat(m) || 0);
    if (nums.some(n => n > 0)) {
      const segs = buildRectSegments(nums, W, H);
      const colors = ['#3b82f6', '#22c55e', '#ef4444', '#f97316'];

      // Fill room
      ctx.beginPath();
      ctx.moveTo(segs[0].start.x, segs[0].start.y);
      segs.forEach(s => ctx.lineTo(s.end.x, s.end.y));
      ctx.closePath();
      ctx.fillStyle = 'rgba(59,130,246,0.08)';
      ctx.fill();

      // Draw walls with colors + labels
      const wallLabels = ['Front', 'Right', 'Back', 'Left'];
      segs.forEach((seg, i) => {
        ctx.beginPath();
        ctx.moveTo(seg.start.x, seg.start.y);
        ctx.lineTo(seg.end.x, seg.end.y);
        ctx.strokeStyle = colors[i];
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Label
        const mx = (seg.start.x + seg.end.x) / 2;
        const my = (seg.start.y + seg.end.y) / 2;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const label = `${wallLabels[i]}: ${nums[i]}'`;
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.roundRect(mx - tw / 2 - 4, my - 9, tw + 8, 18, 3);
        ctx.fill();
        ctx.fillStyle = colors[i];
        ctx.fillText(label, mx, my);
      });

      // Square footage label in center
      const wFt = Math.max(nums[0], nums[2]);
      const hFt = Math.max(nums[1], nums[3]);
      const sqFt = (wFt * hFt).toFixed(1);
      const cx = W / 2, cy = H / 2;
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const mainLabel = `${sqFt} sq ft`;
      const tw2 = ctx.measureText(mainLabel).width;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.roundRect(cx - tw2 / 2 - 10, cy - 14, tw2 + 20, 28, 6);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.fillText(mainLabel, cx, cy);
    }
  }, [step, measurements]);

  const wallIndex = step - 1; // 0-3 when step is 1-4

  const handleMeasurementSave = () => {
    const val = parseFloat(inputValue);
    if (!val || val <= 0 || val > 200) {
      toast.error('Please enter a valid measurement in feet (e.g. 12.5)');
      return;
    }
    const updated = [...measurements];
    updated[wallIndex] = inputValue;
    setMeasurements(updated);
    setInputValue('');
    if (step < 4) {
      setStep(step + 1);
    } else {
      setStep(5);
    }
  };

  const handleApply = () => {
    const nums = measurements.map(m => parseFloat(m) || 0);
    if (nums.some(n => n <= 0)) {
      toast.error('Some measurements are missing');
      return;
    }
    // Build segments at 1200x640 (DrawingPad canvas size)
    const segs = buildRectSegments(nums, 1200, 640);
    const wFt = Math.max(nums[0], nums[2]);
    const hFt = Math.max(nums[1], nums[3]);
    const sqFt = parseFloat((wFt * hFt).toFixed(1));
    onApplyToCanvas({ segments: segs, sqFt, roomName, measurements: nums });
    onClose();
    toast.success(`Room applied: ${sqFt} sq ft`);
  };

  const reset = () => {
    setStep(0);
    setMeasurements(['', '', '', '']);
    setInputValue('');
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md w-[95vw] p-0 overflow-hidden">
        <DialogHeader className="px-5 pt-5 pb-3 border-b">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Scan className="w-4 h-4 text-primary" /> Room Scanner
          </DialogTitle>
          <DialogDescription className="text-xs">
            Use your phone camera as a guide while measuring each wall
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-y-auto max-h-[80vh]">
          {/* INTRO */}
          {step === 0 && (
            <div className="p-5 space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Info className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="text-sm font-semibold text-blue-800">How it works</span>
                </div>
                <ol className="text-xs text-blue-700 space-y-1.5 list-decimal list-inside">
                  <li>Stand in the center of the room</li>
                  <li>Point your camera at each wall one at a time</li>
                  <li>Enter the wall measurement in feet (use a tape measure or laser)</li>
                  <li>The floor plan is automatically drawn for you</li>
                </ol>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground">Room Name</label>
                <Input
                  value={roomName}
                  onChange={e => setRoomName(e.target.value)}
                  placeholder="e.g. Master Bathroom"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                {WALL_STEPS.map((w, i) => (
                  <div key={i} className="flex items-center gap-2 p-2.5 rounded-lg border bg-slate-50">
                    <span className="text-base">{w.icon}</span>
                    <div>
                      <div className="text-xs font-medium text-slate-700">{w.label}</div>
                      <div className="text-[10px] text-slate-400">Step {i + 1}</div>
                    </div>
                  </div>
                ))}
              </div>

              <Button className="w-full gap-2" onClick={() => setStep(1)}>
                <Camera className="w-4 h-4" /> Start Scanning
                <ChevronRight className="w-4 h-4 ml-auto" />
              </Button>
            </div>
          )}

          {/* WALL MEASUREMENT STEPS */}
          {step >= 1 && step <= 4 && (
            <div className="space-y-0">
              {/* Progress bar */}
              <div className="flex h-1.5">
                {WALL_STEPS.map((w, i) => (
                  <div key={i} className="flex-1 transition-all" style={{
                    backgroundColor: i < wallIndex ? w.color : i === wallIndex ? w.color : '#e2e8f0',
                    opacity: i <= wallIndex ? 1 : 0.3
                  }} />
                ))}
              </div>

              {/* Wall info */}
              <div className="px-5 py-3 border-b" style={{ borderLeftColor: WALL_STEPS[wallIndex].color, borderLeftWidth: 3 }}>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-base">{WALL_STEPS[wallIndex].icon}</span>
                      <span className="text-sm font-semibold text-slate-800">{WALL_STEPS[wallIndex].label}</span>
                      <span className="text-xs text-muted-foreground">({step}/4)</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{WALL_STEPS[wallIndex].description}</p>
                  </div>
                </div>
              </div>

              {/* Camera viewfinder */}
              <div className="relative bg-black" style={{ aspectRatio: '4/3' }}>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {!cameraActive && !cameraError && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-900">
                    <div className="text-center text-white space-y-2">
                      <Camera className="w-8 h-8 mx-auto opacity-50" />
                      <p className="text-sm opacity-70">Starting camera...</p>
                    </div>
                  </div>
                )}
                {cameraError && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-900 p-4">
                    <div className="text-center text-white space-y-2">
                      <CameraOff className="w-8 h-8 mx-auto opacity-50" />
                      <p className="text-sm opacity-70">{cameraError}</p>
                      <p className="text-xs opacity-50">You can still enter measurements manually below</p>
                    </div>
                  </div>
                )}
                {/* Targeting overlay */}
                {cameraActive && (
                  <div className="absolute inset-0 pointer-events-none">
                    <div className="absolute inset-0 border-2 border-white/20" />
                    {/* Corner brackets */}
                    <div className="absolute top-4 left-4 w-8 h-8 border-t-2 border-l-2 border-white/70 rounded-tl" />
                    <div className="absolute top-4 right-4 w-8 h-8 border-t-2 border-r-2 border-white/70 rounded-tr" />
                    <div className="absolute bottom-4 left-4 w-8 h-8 border-b-2 border-l-2 border-white/70 rounded-bl" />
                    <div className="absolute bottom-4 right-4 w-8 h-8 border-b-2 border-r-2 border-white/70 rounded-br" />
                    {/* Center crosshair */}
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-6 h-6 relative">
                        <div className="absolute top-1/2 left-0 right-0 h-px bg-white/60" />
                        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/60" />
                      </div>
                    </div>
                    <div className="absolute bottom-3 left-0 right-0 text-center">
                      <span className="text-white/80 text-xs bg-black/40 px-2 py-1 rounded-full">
                        Point at {WALL_STEPS[wallIndex].label.toLowerCase()} → enter measurement below
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Measurement input */}
              <div className="p-4 space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    {WALL_STEPS[wallIndex].label} measurement (feet)
                  </label>
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      placeholder="e.g. 12.5"
                      value={inputValue}
                      onChange={e => setInputValue(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') handleMeasurementSave(); }}
                      className="flex-1"
                      autoFocus
                    />
                    <span className="flex items-center text-sm text-muted-foreground font-medium">ft</span>
                  </div>
                  <p className="text-[10px] text-slate-400">Use a tape measure or laser distance tool for accuracy</p>
                </div>

                {/* Previously entered measurements */}
                {measurements.some(m => m !== '') && (
                  <div className="flex flex-wrap gap-1.5">
                    {measurements.map((m, i) => m !== '' && (
                      <div key={i} className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium"
                        style={{ backgroundColor: WALL_STEPS[i].color + '20', color: WALL_STEPS[i].color }}>
                        {WALL_STEPS[i].icon} {WALL_STEPS[i].label}: {m}ft
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => { setStep(Math.max(0, step - 1)); setInputValue(''); }} className="gap-1">
                    <ArrowLeft className="w-3.5 h-3.5" /> Back
                  </Button>
                  <Button
                    size="sm"
                    className="flex-1 gap-1.5"
                    onClick={handleMeasurementSave}
                    style={{ backgroundColor: WALL_STEPS[wallIndex].color }}
                  >
                    {step < 4 ? (
                      <><ArrowRight className="w-3.5 h-3.5" /> Next Wall</>
                    ) : (
                      <><Check className="w-3.5 h-3.5" /> Preview Floor Plan</>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* REVIEW */}
          {step === 5 && (
            <div className="p-5 space-y-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-700">Floor Plan Preview</p>
                <p className="text-[10px] text-muted-foreground">Review the generated floor plan before applying to your quote</p>
              </div>

              <canvas
                ref={previewCanvasRef}
                width={600}
                height={320}
                className="w-full rounded-xl border border-slate-200 shadow-sm"
              />

              {/* Measurements summary */}
              <div className="grid grid-cols-2 gap-2">
                {WALL_STEPS.map((w, i) => (
                  <div key={i} className="flex items-center gap-2 p-2.5 rounded-lg border"
                    style={{ borderColor: w.color + '60', backgroundColor: w.color + '08' }}>
                    <span className="text-sm">{w.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-[10px] text-muted-foreground">{w.label}</div>
                      <div className="text-sm font-semibold" style={{ color: w.color }}>{measurements[i]}ft</div>
                    </div>
                    <button
                      onClick={() => { setStep(i + 1); setInputValue(measurements[i]); }}
                      className="text-[10px] text-muted-foreground hover:text-foreground underline"
                    >edit</button>
                  </div>
                ))}
              </div>

              {/* Square footage highlight */}
              {(() => {
                const nums = measurements.map(m => parseFloat(m) || 0);
                const wFt = Math.max(nums[0], nums[2]);
                const hFt = Math.max(nums[1], nums[3]);
                const sqFt = (wFt * hFt).toFixed(1);
                return (
                  <div className="flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-xl">
                    <div>
                      <div className="text-xs text-blue-600 font-medium">Calculated Area</div>
                      <div className="text-2xl font-bold text-blue-800">{sqFt} <span className="text-sm font-normal">sq ft</span></div>
                    </div>
                    <div className="text-3xl">📐</div>
                  </div>
                );
              })()}

              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={reset} className="gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5" /> Re-scan
                </Button>
                <Button size="sm" className="flex-1 gap-1.5" onClick={handleApply}>
                  <Check className="w-3.5 h-3.5" /> Apply to Floor Plan
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}