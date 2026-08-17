import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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

/**
 * Emergency Kill Switch banner — lives at the top of the Security Activity Log
 * page. Shows system-wide armed/released status to all authenticated users,
 * arms (admin only) with a required reason, releases (admin only). Arm/release
 * is logged to the SecurityAuditLog by the setEmergencyKillSwitch backend fn.
 */
export default function EmergencyKillSwitchBanner() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [armOpen, setArmOpen] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const isAdmin = user?.role === 'admin';

  const { data: state = { armed: false }, isLoading } = useQuery({
    queryKey: ['emergencyKillSwitch'],
    queryFn: async () => {
      const res = await base44.functions.invoke('setEmergencyKillSwitch', {});
      return res.data?.state || { armed: false };
    },
  });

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
      setReason('');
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
                <Button onClick={() => setReleaseOpen(true)} disabled={busy} className="gap-2">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
                  Release Kill Switch
                </Button>
              ) : (
                <Button variant="destructive" onClick={() => setArmOpen(true)} disabled={busy} className="gap-2">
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
              This will immediately halt all outbound emails and lead-automation polling across the system. Confirm and provide a reason for the audit log.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="kill-reason">Reason for arming</Label>
            <Textarea
              id="kill-reason"
              placeholder="Describe the emergency (incorrect quote template firing, mass-duplicate email burst, unauthorized activity, ...)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={4}
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setArmOpen(false)}>Cancel</Button>
            <Button variant="destructive" disabled={busy || !reason.trim()} onClick={arm} className="gap-2">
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
              Confirming will resume outgoing emails and lead-automation polling. This action is recorded in the security audit trail.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setReleaseOpen(false)}>Cancel</Button>
            <Button disabled={busy} onClick={release} className="gap-2">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
              Confirm Release
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}