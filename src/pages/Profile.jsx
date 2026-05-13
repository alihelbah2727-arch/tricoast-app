import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { UserCircle, Save, Loader2, Mail, CheckCircle2, Link2, RefreshCw, XCircle, Search } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { format } from 'date-fns';
import { toast } from 'sonner';

const TYPE_LABELS = { quote: 'Quote', contract: 'Contract', general: 'General' };
const TYPE_COLORS = { quote: 'bg-blue-50 text-blue-700', contract: 'bg-purple-50 text-purple-700', general: 'bg-slate-50 text-slate-700' };

export default function Profile() {
  const [user, setUser] = useState(null);
  const [emailSearch, setEmailSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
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
    setCheckingOutlook(true);
    try {
      const res = await base44.functions.invoke('getOutlookCalendarEvents', {});
      setOutlookConnected(!!(res?.data?.events));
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

  const { data: emailLogs = [], isLoading: logsLoading, refetch: refetchLogs } = useQuery({
    queryKey: ['profile-email-logs', user?.email],
    queryFn: () => base44.entities.EmailLog.filter({ sent_by_email: user?.email }, '-created_date', 200),
    enabled: !!user?.email,
  });

  const filteredLogs = emailLogs.filter(l => {
    if (typeFilter !== 'all' && l.type !== typeFilter) return false;
    if (statusFilter !== 'all' && l.status !== statusFilter) return false;
    if (emailSearch) {
      const s = emailSearch.toLowerCase();
      return (l.subject || '').toLowerCase().includes(s) || (l.recipients || '').toLowerCase().includes(s) || (l.customer_name || '').toLowerCase().includes(s);
    }
    return true;
  });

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

        {/* Email Logs */}
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-primary" />
              <h2 className="font-semibold">My Email Logs</h2>
            </div>
            <Button variant="outline" size="sm" onClick={() => refetchLogs()} className="gap-2">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-40">
              <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search subject or recipient..." value={emailSearch} onChange={e => setEmailSearch(e.target.value)} className="pl-8 h-9 text-sm" />
            </div>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-32 h-9 text-sm"><SelectValue placeholder="Type" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="quote">Quote</SelectItem>
                <SelectItem value="contract">Contract</SelectItem>
                <SelectItem value="general">General</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-32 h-9 text-sm"><SelectValue placeholder="Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="success">Delivered</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {logsLoading ? (
            <div className="flex justify-center py-8"><div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
          ) : filteredLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No emails found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-xs text-muted-foreground uppercase tracking-wide">
                    <th className="text-left px-3 py-2">Status</th>
                    <th className="text-left px-3 py-2">Type</th>
                    <th className="text-left px-3 py-2">Subject</th>
                    <th className="text-left px-3 py-2">Recipients</th>
                    <th className="text-left px-3 py-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredLogs.map(log => (
                    <React.Fragment key={log.id}>
                      <tr className={`hover:bg-muted/20 cursor-pointer ${log.status === 'failed' ? 'bg-red-50/50' : ''}`} onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}>
                        <td className="px-3 py-2.5">
                          {log.status === 'success' ? (
                            <span className="flex items-center gap-1 text-emerald-600 font-medium text-xs"><CheckCircle2 className="w-3.5 h-3.5" /> Delivered</span>
                          ) : (
                            <span className="flex items-center gap-1 text-red-600 font-medium text-xs"><XCircle className="w-3.5 h-3.5" /> Failed</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${TYPE_COLORS[log.type] || TYPE_COLORS.general}`}>{TYPE_LABELS[log.type] || log.type}</span>
                        </td>
                        <td className="px-3 py-2.5 max-w-xs truncate text-gray-700 text-xs">{log.subject || '—'}</td>
                        <td className="px-3 py-2.5 text-gray-500 text-xs max-w-xs truncate">{log.recipients || '—'}</td>
                        <td className="px-3 py-2.5 text-gray-400 text-xs whitespace-nowrap">{log.created_date ? format(new Date(log.created_date), 'MMM d, yyyy h:mm a') : '—'}</td>
                      </tr>
                      {expandedId === log.id && log.error_details && (
                        <tr className="bg-red-50">
                          <td colSpan={5} className="px-3 py-2">
                            <p className="text-xs font-semibold text-red-700 mb-1">Error Details:</p>
                            <pre className="text-xs text-red-600 whitespace-pre-wrap break-all bg-red-100 rounded p-2">{log.error_details}</pre>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        </div>
        );
        }