import React, { useRef, useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export default function RepSignatureDialog({ open, onClose, onSave, existingSignature }) {
  const canvasRef = useRef(null);
  const [drawing, setDrawing] = useState(false);
  const [hasSig, setHasSig] = useState(false);

  useEffect(() => {
    if (open) {
      setHasSig(false);
      setTimeout(() => {
        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }, 50);
    }
  }, [open]);

  const getPos = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    if (e.touches) {
      return {
        x: (e.touches[0].clientX - rect.left) * scaleX,
        y: (e.touches[0].clientY - rect.top) * scaleY,
      };
    }
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const startDraw = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pos = getPos(e, canvas);
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    setDrawing(true);
  };

  const draw = (e) => {
    if (!drawing) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pos = getPos(e, canvas);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    setHasSig(true);
  };

  const stopDraw = () => setDrawing(false);

  const clearSig = () => {
    const canvas = canvasRef.current;
    if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    setHasSig(false);
  };

  const handleSave = () => {
    if (!hasSig) return;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    const date = new Date().toISOString().slice(0, 10);
    onSave(dataUrl, date);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Sign as Service Provider</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          {existingSignature && (
            <div className="border border-green-300 bg-green-50 rounded-lg p-3">
              <p className="text-xs text-green-700 font-medium mb-2">Current Signature:</p>
              <img src={existingSignature} alt="Existing signature" className="max-h-16 border rounded bg-white" />
            </div>
          )}
          <p className="text-sm text-muted-foreground">Draw your signature below. This will be saved to the contract.</p>
          <div className="border-2 border-dashed border-muted-foreground/30 rounded-lg bg-gray-50 relative">
            <canvas
              ref={canvasRef}
              width={500}
              height={150}
              className="w-full cursor-crosshair rounded-lg"
              onMouseDown={startDraw}
              onMouseMove={draw}
              onMouseUp={stopDraw}
              onMouseLeave={stopDraw}
              onTouchStart={startDraw}
              onTouchMove={draw}
              onTouchEnd={stopDraw}
            />
            {!hasSig && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-muted-foreground text-sm">
                Sign here
              </div>
            )}
          </div>
          <div className="text-xs text-muted-foreground">Today's date will be recorded automatically.</div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={clearSig}>Clear</Button>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={!hasSig}>Save Signature</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}