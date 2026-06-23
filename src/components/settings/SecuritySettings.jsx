import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, Save, AlertCircle, Unlock, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';

export default function SecuritySettings() {
  const queryClient = useQueryClient();
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [error, setError] = useState('');
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [lockoutDuration, setLockoutDuration] = useState(15);

  const { data: passcodes = [] } = useQuery({
    queryKey: ['appPasscode'],
    queryFn: () => base44.entities.AppPasscode.filter({}),
  });

  useEffect(() => {
    if (passcodes.length > 0) {
      setPasscode(passcodes[0].passcode || '');
      setMaxAttempts(passcodes[0].max_attempts || 3);
      setLockoutDuration(passcodes[0].lockout_duration_minutes || 15);
    }
  }, [passcodes]);

  const saveMutation = useMutation({
    mutationFn: async ({ newPasscode, newMaxAttempts, newLockoutDuration }) => {
      const user = await base44.auth.me();
      const updateData = {
        max_attempts: newMaxAttempts,
        lockout_duration_minutes: newLockoutDuration,
      };
      if (passcodes.length > 0) {
        if (newPasscode) {
          updateData.passcode = newPasscode;
        }
        return base44.entities.AppPasscode.update(passcodes[0].id, updateData);
      } else {
        return base44.entities.AppPasscode.create({
          passcode: newPasscode,
          created_by_email: user.email,
          max_attempts: newMaxAttempts,
          lockout_duration_minutes: newLockoutDuration,
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appPasscode'] });
      setPasscode('');
      setConfirmPasscode('');
      toast.success('Security settings updated successfully');
    },
    onError: (err) => {
      console.error('Failed to save passcode:', err);
      toast.error('Failed to update security settings');
    },
  });

  const unlockMutation = useMutation({
    mutationFn: async () => {
      if (passcodes.length === 0) return;
      return base44.entities.AppPasscode.update(passcodes[0].id, {
        failed_attempts: 0,
        locked_until: null,
        locked_user_email: null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appPasscode'] });
      toast.success('User lockout cleared successfully');
    },
    onError: (err) => {
      console.error('Failed to unlock:', err);
      toast.error('Failed to clear lockout');
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');

    if (passcode && passcode.length < 4) {
      setError('Passcode must be at least 4 characters');
      return;
    }

    if (passcode && passcode !== confirmPasscode) {
      setError('Passcodes do not match');
      return;
    }

    saveMutation.mutate({
      newPasscode: passcode,
      newMaxAttempts: maxAttempts,
      newLockoutDuration: lockoutDuration,
    });
  };

  return (
    <Card className="p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 rounded-lg bg-primary/10">
          <Lock className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Passcode Verification</h2>
          <p className="text-sm text-muted-foreground">
            Set a secondary passcode required after login
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
        <div className="space-y-2">
          <Label htmlFor="passcode">Passcode</Label>
          <Input
            id="passcode"
            type={showPasscode ? 'text' : 'password'}
            placeholder="Enter passcode"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            autoComplete="off"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirmPasscode">Confirm Passcode</Label>
          <Input
            id="confirmPasscode"
            type={showPasscode ? 'text' : 'password'}
            placeholder="Confirm passcode"
            value={confirmPasscode}
            onChange={(e) => setConfirmPasscode(e.target.value)}
            autoComplete="off"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="showPasscode"
            checked={showPasscode}
            onChange={(e) => setShowPasscode(e.target.checked)}
            className="rounded border-gray-300"
          />
          <Label htmlFor="showPasscode" className="text-sm font-normal cursor-pointer">
            Show passcode
          </Label>
        </div>

        <div className="pt-4 border-t">
          <h3 className="text-sm font-semibold mb-3">Lockout Settings</h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="maxAttempts">Max Failed Attempts</Label>
              <Input
                id="maxAttempts"
                type="number"
                min="1"
                max="10"
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(parseInt(e.target.value) || 3)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lockoutDuration">Lockout Duration (minutes)</Label>
              <Input
                id="lockoutDuration"
                type="number"
                min="1"
                max="120"
                value={lockoutDuration}
                onChange={(e) => setLockoutDuration(parseInt(e.target.value) || 15)}
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        <Button
          type="submit"
          disabled={saveMutation.isPending}
          className="gap-2"
        >
          <Save className="w-4 h-4" />
          {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
        </Button>
      </form>

      {passcodes.length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Current Status</h3>
            <div className="flex gap-2">
              <Link to="/security-logs">
                <Button variant="outline" size="sm" className="gap-2">
                  <FileText className="w-4 h-4" />
                  View Activity Logs
                </Button>
              </Link>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => unlockMutation.mutate()}
                disabled={unlockMutation.isPending}
                className="gap-2"
              >
                <Unlock className="w-4 h-4" />
                {unlockMutation.isPending ? 'Clearing...' : 'Clear Lockout'}
              </Button>
            </div>
          </div>
          
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className="text-muted-foreground">Failed Attempts:</span>{' '}
                <span className="font-medium">{passcodes[0].failed_attempts || 0} / {maxAttempts}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Lockout Status:</span>{' '}
                <span className={`font-medium ${passcodes[0].locked_until ? 'text-destructive' : 'text-emerald-600'}`}>
                  {passcodes[0].locked_until ? 'Locked' : 'Active'}
                </span>
              </div>
            </div>
            {passcodes[0].locked_user_email && (
              <div className="p-3 bg-destructive/10 rounded-lg border border-destructive/20">
                <span className="text-muted-foreground">Locked User:</span>{' '}
                <span className="font-medium text-destructive">{passcodes[0].locked_user_email}</span>
              </div>
            )}
          </div>

          <div className="pt-6 border-t">
            <p className="text-xs text-muted-foreground">
              <strong>Note:</strong> All users must enter this passcode after logging in. After {maxAttempts} failed attempts, access is locked for {lockoutDuration} minutes.
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}