import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Trash2, Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

const SETTING_KEY = 'ism_email_recipients';

export default function IsmRecipientsSettings() {
  const queryClient = useQueryClient();
  const [emails, setEmails] = useState([]);
  const [newEmail, setNewEmail] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ['appSettings', SETTING_KEY],
    queryFn: () => base44.entities.AppSettings.filter({ key: SETTING_KEY }),
  });

  useEffect(() => {
    if (settings.length > 0) {
      try { setEmails(JSON.parse(settings[0].value)); } catch { setEmails([]); }
    }
  }, [settings]);

  const addEmail = () => {
    const trimmed = newEmail.trim().toLowerCase();
    if (!trimmed || emails.includes(trimmed)) return;
    setEmails(prev => [...prev, trimmed]);
    setNewEmail('');
  };

  const save = async () => {
    setSaving(true);
    try {
      const value = JSON.stringify(emails);
      if (settings.length > 0) {
        await base44.entities.AppSettings.update(settings[0].id, { value });
      } else {
        await base44.entities.AppSettings.create({ key: SETTING_KEY, value });
      }
      queryClient.invalidateQueries({ queryKey: ['appSettings', SETTING_KEY] });
      toast.success('ISM recipients saved');
    } catch (e) {
      toast.error('Failed to save: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6">
      <h2 className="text-sm font-semibold text-foreground mb-1">ISM Email Recipients</h2>
      <p className="text-xs text-muted-foreground mb-5">
        These external email addresses will receive the weekly job starts summary when "Send Email to ISM" is triggered.
      </p>

      {isLoading ? (
        <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          <div className="space-y-2 mb-4">
            {emails.length === 0 && (
              <p className="text-sm text-muted-foreground italic">No recipients configured yet.</p>
            )}
            {emails.map((email, i) => (
              <div key={i} className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                <span className="flex-1 text-sm font-mono">{email}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => setEmails(prev => prev.filter((_, idx) => idx !== i))}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
          </div>

          <div className="flex gap-2 mb-5">
            <Input
              type="email"
              placeholder="name@example.com"
              value={newEmail}
              onChange={e => setNewEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addEmail()}
            />
            <Button variant="outline" onClick={addEmail} disabled={!newEmail.trim()} className="gap-1.5 shrink-0">
              <Plus className="w-4 h-4" /> Add
            </Button>
          </div>

          <Button onClick={save} disabled={saving} className="gap-2 w-full">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Recipients'}
          </Button>
        </>
      )}
    </Card>
  );
}