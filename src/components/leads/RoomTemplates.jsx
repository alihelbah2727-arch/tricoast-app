import React, { useState } from 'react';
import { LayoutTemplate, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

// Templates defined as relative unit polygons (0–1 range), with named dimensions
// Each segment: { x1, y1, x2, y2 } in relative coords (multiplied by canvas size on apply)
// widthFt / heightFt = real-world dimensions that determine scale placement

const TEMPLATES = [
  {
    id: 'rect_small',
    label: 'Small Bathroom',
    icon: '🛁',
    widthFt: 5,
    heightFt: 8,
    segments: (w, h) => [
      { start: { x: w * 0.1, y: h * 0.1 }, end: { x: w * 0.9, y: h * 0.1 } },
      { start: { x: w * 0.9, y: h * 0.1 }, end: { x: w * 0.9, y: h * 0.9 } },
      { start: { x: w * 0.9, y: h * 0.9 }, end: { x: w * 0.1, y: h * 0.9 } },
      { start: { x: w * 0.1, y: h * 0.9 }, end: { x: w * 0.1, y: h * 0.1 } },
    ],
  },
  {
    id: 'rect_medium',
    label: 'Medium Bathroom',
    icon: '🚿',
    widthFt: 8,
    heightFt: 10,
    segments: (w, h) => [
      { start: { x: w * 0.1, y: h * 0.1 }, end: { x: w * 0.9, y: h * 0.1 } },
      { start: { x: w * 0.9, y: h * 0.1 }, end: { x: w * 0.9, y: h * 0.9 } },
      { start: { x: w * 0.9, y: h * 0.9 }, end: { x: w * 0.1, y: h * 0.9 } },
      { start: { x: w * 0.1, y: h * 0.9 }, end: { x: w * 0.1, y: h * 0.1 } },
    ],
  },
  {
    id: 'kitchen_galley',
    label: 'Galley Kitchen',
    icon: '🍳',
    widthFt: 8,
    heightFt: 14,
    segments: (w, h) => [
      { start: { x: w * 0.15, y: h * 0.08 }, end: { x: w * 0.85, y: h * 0.08 } },
      { start: { x: w * 0.85, y: h * 0.08 }, end: { x: w * 0.85, y: h * 0.92 } },
      { start: { x: w * 0.85, y: h * 0.92 }, end: { x: w * 0.15, y: h * 0.92 } },
      { start: { x: w * 0.15, y: h * 0.92 }, end: { x: w * 0.15, y: h * 0.08 } },
    ],
  },
  {
    id: 'kitchen_l',
    label: 'L-Shape Kitchen',
    icon: '🔧',
    widthFt: 12,
    heightFt: 12,
    segments: (w, h) => [
      { start: { x: w * 0.1,  y: h * 0.1  }, end: { x: w * 0.9,  y: h * 0.1  } },
      { start: { x: w * 0.9,  y: h * 0.1  }, end: { x: w * 0.9,  y: h * 0.55 } },
      { start: { x: w * 0.9,  y: h * 0.55 }, end: { x: w * 0.55, y: h * 0.55 } },
      { start: { x: w * 0.55, y: h * 0.55 }, end: { x: w * 0.55, y: h * 0.9  } },
      { start: { x: w * 0.55, y: h * 0.9  }, end: { x: w * 0.1,  y: h * 0.9  } },
      { start: { x: w * 0.1,  y: h * 0.9  }, end: { x: w * 0.1,  y: h * 0.1  } },
    ],
  },
  {
    id: 'bedroom_small',
    label: 'Small Bedroom',
    icon: '🛏',
    widthFt: 10,
    heightFt: 12,
    segments: (w, h) => [
      { start: { x: w * 0.1, y: h * 0.1 }, end: { x: w * 0.9, y: h * 0.1 } },
      { start: { x: w * 0.9, y: h * 0.1 }, end: { x: w * 0.9, y: h * 0.9 } },
      { start: { x: w * 0.9, y: h * 0.9 }, end: { x: w * 0.1, y: h * 0.9 } },
      { start: { x: w * 0.1, y: h * 0.9 }, end: { x: w * 0.1, y: h * 0.1 } },
    ],
  },
  {
    id: 'bedroom_master',
    label: 'Master Bedroom',
    icon: '🏠',
    widthFt: 14,
    heightFt: 16,
    segments: (w, h) => [
      { start: { x: w * 0.1, y: h * 0.1 }, end: { x: w * 0.9, y: h * 0.1 } },
      { start: { x: w * 0.9, y: h * 0.1 }, end: { x: w * 0.9, y: h * 0.9 } },
      { start: { x: w * 0.9, y: h * 0.9 }, end: { x: w * 0.1, y: h * 0.9 } },
      { start: { x: w * 0.1, y: h * 0.9 }, end: { x: w * 0.1, y: h * 0.1 } },
    ],
  },
  {
    id: 'living_room',
    label: 'Living Room',
    icon: '🛋',
    widthFt: 16,
    heightFt: 20,
    segments: (w, h) => [
      { start: { x: w * 0.1, y: h * 0.1 }, end: { x: w * 0.9, y: h * 0.1 } },
      { start: { x: w * 0.9, y: h * 0.1 }, end: { x: w * 0.9, y: h * 0.9 } },
      { start: { x: w * 0.9, y: h * 0.9 }, end: { x: w * 0.1, y: h * 0.9 } },
      { start: { x: w * 0.1, y: h * 0.9 }, end: { x: w * 0.1, y: h * 0.1 } },
    ],
  },
  {
    id: 'basement_l',
    label: 'L-Shape Basement',
    icon: '🏗',
    widthFt: 20,
    heightFt: 24,
    segments: (w, h) => [
      { start: { x: w * 0.1,  y: h * 0.1  }, end: { x: w * 0.9,  y: h * 0.1  } },
      { start: { x: w * 0.9,  y: h * 0.1  }, end: { x: w * 0.9,  y: h * 0.55 } },
      { start: { x: w * 0.9,  y: h * 0.55 }, end: { x: w * 0.5,  y: h * 0.55 } },
      { start: { x: w * 0.5,  y: h * 0.55 }, end: { x: w * 0.5,  y: h * 0.9  } },
      { start: { x: w * 0.5,  y: h * 0.9  }, end: { x: w * 0.1,  y: h * 0.9  } },
      { start: { x: w * 0.1,  y: h * 0.9  }, end: { x: w * 0.1,  y: h * 0.1  } },
    ],
  },
];

export { TEMPLATES };

export default function RoomTemplates({ onApply }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
          open ? 'bg-violet-50 text-violet-700 border-violet-300' : 'border-border text-muted-foreground hover:border-foreground'
        }`}
      >
        <LayoutTemplate className="w-3.5 h-3.5" /> Templates
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-1 z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-3 w-72">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-700">Room Templates</span>
            <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-slate-500 mb-3">Click a template to load it onto the canvas. Clear the canvas first for best results.</p>
          <div className="grid grid-cols-2 gap-1.5">
            {TEMPLATES.map(t => (
              <button
                key={t.id}
                onClick={() => { onApply(t); setOpen(false); }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-slate-100 hover:border-violet-300 hover:bg-violet-50 text-left transition-all"
              >
                <span className="text-base leading-none">{t.icon}</span>
                <div>
                  <div className="text-xs font-medium text-slate-700 leading-tight">{t.label}</div>
                  <div className="text-[10px] text-slate-400">{t.widthFt}′ × {t.heightFt}′</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}