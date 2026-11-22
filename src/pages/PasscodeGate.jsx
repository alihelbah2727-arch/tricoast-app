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
        const rolePins = await base44.entities.RolePIN.filter({ role: user.role, is_active: true });
        // No active PIN for this role — auto-verify and let them through
        if (rolePins.length === 0) {
          setIsPasscodeVerified(true);
          const params = new URLSearchParams(window.location.search);
          const redirectTo = params.get('redirect') ? decodeURIComponent(params.get('redirect')) : '/';
          navigate(redirectTo);
          return;
        }
        if (rolePins.length > 0 && rolePins[0].locked_until) {
          const lockedUntil = new Date(rolePins[0].locked_until);
          const now = new Date();
          if (lockedUntil > now) {
            setLockoutTime(lockedUntil);
            const seconds = Math.ceil((lockedUntil - now) / 1000);
            setTimeRemaining(seconds);
          } else {
            // Lockout expired, reset attempts
            await base44.entities.RolePIN.update(rolePins[0].id, {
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
  }, [user?.role]);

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
      const rolePins = await base44.entities.RolePIN.filter({ role: user.role, is_active: true });
      const rolePinRecord = rolePins.length > 0 ? rolePins[0] : null;
      const storedPinHash = rolePinRecord?.pin_hash;

      if (!storedPinHash) {
        // No PIN configured — auto-verify
        setIsPasscodeVerified(true);
        const params = new URLSearchParams(window.location.search);
        const redirectTo = params.get('redirect') ? decodeURIComponent(params.get('redirect')) : '/';
        navigate(redirectTo);
        setIsLoading(false);
        return;
      }

      const maxAttempts = rolePinRecord.max_attempts || 3;
      const lockoutDuration = rolePinRecord.lockout_duration_minutes || 15;
      const currentAttempts = rolePinRecord.failed_attempts || 0;

      // Simple hash comparison (in production, use proper hashing)
      const inputHash = btoa(passcode);
      
      if (inputHash === storedPinHash) {
        // Persist verification state so it survives refreshes. Best-effort:
        // if this throws (e.g. transient error), still let the user through —
        // the in-memory context flag is the source of truth for this session.
        try { await base44.auth.updateMe({ passcode_verified: true }); } catch (e) { console.warn('updateMe passcode_verified failed:', e?.message); }
        await base44.entities.RolePIN.update(rolePinRecord.id, {
          failed_attempts: 0,
          locked_until: null,
        });
        await base44.entities.SecurityAuditLog.create({
          user_email: user.email,
          user_name: user.full_name,
          user_role: user.role,
          event_type: 'pin_verification_success',
          details: `PIN verification successful for role: ${user.role}`,
        });
        setIsPasscodeVerified(true);
        toast({
          title: 'PIN Verified',
          description: 'You have successfully verified your PIN.',
        });
        const params = new URLSearchParams(window.location.search);
        const redirectTo = params.get('redirect') ? decodeURIComponent(params.get('redirect')) : '/';
        navigate(redirectTo);
      } else {
        const newAttempts = currentAttempts + 1;
        if (newAttempts >= maxAttempts) {
          const lockedUntil = new Date(Date.now() + lockoutDuration * 60 * 1000);
          await base44.entities.RolePIN.update(rolePinRecord.id, {
            failed_attempts: newAttempts,
            locked_until: lockedUntil.toISOString(),
          });
          await base44.entities.PINLockout.create({
            user_email: user.email,
            user_role: user.role,
            failed_attempts: newAttempts,
            locked_until: lockedUntil.toISOString(),
            is_active: true,
          });
          await base44.entities.SecurityAuditLog.create({
            user_email: user.email,
            user_name: user.full_name,
            user_role: user.role,
            event_type: 'pin_lockout',
            failed_attempts: newAttempts,
            locked_until: lockedUntil.toISOString(),
            details: `Account locked after ${newAttempts} failed attempts`,
          });
          base44.functions.invoke('notifyPinLockout', {
            user_email: user.email,
            user_name: user.full_name,
            user_role: user.role,
            failed_attempts: newAttempts,
            locked_until: lockedUntil.toISOString(),
          }).catch(err => console.error('Failed to send lockout notification:', err));
          setLockoutTime(lockedUntil);
          setTimeRemaining(lockoutDuration * 60);
          setError(`Too many failed attempts. Locked for ${lockoutDuration} minutes.`);
        } else {
          await base44.entities.RolePIN.update(rolePinRecord.id, {
            failed_attempts: newAttempts,
          });
          await base44.entities.SecurityAuditLog.create({
            user_email: user.email,
            user_name: user.full_name,
            user_role: user.role,
            event_type: 'pin_verification_failed',
            failed_attempts: newAttempts,
            details: `Failed attempt ${newAttempts} of ${maxAttempts}`,
          });
          setError(`Incorrect PIN. ${maxAttempts - newAttempts} attempt(s) remaining.`);
        }
      }
    } catch (err) {
      setError('An error occurred. Please try again.');
      console.error('PIN verification error:', err);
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
            Enter your role-based PIN to continue
          </p>
          {user && (
            <p className="text-xs text-muted-foreground mt-1">
              Role: <span className="font-medium capitalize">{user.role}</span>
            </p>
          )}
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
            <Label htmlFor="pin">Role PIN</Label>
            <Input
              id="pin"
              type="password"
              placeholder="Enter PIN"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              disabled={isLoading || lockoutTime}
              className="text-center tracking-widest"
              autoComplete="off"
              maxLength={8}
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
              <AlertCircle className="w-4 h-4" />
              {error}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={isLoading || !passcode || lockoutTime}>
            {isLoading ? 'Verifying...' : lockoutTime ? 'Locked' : 'Verify PIN'}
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