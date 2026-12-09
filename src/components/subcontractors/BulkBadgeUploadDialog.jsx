import React, { useState, useMemo, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Upload, X, Check, AlertTriangle, Loader2, BadgeCheck, Image as ImageIcon, FileText } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

// Normalize a name for filename→installer matching
function normalizeName(s) {
  return String(s || '')
    .replace(/\.[^.]+$/, '') // strip extension
    .replace(/[_\-.]+/g, ' ') // separators → spaces
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export default function BulkBadgeUploadDialog({ open, onClose, subcontractor, installers = [], updateMutation, onSaved }) {
  const [rows, setRows] = useState([]); // { file, previewUrl, installerId }
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const inputRef = useRef(null);

  // Build a lowercase-name → installer map for auto-matching
  const installerByName = useMemo(() => {
    const map = new Map();
    installers.forEach(inst => {
      if (inst.name) map.set(normalizeName(inst.name), inst);
    });
    return map;
  }, [installers]);

  // Stable key for an installer (entity id, falling back to name for embedded ones)
  const keyFor = (inst) => inst.id || inst.name;

  const addFiles = (fileList) => {
    const additions = Array.from(fileList)
      .filter(f => /\.(jpg|jpeg|png|webp|pdf)$/i.test(f.name))
      .map(file => {
        const installer = installerByName.get(normalizeName(file.name));
        return {
          file,
          previewUrl: URL.createObjectURL(file),
          installerId: installer ? keyFor(installer) : '',
          autoMatched: !!installer,
        };
      });
    if (additions.length === 0) {
      toast.error('Please select JPEG/PNG image or PDF files only');
      return;
    }
    setRows(prev => [...prev, ...additions]);
  };

  const removeRow = (idx) => {
    setRows(prev => {
      const next = [...prev];
      URL.revokeObjectURL(next[idx].previewUrl);
      next.splice(idx, 1);
      return next;
    });
  };

  const setRowInstaller = (idx, installerId) => {
    setRows(prev => prev.map((r, i) => i === idx ? { ...r, installerId } : r));
  };

  const matchedCount = rows.filter(r => r.installerId).length;
  const unmatchedCount = rows.length - matchedCount;

  const handleSave = async () => {
    const toSave = rows.filter(r => r.installerId);
    if (toSave.length === 0) {
      toast.error('Assign each file to an installer first');
      return;
    }
    setSaving(true);
    setProgress(0);
    let success = 0;
    let skipped = 0;
    const embeddedUpdates = []; // { name, patch }

    for (let i = 0; i < toSave.length; i++) {
      const row = toSave[i];
      try {
        const { file_url } = await base44.integrations.Core.UploadFile({ file: row.file });
        const inst = installers.find(x => keyFor(x) === row.installerId);
        if (!inst) { skipped++; setProgress(i + 1); continue; }

        // Build badge array: update first existing entry, or create one
        let badges = Array.isArray(inst.home_depot_badges) ? [...inst.home_depot_badges] : [];
        if (badges.length > 0) {
          badges[0] = {
            ...badges[0],
            document_url: file_url,
            document_name: row.file.name,
            installer_name: badges[0].installer_name || inst.name,
          };
        } else {
          const flatExpiry = inst.home_depot_badge_expiry || '';
          const flatUrl = inst.home_depot_badge_document_url || '';
          if (flatUrl || flatExpiry) {
            badges = [{
              installer_name: inst.name,
              badge_number: '',
              expiry_date: flatExpiry,
              print_status: '',
              document_url: file_url,
              document_name: row.file.name,
            }];
          } else {
            badges = [{
              installer_name: inst.name,
              badge_number: '',
              expiry_date: '',
              print_status: '',
              document_url: file_url,
              document_name: row.file.name,
            }];
          }
        }

        const update = {
          home_depot_badges: badges,
          home_depot_badge_document_url: file_url,
          home_depot_badge_document_name: row.file.name,
        };
        if (badges[0]?.expiry_date) update.home_depot_badge_expiry = badges[0].expiry_date;

        if (inst.id) {
          await base44.entities.Installer.update(inst.id, update);
        } else {
          // Embedded installer — patch into subcontractor's installers array later
          embeddedUpdates.push({ name: inst.name, patch: update });
        }
        success++;
      } catch (err) {
        console.error('Badge upload failed', err);
        skipped++;
      }
      setProgress(i + 1);
    }

    // Apply embedded installer patches in a single subcontractor update
    if (embeddedUpdates.length > 0 && subcontractor?.id) {
      try {
        const patchByName = new Map(embeddedUpdates.map(e => [e.name, e.patch]));
        // Only installers without their own record belong in the company's embedded list; a
        // full installer record saved here would lose the fields the company list has no room for.
        const embeddedInstallers = (subcontractor.installers || []).filter(inst => !inst.id).map(inst => {
          const patch = patchByName.get(inst.name);
          return patch ? { ...inst, ...patch } : inst;
        });
        await new Promise((res, rej) => {
          updateMutation.mutate({ installers: embeddedInstallers }, { onSuccess: res, onError: rej });
        });
      } catch (err) {
        console.error('Embedded badge update failed', err);
      }
    }

    setSaving(false);
    if (success > 0) toast.success(`${success} badge file(s) attached`);
    if (skipped > 0) toast.error(`${skipped} file(s) could not be saved`);
    onSaved?.();
    // Clean up preview URLs
    setRows(prev => { prev.forEach(r => URL.revokeObjectURL(r.previewUrl)); return []; });
    onClose();
  };

  const handleClose = () => {
    if (saving) return;
    setRows(prev => { prev.forEach(r => URL.revokeObjectURL(r.previewUrl)); return []; });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BadgeCheck className="w-4 h-4 text-primary" />
            Bulk Upload Badge Files
          </DialogTitle>
          <p className="text-sm text-muted-foreground">
            Select JPEG/PNG badge images or PDF files. Each file is auto-matched to an installer by filename (e.g. <span className="font-medium">John Smith.pdf</span> → John Smith). Unmatched files can be assigned manually.
          </p>
        </DialogHeader>

        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => inputRef.current?.click()}>
            <Upload className="w-3.5 h-3.5" /> Select Files
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }}
          />
          {rows.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {matchedCount} matched · {unmatchedCount > 0 && <span className="text-amber-600 font-medium">{unmatchedCount} unmatched · </span>}
              {rows.length} total
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[120px] max-h-[52vh]">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <ImageIcon className="w-10 h-10 text-muted-foreground/30 mb-2" />
              <p className="text-sm text-muted-foreground">No files selected yet. Click "Select Files" above.</p>
            </div>
          ) : (
            rows.map((row, idx) => {
              const inst = installers.find(i => keyFor(i) === row.installerId);
              const matched = !!row.installerId;
              const wasAuto = row.autoMatched && matched;
              return (
                <div key={idx} className={`flex items-start gap-3 p-2.5 rounded-lg border ${matched ? 'border-emerald-200 bg-emerald-50/40' : 'border-amber-200 bg-amber-50/40'}`}>
                  {/\.pdf$/i.test(row.file.name) ? (
                    <div className="w-14 h-14 rounded border bg-red-50 flex flex-col items-center justify-center shrink-0 text-red-600">
                      <FileText className="w-6 h-6" />
                      <span className="text-[9px] font-bold">PDF</span>
                    </div>
                  ) : (
                    <img src={row.previewUrl} alt={row.file.name} className="w-14 h-14 object-cover rounded border bg-muted shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{row.file.name}</p>
                    <div className="mt-1.5">
                      {wasAuto ? (
                        <div className="flex items-center gap-1.5 text-xs text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          <span className="font-medium">{inst.name}</span>
                          <span className="text-muted-foreground">(auto-matched)</span>
                          <button onClick={() => setRowInstaller(idx, '')} className="ml-1 text-primary hover:underline">change</button>
                        </div>
                      ) : matched ? (
                        <div className="flex items-center gap-1.5 text-xs text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          <span className="font-medium">{inst.name}</span>
                          <button onClick={() => setRowInstaller(idx, '')} className="ml-1 text-primary hover:underline">change</button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                          <Select value={row.installerId} onValueChange={(v) => setRowInstaller(idx, v)}>
                            <SelectTrigger className="h-8 w-full max-w-xs text-xs"><SelectValue placeholder="Assign installer…" /></SelectTrigger>
                            <SelectContent>
                              {installers.map(i => (
                                <SelectItem key={keyFor(i)} value={keyFor(i)}>{i.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>
                  </div>
                  <button onClick={() => removeRow(idx)} className="text-muted-foreground hover:text-destructive p-1 shrink-0">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {saving && (
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${rows.length ? (progress / rows.filter(r => r.installerId).length) * 100 : 0}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">Uploading & attaching… {progress} / {rows.filter(r => r.installerId).length}</p>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={handleClose} disabled={saving}>Cancel</Button>
          <Button size="sm" className="gap-1.5" onClick={handleSave} disabled={saving || matchedCount === 0}>
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            {saving ? 'Saving…' : `Attach ${matchedCount} Badge${matchedCount === 1 ? '' : 's'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}