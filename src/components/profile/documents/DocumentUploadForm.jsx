import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Upload, Loader2 } from 'lucide-react';
import { DOCUMENT_CATEGORIES } from '@/lib/documentCategories';

export default function DocumentUploadForm({ folderName, onUpload }) {
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(DOCUMENT_CATEGORIES[0]);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async () => {
    setUploading(true);
    try {
      const ok = await onUpload({ file, title, description, category });
      if (ok) {
        setFile(null);
        setTitle('');
        setDescription('');
        setCategory(DOCUMENT_CATEGORIES[0]);
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mt-4 pt-4 border-t space-y-3">
      <p className="text-xs text-muted-foreground">
        Uploading into <span className="font-medium text-foreground">{folderName}</span>
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Title</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 2026 Price Book" />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Category (metadata)</Label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {DOCUMENT_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div>
        <Label className="text-xs text-muted-foreground mb-1.5 block">Note for consultants (optional)</Label>
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="What this document is for…" />
      </div>
      <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-muted-foreground/30 rounded-lg p-5 cursor-pointer hover:bg-muted/40">
        <Upload className="w-5 h-5 text-muted-foreground" />
        <span className="text-xs text-muted-foreground text-center">
          {file ? file.name : 'Click to choose a file (PDF, Word, Excel, image)'}
        </span>
        <input type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
      </label>
      <Button onClick={handleUpload} disabled={uploading} className="gap-2">
        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
        {uploading ? 'Uploading…' : 'Upload Document'}
      </Button>
    </div>
  );
}