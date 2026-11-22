import React, { useState, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FileText, Shield, Save, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import UpdateAdoptionPanel from '@/components/settings/UpdateAdoptionPanel';

const ROLES = [
  { key: 'admin', label: 'Admin' },
  { key: 'finance', label: 'Finance' },
  { key: 'scheduling', label: 'Scheduling' },
  { key: 'sales_manager', label: 'Sales Manager' },
  { key: 'user', label: 'User (default)' },
];

const DEFAULT_TIMEOUTS = {
  admin: 120,
  finance: 60,
  scheduling: 60,
  sales_manager: 60,
  user: 30,
};

const SETTINGS_KEY = 'role_session_timeouts';

export default function SecuritySettings() {
  const { toast } = useToast();
  const [timeouts, setTimeouts] = useState(DEFAULT_TIMEOUTS);
  const [settingId, setSettingId] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    base44.entities.AppSettings.filter({ key: SETTINGS_KEY }).then(results => {
      if (results.length > 0) {
        setSettingId(results[0].id);
        try {
          setTimeouts({ ...DEFAULT_TIMEOUTS, ...JSON.parse(results[0].value) });
        } catch {}
      }
    });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const value = JSON.stringify(timeouts);
      if (settingId) {
        await base44.entities.AppSettings.update(settingId, { value });
      } else {
        const created = await base44.entities.AppSettings.create({ key: SETTINGS_KEY, value });
        setSettingId(created.id);
      }
      toast({ title: 'Session timeouts saved' });
    } catch (e) {
      toast({ title: 'Failed to save', variant: 'destructive' });
    }
    setSaving(false);
  };

  return (
    <>
    <Card className="p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 rounded-lg bg-primary/10">
          <Shield className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Security Overview</h2>
          <p className="text-sm text-muted-foreground">
            Role-based PIN authentication is active
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="p-4 bg-muted/50 rounded-lg">
          <h3 className="text-sm font-semibold mb-2">Authentication Flow</h3>
          <p className="text-sm text-muted-foreground">
            Users authenticate with their role-specific PIN after login. Each role (admin, consultant, project_manager, finance, scheduling, purchase_orderer) has its own unique PIN configured in the Role-Based PIN Management section above.
          </p>
        </div>

        <div className="p-4 bg-muted/50 rounded-lg space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-semibold">Inactivity Session Timeouts (minutes)</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ROLES.map(({ key, label }) => (
              <div key={key} className="flex items-center gap-3">
                <label className="text-sm text-muted-foreground w-32 shrink-0">{label}</label>
                <Input
                  type="number"
                  min={1}
                  value={timeouts[key] ?? ''}
                  onChange={e => setTimeouts(prev => ({ ...prev, [key]: Number(e.target.value) }))}
                  className="w-24"
                />
                <span className="text-xs text-muted-foreground">min</span>
              </div>
            ))}
          </div>
          <Button onClick={handleSave} disabled={saving} className="gap-2 mt-2">
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Timeouts'}
          </Button>
        </div>

        <div className="p-4 bg-muted/50 rounded-lg">
          <h3 className="text-sm font-semibold mb-2">Security Features</h3>
          <ul className="text-sm text-muted-foreground list-disc list-inside space-y-1">
            <li>Role-specific PIN verification</li>
            <li>Automatic lockout after failed attempts</li>
            <li>Security audit logging</li>
            <li>Admin-controlled PIN management</li>
          </ul>
        </div>

        <div className="flex gap-2">
          <Link to="/security-logs">
            <Button variant="outline" className="gap-2">
              <FileText className="w-4 h-4" />
              View Security Activity Logs
            </Button>
          </Link>
        </div>
      </div>
    </Card>
    <div className="mt-4">
      <UpdateAdoptionPanel />
    </div>
    </>
  );
}