import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Shield, Power, AlertTriangle, Loader2, Unlock } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';

// 6-char alphanumeric confirmation code — guards against misclicks arming
// or releasing a system-wide halt. Generated fresh each time a dialog opens.
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no ambiguous chars (0/O, 1/I)
function genCode() {
  let out = '';
  for (let i = 0; i < 6; i++) out += CHARS[Math.floor(Math.random() * CHARS.length)];
  return out;
}

export default function EmergencyKillSwitchBanner() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [armOpen, setArmOpen] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [armCode, setArmCode] = useState('');
  const [armCodeInput, setArmCodeInput] = useState('');
  const [releaseCode, setReleaseCode] = useState('');
  const [releaseCodeInput, setReleaseCodeInput] = useState('');

  const isAdmin = user?.role === 'admin';

  const { data: state = { armed: false }, isLoading } = useQuery({
    queryKey: ['emergencyKillSwitch'],
    queryFn: async () => {
      const res = await base44.functions.invoke('setEmergencyKillSwitch', {});
      return res.data?.state || { armed: false };
    },
  });

  const openArm = () => {
    setReason('');
    setArmCode(genCode());
    setArmCodeInput('');
    setArmOpen(true);
  };

  const openRelease = () => {
    setReleaseCode(genCode());
    setReleaseCodeInput('');
    setReleaseOpen(true);
  };

  const arm = async () => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('setEmergencyKillSwitch', {
        armed: true,
        reason: reason.trim(),
      });
      if (res.data?.error) throw new Error(res.data.error);
      await queryClient.invalidateQueries({ queryKey: ['emergencyKillSwitch'] });
      queryClient.invalidateQueries({ queryKey: ['securityAuditLogs'] });
      toast.success('Emergency Kill Switch armed');
      setArmOpen(false);
    } catch (e) {
      toast.error('Failed to arm kill switch: ' + (e?.message || ''));
    }
    setBusy(false);
  };

  const release = async () => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('setEmergencyKillSwitch', {
        armed: false,
        reason: '',
      });
      if (res.data?.error) throw new Error(res.data.error);
      await queryClient.invalidateQueries({ queryKey: ['emergencyKillSwitch'] });
      queryClient.invalidateQueries({ queryKey: ['securityAuditLogs'] });
      toast.success('Emergency Kill Switch released');
      setReleaseOpen(false);
    } catch (e) {
      toast.error('Failed to release kill switch: ' + (e?.message || ''));
    }
    setBusy(false);
  };

  if (isLoading) return null;

  const isArmed = state.armed === true;
  const armedAt = state.armed_at ? (() => { try { return parseISO(state.armed_at); } catch { return null; } })() : null;
  const armCodeMatches = armCodeInput.trim().toUpperCase() === armCode;
  const releaseCodeMatches = releaseCodeInput.trim().toUpperCase() === releaseCode;

  return (
    <>
      <Card className={`p-6 mb-6 border-2 ${isArmed ? 'border-red-300 bg-red-50' : 'border-emerald-200 bg-emerald-50'}`}>
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <div className={`p-2.5 rounded-xl ${isArmed ? 'bg-red-100' : 'bg-emerald-100'}`}>
              {isArmed ? <AlertTriangle className="w-6 h-6 text-red-600" /> : <Shield className="w-6 h-6 text-emerald-600" />}
            </div>
            <div>
              <h2 className="text-lg font-semibold flex items-center gap-2">
                Emergency Kill Switch
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${isArmed ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'}`}>
                  {isArmed ? 'ARMED' : 'NORMAL'}
                </span>
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                When armed, the kill switch immediately halts all outbound emails and lead-automation polling across the entire system.
              </p>
              {isArmed && (
                <div className="mt-2 text-sm text-red-700 space-y-0.5">
                  {armedAt && <p>Armed: {format(armedAt, "MMM d, yyyy 'at' h:mm a")}</p>}
                  {state.armed_by_name && <p>By: {state.armed_by_name}</p>}
                  {state.reason && <p>Reason: {state.reason}</p>}
                </div>
              )}
            </div>
          </div>
          {isAdmin && (
            <div className="flex gap-2 shrink-0">
              {isArmed ? (
                <Button onClick={openRelease} disabled={busy} className="gap-2">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
                  Release Kill Switch
                </Button>
              ) : (
                <Button variant="destructive" onClick={openArm} disabled={busy} className="gap-2">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
                  Arm Kill Switch
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>

      <Dialog open={armOpen} onOpenChange={setArmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-600" /> Arm Emergency Kill Switch
            </DialogTitle>
            <DialogDescription>
              This will immediately halt all outbound emails and lead-automation polling across the system. Provide a reason and confirm by retyping the code below.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-2">
              <Label htmlFor="kill-reason">Reason for arming</Label>
              <Textarea
                id="kill-reason"
                placeholder="Describe the emergency (incorrect quote template firing, mass-duplicate email burst, unauthorized activity, ...)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={4}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="arm-code">Confirmation code</Label>
              <div className="flex items-center gap-3">
                <code className="px-3 py-2 rounded-md bg-muted font-mono text-lg font-bold tracking-[0.3em] select-all">
                  {armCode}
                </code>
                <Input
                  id="arm-code"
                  placeholder="Type the code"
                  value={armCodeInput}
                  onChange={(e) => setArmCodeInput(e.target.value)}
                  className="flex-1 uppercase font-mono tracking-widest"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Retype the code exactly to confirm. This prevents accidental arming.
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setArmOpen(false)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={busy || !reason.trim() || !armCodeMatches}
              onClick={arm}
              className="gap-2"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
              Confirm Arm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={releaseOpen} onOpenChange={setReleaseOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Unlock className="w-5 h-5 text-emerald-600" /> Release Emergency Kill Switch
            </DialogTitle>
            <DialogDescription>
              Confirming will resume outgoing emails and lead-automation polling. Confirm by retyping the code below.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="release-code">Confirmation code</Label>
            <div className="flex items-center gap-3">
              <code className="px-3 py-2 rounded-md bg-muted font-mono text-lg font-bold tracking-[0.3em] select-all">
                {releaseCode}
              </code>
              <Input
                id="release-code"
                placeholder="Type the code"
                value={releaseCodeInput}
                onChange={(e) => setReleaseCodeInput(e.target.value)}
                className="flex-1 uppercase font-mono tracking-widest"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Retype the code exactly to confirm the release.
            </p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setReleaseOpen(false)}>Cancel</Button>
            <Button disabled={busy || !releaseCodeMatches} onClick={release} className="gap-2">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
              Confirm Release
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}