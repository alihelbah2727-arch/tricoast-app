import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Lock, AlertCircle } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

export default function PasscodeGate() {
  const navigate = useNavigate();
  const { user, setIsPasscodeVerified } = useAuth();
  const { toast } = useToast();
  const [passcode, setPasscode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const passcodes = await base44.entities.AppPasscode.filter({});
      const storedPasscode = passcodes.length > 0 ? passcodes[0].passcode : null;

      if (!storedPasscode) {
        setError('Passcode not configured. Please contact an administrator.');
        setIsLoading(false);
        return;
      }

      if (passcode === storedPasscode) {
        await base44.auth.updateMe({ passcode_verified: true });
        setIsPasscodeVerified(true);
        toast({
          title: 'Passcode Verified',
          description: 'You have successfully verified your passcode.',
        });
        navigate('/');
      } else {
        setError('Incorrect passcode. Please try again.');
      }
    } catch (err) {
      setError('An error occurred. Please try again.');
      console.error('Passcode verification error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    await base44.auth.logout();
    window.location.reload();
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md p-8">
        <div className="text-center mb-6">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-2xl font-bold">Security Verification</h1>
          <p className="text-muted-foreground mt-2">
            Enter your passcode to continue
          </p>
        </div>

        {user && (
          <div className="mb-6 p-3 bg-muted/50 rounded-lg">
            <p className="text-sm text-muted-foreground">
              Logged in as: <span className="font-medium text-foreground">{user.email}</span>
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="passcode">Passcode</Label>
            <Input
              id="passcode"
              type="password"
              placeholder="Enter passcode"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              disabled={isLoading}
              className="text-center tracking-widest"
              autoComplete="off"
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
              <AlertCircle className="w-4 h-4" />
              {error}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={isLoading || !passcode}>
            {isLoading ? 'Verifying...' : 'Verify Passcode'}
          </Button>
        </form>

        <div className="mt-6 pt-6 border-t">
          <Button variant="ghost" onClick={handleLogout} className="w-full" size="sm">
            Logout
          </Button>
        </div>
      </Card>
    </div>
  );
}