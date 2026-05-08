import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { UserCircle, Save, Loader2, Mail, CheckCircle2, Link2 } from 'lucide-react';
import { toast } from 'sonner';

export default function Profile() {
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    email_signature: '',
  });
  const [saving, setSaving] = useState(false);
  const [outlookConnected, setOutlookConnected] = useState(false);
  const [checkingOutlook, setCheckingOutlook] = useState(true);

  useEffect(() => {
    base44.auth.me().then(u => {
      if (u) {
        setUser(u);
        setForm({
          full_name: u.full_name || '',
          phone: u.phone || '',
          email_signature: u.email_signature || '',
        });
      }
    });
    checkOutlookConnection();
  }, []);

  const checkOutlookConnection = async () => {
    try {
      // Try calling a function that requires the Outlook connection to check if it's authorized
      await base44.functions.invoke('getPublicQuoteData', {});
      setOutlookConnected(true);
    } catch {
      setOutlookConnected(false);
    } finally {
      setCheckingOutlook(false);
    }
  };

  const handleConnectOutlook = async () => {
    try {
      const url = await base44.connectors.connectAppUser('69fe47d47271a0db3c7ddfda');
      const popup = window.open(url, '_blank');
      const timer = setInterval(() => {
        if (!popup || popup.closed) {
          clearInterval(timer);
          checkOutlookConnection();
        }
      }, 500);
    } catch (error) {
      toast.error('Failed to connect Outlook');
    }
  };

  const handleDisconnectOutlook = async () => {
    try {
      await base44.connectors.disconnectAppUser('69fe47d47271a0db3c7ddfda');
      setOutlookConnected(false);
      toast.success('Outlook account disconnected');
    } catch (error) {
      toast.error('Failed to disconnect Outlook');
    }
  };

  const handleSave = async () => {
    setSaving(true);
    await base44.auth.updateMe({
      phone: form.phone,
      email_signature: form.email_signature,
    });
    // full_name update goes through the same call
    await base44.auth.updateMe({ full_name: form.full_name });
    setSaving(false);
    toast.success('Profile updated');
  };

  if (!user) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-xl space-y-6">
      <div className="flex items-center gap-3 mb-2">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <UserCircle className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">My Profile</h1>
          <p className="text-sm text-muted-foreground">Update your personal info and email signature</p>
        </div>
      </div>

      <Card className="p-6 space-y-5">
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Display Name</Label>
          <Input
            value={form.full_name}
            onChange={e => setForm(p => ({ ...p, full_name: e.target.value }))}
            placeholder="Your full name"
          />
        </div>

        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Email</Label>
          <Input value={user.email || ''} readOnly className="bg-muted/50 text-muted-foreground" />
          <p className="text-xs text-muted-foreground mt-1">Email cannot be changed here.</p>
        </div>

        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Phone</Label>
          <Input
            value={form.phone}
            onChange={e => setForm(p => ({ ...p, phone: e.target.value }))}
            placeholder="(555) 555-5555"
          />
        </div>

        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Email Signature (for quotes & contracts)</Label>
          <Textarea
            value={form.email_signature}
            onChange={e => setForm(p => ({ ...p, email_signature: e.target.value }))}
            placeholder={`e.g.\n${user.full_name || 'Your Name'}\nTriCoast Renovations\n(555) 555-5555`}
            rows={5}
          />
          <p className="text-xs text-muted-foreground mt-1">This will appear at the bottom of emails you send from quotes.</p>
        </div>

        <Button onClick={handleSave} disabled={saving} className="w-full gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? 'Saving...' : 'Save Profile'}
        </Button>
        </Card>

        <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-primary" />
          <h2 className="font-semibold">Email Connection</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Connect your Outlook account to send quotes and contracts from your personal email address.
        </p>

        {checkingOutlook ? (
          <div className="flex items-center gap-2 py-2">
            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            <span className="text-sm text-muted-foreground">Checking connection...</span>
          </div>
        ) : (
          <div className="flex items-center justify-between p-4 rounded-lg bg-muted/50">
            <div className="flex items-center gap-3">
              {outlookConnected ? (
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span className="text-sm font-medium text-emerald-700">Connected</span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Link2 className="w-5 h-5 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Not connected</span>
                </div>
              )}
            </div>
            <Button
              onClick={outlookConnected ? handleDisconnectOutlook : handleConnectOutlook}
              variant={outlookConnected ? 'destructive' : 'default'}
              size="sm"
            >
              {outlookConnected ? 'Disconnect' : 'Connect Outlook'}
            </Button>
          </div>
        )}
        </Card>
        </div>
        );
        }