import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, Save, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

export default function SecuritySettings() {
  const queryClient = useQueryClient();
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [error, setError] = useState('');

  const { data: passcodes = [] } = useQuery({
    queryKey: ['appPasscode'],
    queryFn: () => base44.entities.AppPasscode.filter({}),
  });

  useEffect(() => {
    if (passcodes.length > 0) {
      setPasscode(passcodes[0].passcode || '');
    }
  }, [passcodes]);

  const saveMutation = useMutation({
    mutationFn: async (newPasscode) => {
      const user = await base44.auth.me();
      if (passcodes.length > 0) {
        return base44.entities.AppPasscode.update(passcodes[0].id, {
          passcode: newPasscode,
          updated_by_email: user.email,
          updated_date: new Date().toISOString(),
        });
      } else {
        return base44.entities.AppPasscode.create({
          passcode: newPasscode,
          created_by_email: user.email,
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appPasscode'] });
      setPasscode('');
      setConfirmPasscode('');
      toast.success('Passcode updated successfully');
    },
    onError: (err) => {
      console.error('Failed to save passcode:', err);
      toast.error('Failed to update passcode');
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');

    if (!passcode) {
      setError('Passcode is required');
      return;
    }

    if (passcode.length < 4) {
      setError('Passcode must be at least 4 characters');
      return;
    }

    if (passcode !== confirmPasscode) {
      setError('Passcodes do not match');
      return;
    }

    saveMutation.mutate(passcode);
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

        {error && (
          <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        <Button
          type="submit"
          disabled={saveMutation.isPending || !passcode || !confirmPasscode}
          className="gap-2"
        >
          <Save className="w-4 h-4" />
          {saveMutation.isPending ? 'Saving...' : 'Save Passcode'}
        </Button>
      </form>

      {passcodes.length > 0 && (
        <div className="mt-6 pt-6 border-t">
          <p className="text-xs text-muted-foreground">
            <strong>Note:</strong> All users must enter this passcode after logging in to access the application.
          </p>
        </div>
      )}
    </Card>
  );
}