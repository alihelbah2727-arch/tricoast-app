import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, Save, AlertCircle, Unlock, Shield } from 'lucide-react';
import { toast } from 'sonner';

const DEFAULT_ROLES = ['admin', 'consultant', 'project_manager', 'finance', 'scheduling_purchase_orderer'];

export default function RolePINSettings() {
  const queryClient = useQueryClient();
  const [rolePins, setRolePins] = useState({});
  const [showPins, setShowPins] = useState({});
  const [errors, setErrors] = useState({});

  const { data: existingPins = [] } = useQuery({
    queryKey: ['rolePins'],
    queryFn: () => base44.entities.RolePIN.filter({}),
  });

  useEffect(() => {
    const pinsMap = {};
    existingPins.forEach((pin) => {
      pinsMap[pin.role] = pin;
    });
    setRolePins(pinsMap);
  }, [existingPins]);

  const saveMutation = useMutation({
    mutationFn: async ({ role, pin, confirmPin }) => {
      const user = await base44.auth.me();
      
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
      setRolePins((prev) => ({
        ...prev,
        [variables.role]: { ...prev[variables.role], pin_hash: '***' },
      }));
      toast.success(`PIN updated for ${variables.role} role`);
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

  const handleSubmit = (role, pin, confirmPin) => {
    setErrors((prev) => ({ ...prev, [role]: null }));
    saveMutation.mutate({ role, pin, confirmPin });
  };

  const isPinSet = (role) => existingPins.some((p) => p.role === role);
  const isLocked = (role) => {
    const pin = existingPins.find((p) => p.role === role);
    return pin?.locked_until && new Date(pin.locked_until) > new Date();
  };

  return (
    <Card className="p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 rounded-lg bg-primary/10">
          <Shield className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Role-Based PIN Management</h2>
          <p className="text-sm text-muted-foreground">
            Configure unique PINs for each user role
          </p>
        </div>
      </div>

      <div className="space-y-6">
        {DEFAULT_ROLES.map((role) => {
          const pinData = rolePins[role] || {};
          const hasPin = isPinSet(role);
          const locked = isLocked(role);
          const isActive = pinData.is_active !== false;
          const error = errors[role];

          return (
            <div key={role} className="p-4 border rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-medium capitalize">
                    {role === 'scheduling_purchase_orderer' ? 'Scheduling & Purchase Orderer' : role.replace(/_/g, ' ')}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {hasPin ? (
                      <>
                        <span className={locked ? 'text-destructive' : 'text-emerald-600'}>
                          {locked ? 'Locked' : isActive ? 'Active' : 'Inactive'}
                        </span>
                        {pinData.failed_attempts > 0 && (
                          <span>• {pinData.failed_attempts} failed attempts</span>
                        )}
                      </>
                    ) : (
                      <span className="text-amber-600">Not configured</span>
                    )}
                  </div>
                </div>
                <div className="flex gap-2">
                  {hasPin && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleActiveMutation.mutate({ role, isActive })}
                      >
                        {isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                      {locked && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => resetAttemptsMutation.mutate(role)}
                        >
                          <Unlock className="w-4 h-4" />
                          Unlock
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const pin = document.getElementById(`pin-${role}`)?.value;
                  const confirmPin = document.getElementById(`confirm-${role}`)?.value;
                  handleSubmit(role, pin, confirmPin);
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor={`pin-${role}`}>PIN</Label>
                    <Input
                      id={`pin-${role}`}
                      type={showPins[role] ? 'text' : 'password'}
                      placeholder={hasPin ? '••••' : 'Enter PIN'}
                      autoComplete="off"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`confirm-${role}`}>Confirm PIN</Label>
                    <Input
                      id={`confirm-${role}`}
                      type={showPins[role] ? 'text' : 'password'}
                      placeholder={hasPin ? '••••' : 'Confirm PIN'}
                      autoComplete="off"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id={`show-${role}`}
                    checked={showPins[role] || false}
                    onChange={(e) =>
                      setShowPins((prev) => ({ ...prev, [role]: e.target.checked }))
                    }
                    className="rounded border-gray-300"
                  />
                  <Label htmlFor={`show-${role}`} className="text-sm font-normal cursor-pointer">
                    Show PIN
                  </Label>
                </div>

                {error && (
                  <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-2 rounded">
                    <AlertCircle className="w-4 h-4" />
                    {error}
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={saveMutation.isPending}
                  size="sm"
                  className="gap-2"
                >
                  <Save className="w-4 h-4" />
                  {saveMutation.isPending ? 'Saving...' : hasPin ? 'Update PIN' : 'Set PIN'}
                </Button>
              </form>
            </div>
          );
        })}
      </div>

      <div className="mt-6 pt-6 border-t">
        <p className="text-xs text-muted-foreground">
          <strong>Note:</strong> Each role will have its own unique PIN. Users will be prompted to enter their role-specific PIN after login.
        </p>
      </div>
    </Card>
  );
}