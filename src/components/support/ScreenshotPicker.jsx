import React, { useEffect, useMemo, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { ImagePlus, Paperclip, X } from 'lucide-react';

const isImage = (file) => String(file?.type || '').startsWith('image/');

/**
 * Multi-file screenshot picker used when submitting a support ticket.
 * Shows a thumbnail (or file chip) for every selected file with a remove control.
 */
export default function ScreenshotPicker({ files = [], onChange, disabled = false, max = 10 }) {
  const inputRef = useRef(null);

  const previews = useMemo(
    () => files.map((file) => ({ file, url: isImage(file) ? URL.createObjectURL(file) : null })),
    [files]
  );

  // Release the object URLs when the selection changes or the picker unmounts.
  useEffect(() => () => previews.forEach((p) => p.url && URL.revokeObjectURL(p.url)), [previews]);

  const handleSelect = (e) => {
    const picked = Array.from(e.target.files || []);
    if (picked.length) onChange([...files, ...picked].slice(0, max));
    e.target.value = '';
  };

  const removeAt = (index) => onChange(files.filter((_, i) => i !== index));

  return (
    <div className="space-y-2">
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {previews.map(({ file, url }, index) => (
            <div key={`${file.name}-${index}`} className="relative group">
              {url ? (
                <img
                  src={url}
                  alt={file.name}
                  className="w-20 h-20 object-cover rounded-lg border"
                />
              ) : (
                <div className="w-20 h-20 flex flex-col items-center justify-center gap-1 rounded-lg border bg-muted/50 px-1 text-center">
                  <Paperclip className="w-4 h-4 text-muted-foreground" />
                  <span className="text-[10px] text-muted-foreground truncate w-full">{file.name}</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => removeAt(index)}
                disabled={disabled}
                title={`Remove ${file.name}`}
                className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-foreground text-background flex items-center justify-center shadow-sm hover:bg-destructive disabled:opacity-50"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          multiple
          onChange={handleSelect}
          className="hidden"
          accept="image/*,.pdf,.doc,.docx,.txt,.csv,.xlsx"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || files.length >= max}
          className="gap-1"
        >
          <ImagePlus className="w-4 h-4" />
          Add screenshots
        </Button>
        <span className="text-xs text-muted-foreground">
          {files.length}/{max} attached
        </span>
      </div>
    </div>
  );
}