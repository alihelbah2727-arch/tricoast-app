import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { useCurrentUser } from '@/lib/useCurrentUser';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { UserCircle, Save, Loader2, Mail, CheckCircle2, RefreshCw, XCircle, Search, Lock, Eye, EyeOff, AlertTriangle, Ticket, TrendingUp, DollarSign, Target, Award, FileText, ListChecks, Upload, Trash2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { format } from 'date-fns';
import { toast } from 'sonner';
import OutlookConnectionCard from '@/components/profile/OutlookConnectionCard';
import AccountDeletionSection from '@/components/profile/AccountDeletionSection';
import LanguageSelector from '@/components/LanguageSelector';
import { useLanguage } from '@/lib/LanguageContext';

const TYPE_LABELS = { quote: 'Quote', contract: 'Contract', general: 'General' };
const TYPE_COLORS = { quote: 'bg-blue-50 text-blue-700', contract: 'bg-purple-50 text-purple-700', general: 'bg-slate-50 text-slate-700' };

export default function Profile() {
  const { t, canUseFrench } = useLanguage();
  const [user, setUser] = useState(null);
  const [emailSearch, setEmailSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [form, setForm] = useState({
    display_name: '',
    phone: '',
    email_signature: '',
    signature_image_url: '',
  });
  const [uploadingSig, setUploadingSig] = useState(false);
  const [saving, setSaving] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [changingPassword, setChangingPassword] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [activeTab, setActiveTab] = useState('profile');
  // Shared auth state — the profile screen reuses the one app-wide user record
  // instead of re-fetching /me on every mount.
  const { user: sessionUser } = useCurrentUser();
  useEffect(() => {
    if (!sessionUser) return;
    setUser(sessionUser);
    setForm({
      display_name: sessionUser.display_name || sessionUser.full_name || '',
      phone: sessionUser.phone || '',
      email_signature: sessionUser.email_signature || '',
      signature_image_url: sessionUser.signature_image_url || '',
    });
  }, [sessionUser]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await base44.auth.updateMe({
        phone: form.phone,
        email_signature: form.email_signature,
        signature_image_url: form.signature_image_url,
      });
      // full_name is the immutable auth-identity name, so the editable Display
      // Name is stored on display_name via a service-role backend function
      // scoped to this user (auth.updateMe cannot change built-in fields).
      const currentDisplayName = user.display_name || user.full_name || '';
      if (form.display_name !== currentDisplayName) {
        const res = await base44.functions.invoke('updateMyProfile', { display_name: form.display_name });
        if (res.data?.user && res.data.user.display_name !== undefined) {
          setUser(u => ({ ...u, display_name: res.data.user.display_name }));
        }
      }
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err.message || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadSignature = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Please select an image file'); return; }
    setUploadingSig(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      setForm(p => ({ ...p, signature_image_url: file_url }));
      toast.success('Signature image uploaded — Save Profile to apply');
    } catch (err) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploadingSig(false);
      e.target.value = '';
    }
  };

  const handleChangePassword = async () => {
    if (!passwordForm.current_password || !passwordForm.new_password || !passwordForm.confirm_password) {
      toast.error('Please fill in all password fields');
      return;
    }
    if (passwordForm.new_password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    if (passwordForm.new_password !== passwordForm.confirm_password) {
      toast.error('New passwords do not match');
      return;
    }
    setChangingPassword(true);
    try {
      await base44.functions.invoke('changePassword', {
        current_password: passwordForm.current_password,
        new_password: passwordForm.new_password,
      });
      setPasswordForm({ current_password: '', new_password: '', confirm_password: '' });
      toast.success('Password changed successfully');
    } catch (error) {
      toast.error(error.message || 'Failed to change password');
    } finally {
      setChangingPassword(false);
    }
  };

  const { data: emailLogs = [], isLoading: logsLoading, refetch: refetchLogs } = useQuery({
    queryKey: ['profile-email-logs', user?.email],
    queryFn: () => base44.entities.EmailLog.filter({ sent_by_email: user?.email }, '-created_date', 200),
    enabled: !!user?.email,
  });

  const { data: openEscalations = [] } = useQuery({
    queryKey: ['profile-escalations', user?.email],
    queryFn: () => base44.entities.Escalation.filter({ status: { $in: ['Open', 'In Progress'] } }, '-date_raised', 10),
    enabled: !!user?.email,
  });

  const { data: openTickets = [] } = useQuery({
    queryKey: ['profile-tickets', user?.email],
    queryFn: () => base44.entities.SupportTicket.filter({ status: { $in: ['open', 'in_progress'] } }, '-created_date', 10),
    enabled: !!user?.email,
  });

  const myEscalations = openEscalations.filter(e => e.assigned_to === user?.email || e.assigned_to === user?.full_name);
  const myTickets = openTickets.filter(t => t.reporter_email === user?.email);
  const hasItems = myEscalations.length > 0 || myTickets.length > 0;

  // Lead stats are counted by the read — the card only needs the numbers.
  const { data: leadStats } = useQuery({
    queryKey: ['profile-leads-stats', user?.email],
    queryFn: async () => {
      const [total, noOpportunity, sold] = await Promise.all([
        base44.entities.Lead.count({ assigned_to_email: user.email }),
        base44.entities.Lead.count({ assigned_to_email: user.email, status: 'No Opportunity' }),
        base44.entities.Lead.count({ assigned_to_email: user.email, status: 'Sold' }),
      ]);
      return { total, noOpportunity, sold };
    },
    enabled: !!user?.email,
  });

  // Sold value is totalled by the read: quotes priced by subtotal, plus the few
  // that only carry a total. The active pipeline is a count.
  const { data: quoteStats } = useQuery({
    queryKey: ['profile-quotes-stats', user?.email],
    queryFn: async () => {
      const soldQuery = { sales_rep_email: user.email, status: { $in: ['Sold', 'Sold Paid in Full'] } };
      const [priced, totalOnly, active] = await Promise.all([
        base44.entities.Quote.aggregate({ query: { ...soldQuery, subtotal: { $gt: 0 } }, sum: ['subtotal'] }),
        base44.entities.Quote.aggregate({
          query: { ...soldQuery, $or: [{ subtotal: { $lte: 0 } }, { subtotal: { $exists: false } }] },
          sum: ['total'],
        }),
        base44.entities.Quote.count({ sales_rep_email: user.email, status: { $in: ['New', 'Pending', 'Sent'] } }),
      ]);
      return {
        totalSales: (priced.rows?.[0]?.sum_subtotal || 0) + (totalOnly.rows?.[0]?.sum_total || 0),
        activeQuotes: active,
      };
    },
    enabled: !!user?.email,
  });

  const totalLeads = leadStats?.total || 0;
  const noOpportunity = leadStats?.noOpportunity || 0;
  const validLeads = totalLeads - noOpportunity;
  const convertedLeads = leadStats?.sold || 0;
  const conversionRate = validLeads > 0 ? ((convertedLeads / validLeads) * 100).toFixed(1) : 0;
  const totalSales = quoteStats?.totalSales || 0;
  const activeQuotes = quoteStats?.activeQuotes || 0;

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
    <div className="w-full space-y-6">
      <div className="flex items-center gap-3 mb-2">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <UserCircle className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">{t('profile.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('profile.preferences')}</p>
        </div>
      </div>

      {/* Interface language — offered in Quebec only, where French is available */}
      {canUseFrench && (
        <Card className="p-6">
          <LanguageSelector variant="block" />
        </Card>
      )}

      {/* Individual Performance KPI Cards - Only for consultants (user role) */}
      {user.role === 'user' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-blue-50">
                  <Target className="w-4 h-4 text-blue-600" />
                </div>
                <p className="text-xs text-muted-foreground font-medium">Total Leads</p>
              </div>
              <p className="text-2xl font-bold">{totalLeads}</p>
            </div>
          </Card>

          <Card className="p-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-emerald-50">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                </div>
                <p className="text-xs text-muted-foreground font-medium">Conversion</p>
              </div>
              <p className="text-2xl font-bold">{conversionRate}%</p>
            </div>
          </Card>

          <Card className="p-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-orange-50">
                  <DollarSign className="w-4 h-4 text-orange-600" />
                </div>
                <p className="text-xs text-muted-foreground font-medium">Total Sales</p>
              </div>
              <p className="text-2xl font-bold">${(totalSales / 1000).toFixed(1)}k</p>
            </div>
          </Card>

          <Card className="p-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-purple-50">
                  <Award className="w-4 h-4 text-purple-600" />
                </div>
                <p className="text-xs text-muted-foreground font-medium">Active Quotes</p>
              </div>
              <p className="text-2xl font-bold">{activeQuotes}</p>
            </div>
          </Card>
        </div>
      )}

      {/* Tabs Navigation */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="profile" className="gap-2">
            <UserCircle className="w-4 h-4" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="password" className="gap-2">
            <Lock className="w-4 h-4" />
            Password
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-2">
            <FileText className="w-4 h-4" />
            Email Logs
          </TabsTrigger>
          <TabsTrigger value="tasks" className="gap-2">
            <ListChecks className="w-4 h-4" />
            Tasks
            {hasItems && (
              <Badge className="ml-1 h-5 w-5 rounded-full bg-amber-500 text-white p-0 text-xs flex items-center justify-center">
                {myEscalations.length + myTickets.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* Profile Tab */}
        <TabsContent value="profile" className="mt-4">
          <Card className="p-6 space-y-5">
        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Display Name</Label>
          <Input
            value={form.display_name}
            onChange={e => setForm(p => ({ ...p, display_name: e.target.value }))}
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
          <Label className="text-xs text-muted-foreground mb-1.5 block">Email Signature (quotes, contracts, scopes & POs)</Label>
          <Textarea
            value={form.email_signature}
            onChange={e => setForm(p => ({ ...p, email_signature: e.target.value }))}
            placeholder={`e.g.\n${user.full_name || 'Your Name'}\nTriCoast Renovations\n(555) 555-5555`}
            rows={5}
          />
          <p className="text-xs text-muted-foreground mt-1">Added automatically to the bottom of the quote, contract, scope and purchase order emails you send.</p>
        </div>

        {form.email_signature && (
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">Preview</Label>
            <div className="border rounded-lg p-4 bg-white">
              <div className="border-t border-gray-200 pt-4 text-sm text-gray-700 whitespace-pre-line font-sans">
                {form.email_signature}
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-1">This is how your signature will appear in quote emails.</p>
          </div>
        )}

        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Signature Image (branded email footer)</Label>
          <p className="text-xs text-muted-foreground mb-2">Upload a branded signature image — it will be appended to the bottom of emails you send from the system (quotes, contracts, POs, scope, etc.).</p>
          {form.signature_image_url ? (
            <div className="flex items-start gap-3">
              <div className="relative inline-block">
                <img src={form.signature_image_url} alt="Signature preview" className="max-h-40 border rounded-lg bg-white" />
                <button
                  type="button"
                  onClick={() => setForm(p => ({ ...p, signature_image_url: '' }))}
                  className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 hover:bg-red-600 shadow"
                  title="Remove signature image"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <div className="pt-1">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                  FinanceIt
                </span>
                <p className="text-[11px] text-muted-foreground mt-1.5 max-w-[160px]">Financing program QR card — appended to outgoing emails.</p>
              </div>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-muted-foreground/30 rounded-lg p-6 cursor-pointer hover:bg-muted/40">
              {uploadingSig ? <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /> : <Upload className="w-5 h-5 text-muted-foreground" />}
              <span className="text-xs text-muted-foreground">{uploadingSig ? 'Uploading...' : 'Click to upload signature image (PNG/JPG)'}</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleUploadSignature} />
            </label>
          )}
        </div>

            <Button onClick={handleSave} disabled={saving} className="w-full gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? 'Saving...' : 'Save Profile'}
            </Button>
          </Card>

          <OutlookConnectionCard />
        </TabsContent>

        {/* Password Tab */}
        <TabsContent value="password" className="mt-4">
          <Card className="p-6 space-y-5">
        <div className="flex items-center gap-3 mb-2">
          <div className="p-2.5 rounded-xl bg-primary/10">
            <Lock className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h2 className="font-semibold">Change Password</h2>
            <p className="text-sm text-muted-foreground">Update your account password</p>
          </div>
        </div>

        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Current Password</Label>
          <div className="relative">
            <Input
              type={showCurrentPassword ? 'text' : 'password'}
              value={passwordForm.current_password}
              onChange={e => setPasswordForm(p => ({ ...p, current_password: e.target.value }))}
              placeholder="Enter current password"
            />
            <button
              type="button"
              onClick={() => setShowCurrentPassword(!showCurrentPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">New Password</Label>
          <div className="relative">
            <Input
              type={showNewPassword ? 'text' : 'password'}
              value={passwordForm.new_password}
              onChange={e => setPasswordForm(p => ({ ...p, new_password: e.target.value }))}
              placeholder="Enter new password"
            />
            <button
              type="button"
              onClick={() => setShowNewPassword(!showNewPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-xs text-muted-foreground mt-1">Minimum 8 characters</p>
        </div>

        <div>
          <Label className="text-xs text-muted-foreground mb-1.5 block">Confirm New Password</Label>
          <div className="relative">
            <Input
              type={showConfirmPassword ? 'text' : 'password'}
              value={passwordForm.confirm_password}
              onChange={e => setPasswordForm(p => ({ ...p, confirm_password: e.target.value }))}
              placeholder="Confirm new password"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

            <Button onClick={handleChangePassword} disabled={changingPassword} className="w-full gap-2" variant="outline">
              {changingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
              {changingPassword ? 'Changing...' : 'Change Password'}
            </Button>
          </Card>
        </TabsContent>

        {/* Email Logs Tab */}
        <TabsContent value="logs" className="mt-4">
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
        </TabsContent>

        {/* Tasks Tab */}
        <TabsContent value="tasks" className="mt-4">
          {hasItems ? (
            <Card className="p-5 border-amber-200 bg-amber-50/50">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <h2 className="font-semibold text-amber-900">Requires Your Attention</h2>
                <Badge className="ml-auto bg-amber-100 text-amber-800">{myEscalations.length + myTickets.length}</Badge>
              </div>
              <div className="space-y-2">
                {myEscalations.map(esc => (
                  <div key={esc.id} className="flex items-start gap-2 text-sm">
                    <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-medium text-amber-900">{esc.title}</p>
                      <p className="text-amber-700 text-xs">{esc.customer_name} • {esc.priority} priority</p>
                    </div>
                  </div>
                ))}
                {myTickets.map(ticket => (
                  <div key={ticket.id} className="flex items-start gap-2 text-sm">
                    <Ticket className="w-4 h-4 text-amber-600 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-medium text-amber-900">{ticket.type === 'bug' ? 'Bug Report' : 'Support Request'}</p>
                      <p className="text-amber-700 text-xs truncate">{ticket.message}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : (
            <Card className="p-8">
              <div className="flex flex-col items-center justify-center text-center">
                <CheckCircle2 className="w-12 h-12 text-emerald-500 mb-3" />
                <h3 className="font-semibold text-lg">All Caught Up!</h3>
                <p className="text-muted-foreground text-sm mt-1">No pending tasks or escalations require your attention.</p>
              </div>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Account Deletion — App Store compliance (admin only) */}
      {user?.role === 'admin' && <AccountDeletionSection userEmail={user?.email} />}
    </div>
  );
}