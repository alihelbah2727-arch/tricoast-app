import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Mail, Plus, Trash2, Save } from 'lucide-react';
import { toast } from 'sonner';

const SETTING_KEY = 'notification_cc_emails';

export default function NotificationCCSettings() {
  const queryClient = useQueryClient();
  const [emails, setEmails] = useState([]);
  const [newEmail, setNewEmail] = useState('');
  const [dirty, setDirty] = useState(false);

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ['notificationCC'],
    queryFn: () => base44.entities.AppSettings.filter({ key: SETTING_KEY }),
  });

  useEffect(() => {
    if (isLoading) return;
    if (settings.length > 0) {
      try { setEmails(JSON.parse(settings[0].value)); } catch { setEmails([]); }
    }
    setDirty(false);
  }, [settings, isLoading]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const value = JSON.stringify(emails);
      if (settings.length > 0) {
        return base44.entities.AppSettings.update(settings[0].id, { value });
      }
      return base44.entities.AppSettings.create({ key: SETTING_KEY, value });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notificationCC'] });
      toast.success('CC recipients saved');
      setDirty(false);
    },
    onError: () => toast.error('Failed to save CC recipients'),
  });

  const addEmail = () => {
    const trimmed = newEmail.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@') || emails.includes(trimmed)) return;
    setEmails(prev => [...prev, trimmed]);
    setNewEmail('');
    setDirty(true);
  };

  const removeEmail = (email) => {
    setEmails(prev => prev.filter(e => e !== email));
    setDirty(true);
  };

  return (
    <Card className="p-4">
      <div className="flex items-center gap-3 mb-3">
        <div className="p-1.5 rounded-lg bg-primary/10">
          <Mail className="w-3.5 h-3.5 text-primary" />
        </div>
        <div>
          <h2 className="text-sm font-semibold">Global Notification CC</h2>
          <p className="text-xs text-muted-foreground">These addresses receive a copy of every system notification email.</p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-6">
          <div className="w-5 h-5 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : (
        <>
          <div className="space-y-2 mb-3">
            {emails.length === 0 && (
              <p className="text-xs text-muted-foreground italic">No CC recipients configured.</p>
            )}
            {emails.map(email => (
              <div key={email} className="flex items-center justify-between px-3 py-2 bg-muted/50 rounded-lg">
                <span className="text-sm">{email}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => removeEmail(email)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
          </div>

          <div className="flex gap-2 mb-3">
            <Input
              placeholder="email@example.com"
              value={newEmail}
              onChange={e => setNewEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addEmail()}
              className="text-sm"
            />
            <Button variant="outline" size="sm" onClick={addEmail} disabled={!newEmail.trim()} className="gap-1.5 shrink-0">
              <Plus className="w-4 h-4" /> Add
            </Button>
          </div>

          <Button
            size="sm"
            onClick={() => saveMutation.mutate()}
            disabled={!dirty || saveMutation.isPending}
            className="gap-1.5 w-full"
          >
            <Save className="w-3.5 h-3.5" />
            {saveMutation.isPending ? 'Saving…' : 'Save CC Recipients'}
          </Button>
        </>
      )}
    </Card>
  );
}