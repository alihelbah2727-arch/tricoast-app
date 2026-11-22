import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const SETTING_KEY = 'email_undo_delay_seconds';
const DEFAULT_SECONDS = 45;
const OPTIONS = [30, 35, 40, 45, 50, 55, 60];

/** Admin control for how long the Undo Send window stays open (30-60 seconds). */
export default function UndoWindowSetting() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [seconds, setSeconds] = useState(DEFAULT_SECONDS);
  const [saving, setSaving] = useState(false);

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    if (!isAdmin) return;
    (async () => {
      try {
        const rows = await base44.entities.AppSettings.filter({ key: SETTING_KEY });
        const stored = Number(rows?.[0]?.value);
        if (stored) setSeconds(stored);
      } catch (_) {
        /* fall back to the default window */
      }
    })();
  }, [isAdmin]);

  if (!isAdmin) return null;

  const save = async (value) => {
    const next = Number(value);
    setSeconds(next);
    setSaving(true);
    try {
      const rows = await base44.entities.AppSettings.filter({ key: SETTING_KEY });
      if (rows?.[0]?.id) await base44.entities.AppSettings.update(rows[0].id, { value: String(next) });
      else await base44.entities.AppSettings.create({ key: SETTING_KEY, value: String(next) });
      toast({ title: `Undo Send window set to ${next} seconds` });
    } catch (e) {
      toast({ title: 'Could not save the undo window', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <Timer className="w-3.5 h-3.5" />
      <span className="font-medium">Undo Send window</span>
      <Select value={String(seconds)} onValueChange={save} disabled={saving}>
        <SelectTrigger className="h-8 w-[4.5rem]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {OPTIONS.map((s) => (
            <SelectItem key={s} value={String(s)}>{s}s</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}