import { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Upload, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { parseTemplateFileText, normalizeTemplateRecord } from '@/lib/quoteTemplateFiles';

export default function TemplateUploadPanel({ renovationType, onImported }) {
  const { user } = useAuth();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [results, setResults] = useState([]);

  const importFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0 || busy) return;
    setBusy(true);
    const outcome = [];
    const importedRecords = [];
    let total = 0;

    for (const file of files) {
      try {
        const raws = parseTemplateFileText(await file.text());
        const added = [];
        const errors = [];
        for (const raw of raws) {
          const normalized = normalizeTemplateRecord(raw, { fallbackRenovationType: renovationType });
          if (!normalized.ok) {
            errors.push(normalized.error);
            continue;
          }
          const created = await base44.entities.QuoteTemplate.create({
            ...normalized.template,
            created_by_email: user?.email,
          });
          added.push(created || { ...normalized.template, created_by_email: user?.email });
        }
        total += added.length;
        importedRecords.push(...added);
        if (added.length === 0) {
          outcome.push({ file: file.name, status: 'error', message: errors[0] || 'No templates found' });
        } else if (errors.length > 0) {
          outcome.push({ file: file.name, status: 'partial', message: `${added.length} added · ${errors[0]}` });
        } else {
          outcome.push({ file: file.name, status: 'ok', message: added.length > 1 ? `${added.length} templates added` : 'Added' });
        }
      } catch (error) {
        outcome.push({ file: file.name, status: 'error', message: error.message || 'Could not read file' });
      }
    }

    setResults(outcome);
    setBusy(false);
    if (total > 0) {
      toast.success(`${total} template${total === 1 ? '' : 's'} uploaded`);
      onImported?.(importedRecords);
    } else {
      toast.error('No templates were uploaded');
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        multiple
        className="hidden"
        onChange={(e) => {
          importFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); importFiles(e.dataTransfer.files); }}
        className={cn(
          'rounded-lg border border-dashed px-3 py-3 text-center transition-colors',
          dragging ? 'border-primary bg-primary/5' : 'border-border bg-muted/30'
        )}
      >
        {busy ? (
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Uploading templates…
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 text-sm">
            <span className="text-muted-foreground">Drop template files here, or</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-xs"
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="w-3.5 h-3.5" /> Choose files
            </Button>
            <span className="text-xs text-muted-foreground">.json · select several at once</span>
          </div>
        )}
      </div>

      {results.length > 0 && (
        <div className="space-y-1">
          {results.map((result, index) => (
            <div
              key={`${result.file}-${index}`}
              className={cn(
                'flex items-start gap-2 rounded-md border px-2 py-1.5 text-xs',
                result.status === 'error'
                  ? 'border-destructive/30 bg-destructive/5 text-destructive'
                  : result.status === 'partial'
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-800'
              )}
            >
              {result.status === 'error'
                ? <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                : <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
              <span className="truncate font-medium">{result.file}</span>
              <span className="ml-auto text-right">{result.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}