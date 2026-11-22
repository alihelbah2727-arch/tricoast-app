import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Trash2, Save } from 'lucide-react';
import { toast } from 'sonner';

const SETTING_KEY = 'payment_notification_emails';

export default function PaymentNotificationSettings() {
  const [emails, setEmails] = useState([]);
  const [newEmail, setNewEmail] = useState('');
  const queryClient = useQueryClient();

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ['appSettings', SETTING_KEY],
    queryFn: () => base44.entities.AppSettings.filter({ key: SETTING_KEY }),
  });

  useEffect(() => {
    if (settings.length > 0) {
      try { setEmails(JSON.parse(settings[0].value)); } catch { setEmails([]); }
    }
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: async (updatedEmails) => {
      const value = JSON.stringify(updatedEmails);
      if (settings.length > 0) {
        return base44.entities.AppSettings.update(settings[0].id, { value });
      } else {
        return base44.entities.AppSettings.create({ key: SETTING_KEY, value });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appSettings', SETTING_KEY] });
      toast.success('Notification emails saved');
    },
  });

  const handleAdd = () => {
    const trimmed = newEmail.trim().toLowerCase();
    if (!trimmed || emails.includes(trimmed)) return;
    setEmails(prev => [...prev, trimmed]);
    setNewEmail('');
  };

  return (
    <Card className="p-6 mt-4">
      <h2 className="text-sm font-semibold text-foreground mb-1">Payment Notification Recipients</h2>
      <p className="text-xs text-muted-foreground mb-5">
        These emails (e.g. Home Depot executives) will be CC'd when a first payment is verified, alongside the customer.
      </p>

      {isLoading ? (
        <div className="flex justify-center py-6">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : (
        <>
          <div className="space-y-2 mb-4">
            {emails.length === 0 && (
              <p className="text-xs text-muted-foreground italic">No additional recipients added yet.</p>
            )}
            {emails.map((email, i) => (
              <div key={i} className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                <span className="flex-1 text-sm">{email}</span>
                <Button
                  variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => setEmails(prev => prev.filter((_, idx) => idx !== i))}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
          </div>
          <div className="flex gap-2 mb-6">
            <Input
              type="email"
              placeholder="executive@homedepot.ca"
              value={newEmail}
              onChange={e => setNewEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAdd()}
            />
            <Button variant="outline" onClick={handleAdd} disabled={!newEmail.trim()} className="gap-1.5 shrink-0">
              <Plus className="w-4 h-4" /> Add
            </Button>
          </div>
          <Button onClick={() => saveMutation.mutate(emails)} disabled={saveMutation.isPending} className="gap-2 w-full">
            <Save className="w-4 h-4" />
            {saveMutation.isPending ? 'Saving...' : 'Save Changes'}
          </Button>
        </>
      )}
    </Card>
  );
}