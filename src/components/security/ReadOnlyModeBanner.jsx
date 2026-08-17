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
import { Eye, EyeOff, AlertTriangle, Loader2, Shield } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genCode() {
  let out = '';
  for (let i = 0; i < 6; i++) out += CHARS[Math.floor(Math.random() * CHARS.length)];
  return out;
}

/**
 * Read-Only Mode banner — admin-only toggle, lives on the Security Activity
 * Log page beside the Emergency Kill Switch banner. Mirrors the kill switch
 * with confirmation-code challenge to prevent accidental enable/disable.
 */
export default function ReadOnlyModeBanner() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [enableOpen, setEnableOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [enableCode, setEnableCode] = useState('');
  const [enableCodeInput, setEnableCodeInput] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [disableCodeInput, setDisableCodeInput] = useState('');

  const isAdmin = user?.role === 'admin';

  const { data: state = { active: false }, isLoading } = useQuery({
    queryKey: ['readOnlyMode'],
    queryFn: async () => {
      const res = await base44.functions.invoke('setReadOnlyMode', {});
      return res.data?.state || { active: false };
    },
  });

  const openEnable = () => {
    setReason('');
    setEnableCode(genCode());
    setEnableCodeInput('');
    setEnableOpen(true);
  };

  const openDisable = () => {
    setDisableCode(genCode());
    setDisableCodeInput('');
    setDisableOpen(true);
  };

  const enable = async () => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('setReadOnlyMode', {
        active: true,
        reason: reason.trim(),
      });
      if (res.data?.error) throw new Error(res.data.error);
      await queryClient.invalidateQueries({ queryKey: ['readOnlyMode'] });
      queryClient.invalidateQueries({ queryKey: ['securityAuditLogs'] });
      toast.success('Read-Only Mode enabled');
      setEnableOpen(false);
    } catch (e) {
      toast.error('Failed to enable read-only mode: ' + (e?.message || ''));
    }
    setBusy(false);
  };

  const disable = async () => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('setReadOnlyMode', {
        active: false,
        reason: '',
      });
      if (res.data?.error) throw new Error(res.data.error);
      await queryClient.invalidateQueries({ queryKey: ['readOnlyMode'] });
      queryClient.invalidateQueries({ queryKey: ['securityAuditLogs'] });
      toast.success('Read-Only Mode disabled');
      setDisableOpen(false);
    } catch (e) {
      toast.error('Failed to disable read-only mode: ' + (e?.message || ''));
    }
    setBusy(false);
  };

  if (isLoading) return null;

  const isActive = state.active === true;
  const activatedAt = state.activated_at ? (() => { try { return parseISO(state.activated_at); } catch { return null; } })() : null;
  const enableCodeMatches = enableCodeInput.trim().toUpperCase() === enableCode;
  const disableCodeMatches = disableCodeInput.trim().toUpperCase() === disableCode;

  return (
    <>
      <Card className={`p-6 mb-6 border-2 ${isActive ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <div className={`p-2.5 rounded-xl ${isActive ? 'bg-amber-100' : 'bg-slate-100'}`}>
              {isActive ? <EyeOff className="w-6 h-6 text-amber-600" /> : <Eye className="w-6 h-6 text-slate-500" />}
            </div>
            <div>
              <h2 className="text-lg font-semibold flex items-center gap-2">
                Read-Only Mode
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${isActive ? 'bg-amber-600 text-white' : 'bg-slate-500 text-white'}`}>
                  {isActive ? 'ACTIVE' : 'OFF'}
                </span>
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                When active, all users (including admins) are blocked from creating, updating, or deleting records across every entity in the system.
              </p>
              {isActive && (
                <div className="mt-2 text-sm text-amber-700 space-y-0.5">
                  {activatedAt && <p>Enabled: {format(activatedAt, "MMM d, yyyy 'at' h:mm a")}</p>}
                  {state.activated_by_name && <p>By: {state.activated_by_name}</p>}
                  {state.reason && <p>Reason: {state.reason}</p>}
                </div>
              )}
            </div>
          </div>
          {isAdmin && (
            <div className="flex gap-2 shrink-0">
              {isActive ? (
                <Button onClick={openDisable} disabled={busy} className="gap-2">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                  Disable Read-Only
                </Button>
              ) : (
                <Button variant="default" onClick={openEnable} disabled={busy} className="gap-2 bg-amber-600 hover:bg-amber-700">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <EyeOff className="w-4 h-4" />}
                  Enable Read-Only
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>

      <Dialog open={enableOpen} onOpenChange={setEnableOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600" /> Enable Read-Only Mode
            </DialogTitle>
            <DialogDescription>
              This will immediately suspend all create, update, and delete actions across the system for every user (including admins). Provide a reason and confirm by retyping the code below.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-2">
              <Label htmlFor="ro-reason">Reason for enabling</Label>
              <Textarea
                id="ro-reason"
                placeholder="Describe why the system is being placed into read-only mode (scheduled maintenance, data migration, ...)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={4}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ro-enable-code">Confirmation code</Label>
              <div className="flex items-center gap-3">
                <code className="px-3 py-2 rounded-md bg-muted font-mono text-lg font-bold tracking-[0.3em] select-all">
                  {enableCode}
                </code>
                <Input
                  id="ro-enable-code"
                  placeholder="Type the code"
                  value={enableCodeInput}
                  onChange={(e) => setEnableCodeInput(e.target.value)}
                  className="flex-1 uppercase font-mono tracking-widest"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Retype the code exactly to confirm. This prevents accidental activation.
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEnableOpen(false)}>Cancel</Button>
            <Button
              disabled={busy || !reason.trim() || !enableCodeMatches}
              onClick={enable}
              className="gap-2 bg-amber-600 hover:bg-amber-700"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <EyeOff className="w-4 h-4" />}
              Confirm Enable
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={disableOpen} onOpenChange={setDisableOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-emerald-600" /> Disable Read-Only Mode
            </DialogTitle>
            <DialogDescription>
              Confirming will resume normal create / update / delete operations across the system. Confirm by retyping the code below.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="ro-disable-code">Confirmation code</Label>
            <div className="flex items-center gap-3">
              <code className="px-3 py-2 rounded-md bg-muted font-mono text-lg font-bold tracking-[0.3em] select-all">
                {disableCode}
              </code>
              <Input
                id="ro-disable-code"
                placeholder="Type the code"
                value={disableCodeInput}
                onChange={(e) => setDisableCodeInput(e.target.value)}
                className="flex-1 uppercase font-mono tracking-widest"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Retype the code exactly to confirm the disable.
            </p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDisableOpen(false)}>Cancel</Button>
            <Button disabled={busy || !disableCodeMatches} onClick={disable} className="gap-2">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
              Confirm Disable
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}