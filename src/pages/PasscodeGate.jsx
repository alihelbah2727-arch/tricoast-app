import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Lock, AlertCircle, Timer } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

export default function PasscodeGate() {
  const navigate = useNavigate();
  const { user, setIsPasscodeVerified } = useAuth();
  const { toast } = useToast();
  const [passcode, setPasscode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [lockoutTime, setLockoutTime] = useState(null);
  const [timeRemaining, setTimeRemaining] = useState(0);

  useEffect(() => {
    const checkLockout = async () => {
      try {
        const passcodes = await base44.entities.AppPasscode.filter({});
        if (passcodes.length > 0 && passcodes[0].locked_until) {
          const lockedUntil = new Date(passcodes[0].locked_until);
          const now = new Date();
          if (lockedUntil > now) {
            setLockoutTime(lockedUntil);
            const seconds = Math.ceil((lockedUntil - now) / 1000);
            setTimeRemaining(seconds);
          } else {
            // Lockout expired, reset attempts
            await base44.entities.AppPasscode.update(passcodes[0].id, {
              failed_attempts: 0,
              locked_until: null,
            });
            setLockoutTime(null);
            setTimeRemaining(0);
          }
        }
      } catch (err) {
        console.error('Lockout check error:', err);
      }
    };
    checkLockout();
  }, []);

  useEffect(() => {
    if (lockoutTime && timeRemaining > 0) {
      const timer = setInterval(() => {
        setTimeRemaining((prev) => {
          if (prev <= 1) {
            setLockoutTime(null);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [lockoutTime, timeRemaining]);

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    if (lockoutTime) {
      setError('Too many failed attempts. Please wait before trying again.');
      setIsLoading(false);
      return;
    }

    try {
      const passcodes = await base44.entities.AppPasscode.filter({});
      const passcodeRecord = passcodes.length > 0 ? passcodes[0] : null;
      const storedPasscode = passcodeRecord?.passcode;

      if (!storedPasscode) {
        setError('Passcode not configured. Please contact an administrator.');
        setIsLoading(false);
        return;
      }

      const maxAttempts = passcodeRecord.max_attempts || 3;
      const lockoutDuration = passcodeRecord.lockout_duration_minutes || 15;
      const currentAttempts = passcodeRecord.failed_attempts || 0;

      if (passcode === storedPasscode) {
        await base44.auth.updateMe({ passcode_verified: true });
        await base44.entities.AppPasscode.update(passcodeRecord.id, {
          failed_attempts: 0,
          locked_until: null,
          locked_user_email: null,
        });
        await base44.entities.SecurityAuditLog.create({
          user_email: user.email,
          user_name: user.full_name,
          user_role: user.role,
          event_type: 'passcode_verification_success',
          details: 'Passcode verification successful',
        });
        setIsPasscodeVerified(true);
        toast({
          title: 'Passcode Verified',
          description: 'You have successfully verified your passcode.',
        });
        navigate('/');
      } else {
        const newAttempts = currentAttempts + 1;
        if (newAttempts >= maxAttempts) {
          const lockedUntil = new Date(Date.now() + lockoutDuration * 60 * 1000);
          await base44.entities.AppPasscode.update(passcodeRecord.id, {
            failed_attempts: newAttempts,
            locked_until: lockedUntil.toISOString(),
            locked_user_email: user.email,
          });
          await base44.entities.SecurityAuditLog.create({
            user_email: user.email,
            user_name: user.full_name,
            user_role: user.role,
            event_type: 'passcode_lockout',
            failed_attempts: newAttempts,
            locked_until: lockedUntil.toISOString(),
            details: `Account locked after ${newAttempts} failed attempts`,
          });
          setLockoutTime(lockedUntil);
          setTimeRemaining(lockoutDuration * 60);
          setError(`Too many failed attempts. Locked for ${lockoutDuration} minutes.`);
        } else {
          await base44.entities.AppPasscode.update(passcodeRecord.id, {
            failed_attempts: newAttempts,
          });
          await base44.entities.SecurityAuditLog.create({
            user_email: user.email,
            user_name: user.full_name,
            user_role: user.role,
            event_type: 'passcode_verification_failed',
            failed_attempts: newAttempts,
            details: `Failed attempt ${newAttempts} of ${maxAttempts}`,
          });
          setError(`Incorrect passcode. ${maxAttempts - newAttempts} attempt(s) remaining.`);
        }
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

        {lockoutTime && timeRemaining > 0 && (
          <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-3">
            <Timer className="w-5 h-5 text-amber-600" />
            <div>
              <p className="text-sm font-medium text-amber-800">Account Locked</p>
              <p className="text-xs text-amber-700">Time remaining: {formatTime(timeRemaining)}</p>
            </div>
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
              disabled={isLoading || lockoutTime}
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

          <Button type="submit" className="w-full" disabled={isLoading || !passcode || lockoutTime}>
            {isLoading ? 'Verifying...' : lockoutTime ? 'Locked' : 'Verify Passcode'}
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