import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { KeyRound, Save, Trash2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';

// Admin-managed custom PIN that gates the Security tab in Settings.
// Hash is stored as base64 in the admin-only SecuritySettings entity under
// setting_key = 'security_tab_pin'. When no record exists, the Security tab
// is open; setting it puts the gate into effect on the next visit.
const SETTING_KEY = 'security_tab_pin';

export default function SecurityTabPinCard({ onPinSet }) {
  const queryClient = useQueryClient();
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: settings = [] } = useQuery({
    queryKey: ['securitySettings', SETTING_KEY],
    queryFn: () => base44.entities.SecuritySettings.filter({ setting_key: SETTING_KEY }),
  });

  const record = settings[0];
  const hasPin = !!record?.setting_value;

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    if (!pin || pin.length < 4) { setError('PIN must be at least 4 characters'); return; }
    if (pin !== confirmPin) { setError('PINs do not match'); return; }
    setSaving(true);
    try {
      const user = await base44.auth.me();
      const pinHash = btoa(pin);
      if (record) {
        await base44.entities.SecuritySettings.update(record.id, {
          setting_value: pinHash,
          last_updated_by_email: user?.email,
        });
      } else {
        await base44.entities.SecuritySettings.create({
          setting_key: SETTING_KEY,
          setting_value: pinHash,
          description: 'Custom PIN required to open the Security tab in Settings',
          last_updated_by_email: user?.email,
        });
      }
      queryClient.invalidateQueries({ queryKey: ['securitySettings', SETTING_KEY] });
      setPin(''); setConfirmPin('');
      toast.success(hasPin ? 'Security tab PIN updated' : 'Security tab PIN set');
      // Stay unlocked for this session after setting/changing the PIN.
      onPinSet?.();
    } catch (err) {
      setError(err?.message || 'Failed to save PIN');
      toast.error('Failed to save PIN');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!record) return;
    if (!confirm('Remove the Security tab PIN? The tab will be accessible without a PIN.')) return;
    setSaving(true);
    try {
      await base44.entities.SecuritySettings.delete(record.id);
      queryClient.invalidateQueries({ queryKey: ['securitySettings', SETTING_KEY] });
      toast.success('Security tab PIN removed');
    } catch (err) {
      toast.error('Failed to remove PIN');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="p-2 rounded-lg bg-primary/10">
          <KeyRound className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Security Tab PIN</h2>
          <p className="text-sm text-muted-foreground">
            A custom PIN that anyone must enter before opening the Security tab.
            {hasPin ? ' A PIN is currently set.' : ' No PIN is set — the tab is open.'}
          </p>
        </div>
      </div>
      <form onSubmit={handleSave} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="sec-tab-pin">{hasPin ? 'New PIN' : 'PIN'}</Label>
            <div className="relative">
              <Input
                id="sec-tab-pin"
                type={showPin ? 'text' : 'password'}
                placeholder="Min 4 characters"
                value={pin}
                onChange={e => setPin(e.target.value)}
                autoComplete="off"
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPin(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="sec-tab-pin-confirm">Confirm PIN</Label>
            <Input
              id="sec-tab-pin-confirm"
              type={showPin ? 'text' : 'password'}
              placeholder="Confirm PIN"
              value={confirmPin}
              onChange={e => setConfirmPin(e.target.value)}
              autoComplete="off"
            />
          </div>
        </div>
        {error && (
          <p className="text-sm text-destructive flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving || !pin || !confirmPin} className="gap-2">
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : hasPin ? 'Update PIN' : 'Set PIN'}
          </Button>
          {hasPin && (
            <Button
              type="button"
              variant="outline"
              onClick={handleRemove}
              disabled={saving}
              className="gap-2 text-destructive hover:text-destructive"
            >
              <Trash2 className="w-4 h-4" />
              Remove PIN
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}