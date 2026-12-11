import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Shield, Plus, Edit, Trash2, Save, AlertCircle, Unlock, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';

const DEFAULT_ROLES = [
  'admin',
  'user',
  'sales_manager',
  'finance',
  'scheduling',
  'po_orderer',
  'contract_admin',
  'data_admin',
  'subcontractor',
  'project_manager',
  'operations_manager',
  'hr',
  'contractor',
];

export default function RolePINManagement() {
  const { user: authUser } = useAuth();
  const queryClient = useQueryClient();
  const [showPins, setShowPins] = useState({});
  const [pinInputs, setPinInputs] = useState({});
  const [confirmInputs, setConfirmInputs] = useState({});
  const [errors, setErrors] = useState({});
  const [editingRole, setEditingRole] = useState(null);

  const { data: existingPins = [], isLoading } = useQuery({
    queryKey: ['rolePins'],
    queryFn: () => base44.entities.RolePIN.filter({}),
  });

  // Lockouts are read split by state: the ones still inside their lockout window,
  // and the expired ones the panel offers to clear.
  const lockoutCutoff = new Date().toISOString();
  const { data: lockouts = [] } = useQuery({
    queryKey: ['pinLockouts', 'active'],
    queryFn: () => base44.entities.PINLockout.filter({
      is_active: true,
      locked_until: { $gt: lockoutCutoff },
    }),
  });

  const { data: expiredLockouts = [] } = useQuery({
    queryKey: ['pinLockouts', 'expired'],
    queryFn: () => base44.entities.PINLockout.filter({
      is_active: true,
      $or: [
        { locked_until: { $lte: lockoutCutoff } },
        { locked_until: { $exists: false } },
      ],
    }),
  });

  useEffect(() => {
    const pinsMap = {};
    existingPins.forEach((pin) => {
      pinsMap[pin.role] = pin;
    });
    setPinInputs(pinsMap);
  }, [existingPins]);

  const saveMutation = useMutation({
    mutationFn: async ({ role, pin, confirmPin }) => {
      const user = authUser;

      if (!pin || pin.length < 4) {
        throw new Error('PIN must be at least 4 characters');
      }

      if (pin !== confirmPin) {
        throw new Error('PINs do not match');
      }

      const pinHash = btoa(pin);
      const existingPin = existingPins.find((p) => p.role === role);

      if (existingPin) {
        return base44.entities.RolePIN.update(existingPin.id, {
          pin_hash: pinHash,
          last_updated_by_email: user.email,
          is_active: true,
        });
      } else {
        return base44.entities.RolePIN.create({
          role,
          pin_hash: pinHash,
          created_by_email: user.email,
          last_updated_by_email: user.email,
          is_active: true,
        });
      }
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['rolePins'] });
      setPinInputs((prev) => ({ ...prev, [variables.role]: undefined }));
      setConfirmInputs((prev) => ({ ...prev, [variables.role]: undefined }));
      setEditingRole(null);
      toast.success(`PIN ${existingPins.find((p) => p.role === variables.role) ? 'updated' : 'set'} for ${variables.role} role`);
    },
    onError: (err, variables) => {
      setErrors((prev) => ({ ...prev, [variables.role]: err.message }));
      toast.error(`Failed to update PIN: ${err.message}`);
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ role, isActive }) => {
      const pin = existingPins.find((p) => p.role === role);
      if (!pin) return;
      return base44.entities.RolePIN.update(pin.id, { is_active: !isActive });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rolePins'] });
      toast.success('Role PIN status updated');
    },
  });

  const resetAttemptsMutation = useMutation({
    mutationFn: async (role) => {
      const pin = existingPins.find((p) => p.role === role);
      if (!pin) return;
      return base44.entities.RolePIN.update(pin.id, {
        failed_attempts: 0,
        locked_until: null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rolePins'] });
      toast.success('Failed attempts cleared');
    },
  });

  const unlockUserMutation = useMutation({
    mutationFn: async (lockout) => {
      // Deactivate the PINLockout record (locked_until is required on the entity, so we can't null it)
      await base44.entities.PINLockout.update(lockout.id, {
        failed_attempts: 0,
        is_active: false,
      });
      // Clear the locked_until on the RolePIN so PasscodeGate lets the user in
      const rolePin = existingPins.find(p => p.role === lockout.user_role);
      if (rolePin) {
        await base44.entities.RolePIN.update(rolePin.id, {
          failed_attempts: 0,
          locked_until: null,
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pinLockouts'] });
      queryClient.invalidateQueries({ queryKey: ['rolePins'] });
      toast.success('User unlocked successfully');
    },
    onError: (err) => {
      toast.error(`Failed to unlock user: ${err.message}`);
    },
  });

  const deletePinMutation = useMutation({
    mutationFn: async (role) => {
      const pin = existingPins.find((p) => p.role === role);
      if (!pin) return;
      return base44.entities.RolePIN.delete(pin.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rolePins'] });
      toast.success('PIN deleted successfully');
    },
  });

  const handleSubmit = (role) => {
    const pin = pinInputs[role];
    const confirmPin = confirmInputs[role];
    setErrors((prev) => ({ ...prev, [role]: null }));
    saveMutation.mutate({ role, pin, confirmPin });
  };

  const handleCancel = (role) => {
    setEditingRole(null);
    setPinInputs((prev) => ({ ...prev, [role]: undefined }));
    setConfirmInputs((prev) => ({ ...prev, [role]: undefined }));
    setErrors((prev) => ({ ...prev, [role]: null }));
  };

  const isPinSet = (role) => existingPins.some((p) => p.role === role);
  const isLocked = (role) => {
    const pin = existingPins.find((p) => p.role === role);
    return pin?.locked_until && new Date(pin.locked_until) > new Date();
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10">
            <Shield className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Role PIN Management</h1>
            <p className="text-sm text-muted-foreground">
              Configure and manage PINs for each user role
            </p>
          </div>
        </div>
        <Link to="/security-logs">
          <Button variant="outline" className="gap-2">
            <Shield className="w-4 h-4" />
            View Security Logs
          </Button>
        </Link>
      </div>

      <div className="grid gap-4">
        {DEFAULT_ROLES.map((role) => {
          const pinData = existingPins.find((p) => p.role === role);
          const hasPin = !!pinData;
          const locked = isLocked(role);
          const isActive = pinData?.is_active !== false;
          const error = errors[role];
          const isEditing = editingRole === role;

          return (
            <Card key={role} className="p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    <h3 className="font-semibold capitalize text-lg">
                      {role.replace(/_/g, ' ')}
                    </h3>
                    {hasPin && (
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            locked
                              ? 'bg-destructive/10 text-destructive'
                              : isActive
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {locked ? 'Locked' : isActive ? 'Active' : 'Inactive'}
                        </span>
                        {pinData.failed_attempts > 0 && !locked && (
                          <span className="text-xs text-muted-foreground">
                            {pinData.failed_attempts} failed attempt{pinData.failed_attempts !== 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {!hasPin && !isEditing && (
                    <p className="text-sm text-muted-foreground mb-3">
                      No PIN configured for this role
                    </p>
                  )}

                  {hasPin && !isEditing && (
                    <div className="text-sm text-muted-foreground space-y-1">
                      <p>Created by: {pinData.created_by_email}</p>
                      {pinData.last_updated_by_email && (
                        <p>Last updated by: {pinData.last_updated_by_email}</p>
                      )}
                      <p className="text-xs text-muted-foreground/70">
                        Max attempts: {pinData.max_attempts || 3} • Lockout:{' '}
                        {pinData.lockout_duration_minutes || 15} minutes
                      </p>
                    </div>
                  )}

                  {isEditing && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSubmit(role);
                      }}
                      className="space-y-3 mt-4"
                    >
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                          <Label htmlFor={`pin-${role}`}>PIN</Label>
                          <div className="relative">
                            <Input
                              id={`pin-${role}`}
                              type={showPins[role] ? 'text' : 'password'}
                              placeholder="Enter PIN (min 4 characters)"
                              value={pinInputs[role] || ''}
                              onChange={(e) =>
                                setPinInputs((prev) => ({ ...prev, [role]: e.target.value }))
                              }
                              autoComplete="off"
                              className="pr-10"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setShowPins((prev) => ({ ...prev, [role]: !prev[role] }))
                              }
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            >
                              {showPins[role] ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor={`confirm-${role}`}>Confirm PIN</Label>
                          <Input
                            id={`confirm-${role}`}
                            type={showPins[role] ? 'text' : 'password'}
                            placeholder="Confirm PIN"
                            value={confirmInputs[role] || ''}
                            onChange={(e) =>
                              setConfirmInputs((prev) => ({ ...prev, [role]: e.target.value }))
                            }
                            autoComplete="off"
                          />
                        </div>
                      </div>

                      {error && (
                        <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-2 rounded">
                          <AlertCircle className="w-4 h-4" />
                          {error}
                        </div>
                      )}

                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          disabled={saveMutation.isPending}
                          size="sm"
                          className="gap-2"
                        >
                          <Save className="w-4 h-4" />
                          {saveMutation.isPending ? 'Saving...' : hasPin ? 'Update PIN' : 'Set PIN'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleCancel(role)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}
                </div>

                <div className="flex flex-col gap-2 shrink-0">
                  {!hasPin && !isEditing && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingRole(role)}
                      className="gap-2"
                    >
                      <Plus className="w-4 h-4" />
                      Add PIN
                    </Button>
                  )}

                  {hasPin && !isEditing && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingRole(role)}
                        className="gap-2"
                      >
                        <Edit className="w-4 h-4" />
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleActiveMutation.mutate({ role, isActive })}
                        className="gap-2"
                      >
                        {isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                      {locked && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => resetAttemptsMutation.mutate(role)}
                          className="gap-2"
                        >
                          <Unlock className="w-4 h-4" />
                          Unlock
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => deletePinMutation.mutate(role)}
                        className="gap-2 text-destructive hover:text-destructive"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {(lockouts.length > 0 || expiredLockouts.length > 0) && (
        <Card className="p-5 mt-6 border-destructive/50 bg-destructive/5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-destructive" />
              <h3 className="font-semibold text-destructive">Locked Users</h3>
            </div>
            {expiredLockouts.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="gap-2 text-muted-foreground"
                onClick={async () => {
                  const expired = expiredLockouts;
                  await Promise.all(expired.map(l => base44.entities.PINLockout.update(l.id, { is_active: false })));
                  queryClient.invalidateQueries({ queryKey: ['pinLockouts'] });
                  toast.success(`Cleared ${expired.length} expired lockout${expired.length !== 1 ? 's' : ''}`);
                }}
              >
                Clear Expired
              </Button>
            )}
          </div>
          <div className="space-y-3">
            {lockouts.length === 0 && (
              <p className="text-sm text-muted-foreground italic px-1">No users currently locked out — expired entries can be cleared above.</p>
            )}
            {lockouts.map((lockout) => (
              <div key={lockout.id} className="flex items-center justify-between p-3 bg-white rounded-lg border">
                <div className="flex-1">
                  <p className="font-medium text-sm">{lockout.user_email}</p>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                    <span className="capitalize">{lockout.user_role?.replace(/_/g, ' ') || 'Unknown'} role</span>
                    <span>•</span>
                    <span>{lockout.failed_attempts} failed attempts</span>
                    <span>•</span>
                    <span>
                      Locked until:{' '}
                      {new Date(lockout.locked_until).toLocaleString('en-CA', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => unlockUserMutation.mutate(lockout)}
                  className="gap-2"
                  disabled={unlockUserMutation.isPending}
                >
                  <Unlock className="w-4 h-4" />
                  Unlock User
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="p-5 mt-6 bg-muted/30">
        <h3 className="font-semibold mb-2 flex items-center gap-2">
          <Shield className="w-4 h-4" />
          Security Guidelines
        </h3>
        <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
          <li>PINs must be at least 4 characters long</li>
          <li>Each role has independent lockout tracking (3 failed attempts = 15 minute lockout)</li>
          <li>Users are prompted for their role-specific PIN immediately after login</li>
          <li>All PIN verification attempts are logged in the Security Activity Log</li>
          <li>Administrators can reset failed attempts and unlock accounts from this page</li>
        </ul>
      </Card>
    </div>
  );
}