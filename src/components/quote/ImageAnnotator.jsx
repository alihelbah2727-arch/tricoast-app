import React, { useState, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { X, ArrowUp, Type, Highlighter, Pencil } from 'lucide-react';

export default function ImageAnnotator({ imageUrl, annotations, setAnnotations, onClose }) {
  const [selectedTool, setSelectedTool] = useState('arrow');
  const [text, setText] = useState('');
  const [color, setColor] = useState('#F26522');
  const containerRef = useRef(null);

  const addAnnotation = (type, x, y) => {
    if (type === 'text' && !text.trim()) return;
    const newAnnotation = {
      id: Date.now(),
      type,
      x,
      y,
      text: type === 'text' ? text : undefined,
      color,
    };
    setAnnotations([...annotations, newAnnotation]);
    if (type === 'text') setText('');
  };

  const removeAnnotation = (id) => {
    setAnnotations(annotations.filter(a => a.id !== id));
  };

  const handleCanvasClick = (e) => {
    if (!containerRef.current || !selectedTool) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    addAnnotation(selectedTool, x, y);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl max-w-4xl w-full mx-4 overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b">
          <h3 className="font-semibold text-lg flex items-center gap-2">
            <Pencil className="w-5 h-5 text-primary" /> Annotate Image
          </h3>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        
        <div className="flex">
          {/* Toolbar */}
          <div className="w-16 border-r p-2 space-y-2 bg-muted/30">
            <button
              className={`w-full p-2 rounded-lg flex flex-col items-center gap-1 text-xs transition-colors ${selectedTool === 'arrow' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
              onClick={() => setSelectedTool('arrow')}
              title="Add arrow"
            >
              <ArrowUp className="w-4 h-4" /> Arrow
            </button>
            <button
              className={`w-full p-2 rounded-lg flex flex-col items-center gap-1 text-xs transition-colors ${selectedTool === 'text' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
              onClick={() => setSelectedTool('text')}
              title="Add text label"
            >
              <Type className="w-4 h-4" /> Text
            </button>
            <button
              className={`w-full p-2 rounded-lg flex flex-col items-center gap-1 text-xs transition-colors ${selectedTool === 'highlight' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
              onClick={() => setSelectedTool('highlight')}
              title="Add highlight"
            >
              <Highlighter className="w-4 h-4" /> Highlight
            </button>
            
            <div className="pt-2 border-t">
              <label className="text-[10px] text-muted-foreground block mb-1">Color</label>
              <input type="color" value={color} onChange={e => setColor(e.target.value)} className="w-full h-8 cursor-pointer" />
            </div>
            
            {selectedTool === 'text' && (
              <div className="pt-2 border-t">
                <label className="text-[10px] text-muted-foreground block mb-1">Text</label>
                <input
                  type="text"
                  value={text}
                  onChange={e => setText(e.target.value)}
                  placeholder="Enter text..."
                  className="w-full text-xs px-2 py-1 border rounded"
                  onKeyDown={e => e.stopPropagation()}
                />
              </div>
            )}
          </div>
          
          {/* Canvas */}
          <div 
            ref={containerRef} 
            className="flex-1 p-4 bg-muted/20 relative cursor-crosshair"
            onClick={handleCanvasClick}
          >
            <img src={imageUrl} alt="Annotate" className="max-w-full max-h-[60vh] object-contain mx-auto" />
            
            {/* Render annotations */}
            {annotations.map(a => (
              <div
                key={a.id}
                className="absolute cursor-pointer group -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${a.x}%`, top: `${a.y}%`, color: a.color }}
                onClick={e => { e.stopPropagation(); removeAnnotation(a.id); }}
              >
                {a.type === 'arrow' && (
                  <ArrowUp className="w-6 h-6 transform -rotate-45" />
                )}
                {a.type === 'text' && (
                  <span className="text-sm font-medium bg-white/90 px-2 py-1 rounded shadow whitespace-nowrap">{a.text}</span>
                )}
                {a.type === 'highlight' && (
                  <div className="w-8 h-8 rounded-full opacity-40" style={{ backgroundColor: a.color }} />
                )}
                <button className="absolute -top-2 -right-2 w-4 h-4 bg-red-500 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px]">
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
        
        <div className="p-4 border-t flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    </div>
  );
}