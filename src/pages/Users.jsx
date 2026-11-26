import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Search, Users, Plus, Trash2, ExternalLink, X, LockOpen, MapPin, KeyRound, Mail, ArrowRight, UserCheck } from 'lucide-react';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';
import UserReportingCards from '@/components/users/UserReportingCards';
import UserAdminMenu from '@/components/users/UserAdminMenu';
import { invalidateAllUserLists } from '@/lib/userQueryKeys';
import { canUseFrench } from '@/lib/i18n/languageState';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { format } from 'date-fns';

const REGIONS = ['GTA', 'Ontario', 'Alberta', 'Calgary', 'Edmonton', 'British Columbia', 'Manitoba', 'Saskatchewan', 'Quebec', 'Atlantic'];

export default function UsersPage() {
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'admin';
  const [search, setSearch] = useState('');
  const [filterRegion, setFilterRegion] = useState('All');
  const [filterRole, setFilterRole] = useState('All');
  const [inviteDialog, setInviteDialog] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteRegion, setInviteRegion] = useState('');
  const [inviteRole, setInviteRole] = useState('user');
  const [inviting, setInviting] = useState(false);
  const [sendingReset, setSendingReset] = useState(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState(null); // user object
  const [pendingOpen, setPendingOpen] = useState(false);

  const handleSendPasswordReset = async (userEmail) => {
    setSendingReset(userEmail);
    try {
      await base44.auth.resetPasswordRequest(userEmail);
      toast.success(`Password reset email sent to ${userEmail}`);
    } catch (e) {
      toast.error('Failed to send reset email');
    } finally {
      setSendingReset(null);
    }
  };

  const queryClient = useQueryClient();

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['users', 'full'],
    queryFn: async () => {
      const res = await base44.functions.invoke('listAllUsers', {});
      return res.data?.users || [];
    },
    staleTime: 0,
  });

  const { data: lockouts = [] } = useQuery({
    queryKey: ['pinLockouts'],
    queryFn: () => base44.entities.PINLockout.filter({ is_active: true }),
  });

  const { data: stores = [] } = useQuery({
    queryKey: ['sharepoint-stores'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getSharePointStores', {});
      return (res.data?.items || []).map(s => ({ store_number: s.StoreNumber, store_name: s.StoreName }));
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.functions.invoke('adminUpdateUser', { userId: id, data }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  // Roles, commission, pricing adjustments and approval flags decide what a
  // person can do and earn, so the server accepts them from an admin only.
  // Stopping it here too means the control explains itself instead of failing.
  const adminOnlyUpdate = (id, data) => {
    if (!isAdmin) {
      toast.error('Only an admin can change roles, commission, pricing adjustments or approval flags.');
      return;
    }
    updateMutation.mutate({ id, data });
  };

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.User.delete(id),
    onSuccess: () => {
      // Invalidate every user-backed dropdown / list across the app so the
      // deleted user disappears from all active pickers and sections at once,
      // while historical record attribution is preserved unchanged.
      invalidateAllUserLists(queryClient);
      toast.success('User removed');
    },
  });

  const handleUnlockUser = async (userEmail) => {
    const userLockouts = lockouts.filter(l => l.user_email === userEmail);
    for (const lockout of userLockouts) {
      await base44.entities.PINLockout.update(lockout.id, { is_active: false });
    }
    queryClient.invalidateQueries({ queryKey: ['pinLockouts'] });
    toast.success(`${userEmail} has been unlocked`);
  };

  const ROLE_KEYS = {
    'Admin': 'admin', 'User': 'user', 'Consultant': 'user', 'Sales Manager': 'sales_manager',
    'Finance': 'finance', 'Scheduling': 'scheduling', 'PO Orderer': 'po_orderer',
    'Contract Admin': 'contract_admin', 'Data Admin': 'data_admin',
    'Project Manager': 'project_manager', 'Senior Project Manager': 'senior_project_manager',
    'Operations Manager': 'operations_manager', 'Contractor': 'contractor', 'Subcontractor': 'subcontractor',
  };

  const filtered = users.filter(user => {
    const matchSearch = !search || 
      user.email?.toLowerCase().includes(search.toLowerCase()) ||
      user.full_name?.toLowerCase().includes(search.toLowerCase());
    const matchRegion = filterRegion === 'All' || user.region === filterRegion;
    const matchRole = filterRole === 'All' || user.role === (ROLE_KEYS[filterRole] || filterRole);
    return matchSearch && matchRegion && matchRole;
  });

  // Users invited but not yet signed in — drives the Pending Sign-in drilldown
  const pendingUsers = useMemo(
    () => users.filter(u => !u.first_sign_in_date)
      .sort((a, b) => new Date(b.created_date || 0) - new Date(a.created_date || 0)),
    [users]
  );

  const handleInvite = async () => {
    if (!inviteEmail || !inviteRegion) {
      toast.error('Please fill in all fields');
      return;
    }

    setInviting(true);
    try {
      // inviteUser only accepts 'user' or 'admin'; role is updated separately below
      const platformRole = inviteRole === 'admin' ? 'admin' : 'user';
      await base44.users.inviteUser(inviteEmail, platformRole);

      // Retry loop to find the newly created user record (can take up to ~20s to appear)
      let invitedUser = null;
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 1000));
        const found = await base44.entities.User.filter({ email: inviteEmail });
        if (found.length > 0) { invitedUser = found[0]; break; }
      }

      if (invitedUser) {
        // Record who sent the invite so the Users table can show it later.
        const me = await base44.auth.me().catch(() => null);
        await base44.entities.User.update(invitedUser.id, {
          region: inviteRegion,
          phone: invitePhone,
          role: inviteRole,
          invited_by_email: me?.email || '',
          invited_by_name: me?.full_name || me?.email || '',
          invited_at: new Date().toISOString(),
        });
      }

      await queryClient.invalidateQueries({ queryKey: ['users'] });
      setInviteEmail('');
      setInvitePhone('');
      setInviteRegion('');
      setInviteRole('user');
      setInviteDialog(false);
      toast.success(invitedUser
        ? `Invite sent to ${inviteEmail} — now in Pending Sign-in`
        : `Invite sent to ${inviteEmail} — will appear in Pending Sign-in shortly`);
    } catch (error) {
      toast.error('Failed to send invite');
      console.error(error);
    } finally {
      setInviting(false);
    }
  };

  const handleUpdateRegion = (userId, newRegion) => {
    updateMutation.mutate({ id: userId, data: { region: newRegion } });
  };

  const handleUpdateRole = (userId, newRole) => {
    adminOnlyUpdate(userId, { role: newRole });
  };

  // Additional roles the user can switch to themselves (User.available_roles).
  const ROLE_LABELS = {
    admin: 'Admin', user: 'Consultant', sales_manager: 'Sales Manager',
    scheduling: 'Scheduling', po_orderer: 'PO Orderer', contractor: 'Contractor',
    subcontractor: 'Subcontractor', finance: 'Finance', data_admin: 'Data Admin',
    project_manager: 'Project Manager', senior_project_manager: 'Senior PM',
    operations_manager: 'Operations Manager',
    contract_admin: 'Contract Admin',
  };

  const handleAddRole = (userId, role, currentRoles, currentMainRole) => {
    if (!role || role === currentMainRole || currentRoles.includes(role)) return;
    adminOnlyUpdate(userId, { available_roles: [...currentRoles, role] });
  };

  const handleRemoveRole = (userId, role, currentRoles) => {
    adminOnlyUpdate(userId, { available_roles: currentRoles.filter(r => r !== role) });
  };

  const handleUpdateCommissionRate = (userId, newRate) => {
    if (newRate === '' || newRate === null) return;
    const rate = parseFloat(newRate);
    if (rate > 0) {
      adminOnlyUpdate(userId, { commission_rate: rate });
    }
  };

  const formatName = (name) => {
    if (!name) return '';
    return name.replace(/\./g, ' ')
      .split(' ')
      .filter(Boolean)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  };

  const handleUpdatePriceAdjustment = (userId, value) => {
    if (value === '' || value === null) return;
    adminOnlyUpdate(userId, { service_price_adjustment_pct: parseFloat(value) || 0 });
  };

  const handleAddStore = (userId, storeNum, currentStores) => {
    if (!storeNum || currentStores.includes(storeNum)) return;
    updateMutation.mutate({ id: userId, data: { assigned_stores: [...currentStores, storeNum] } });
  };

  const handleRemoveStore = (userId, storeNum, currentStores) => {
    updateMutation.mutate({ id: userId, data: { assigned_stores: currentStores.filter(s => s !== storeNum) } });
  };

  const handleAddDistrict = (userId, district, currentDistricts) => {
    const trimmed = district.trim();
    if (!trimmed || currentDistricts.includes(trimmed)) return;
    updateMutation.mutate({ id: userId, data: { assigned_districts: [...currentDistricts, trimmed] } });
  };

  const handleRemoveDistrict = (userId, district, currentDistricts) => {
    updateMutation.mutate({ id: userId, data: { assigned_districts: currentDistricts.filter(d => d !== district) } });
  };

  return (
    <div>
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <Users className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">User Management</h1>
          <div className="flex items-center gap-2">
            <p className="text-sm text-muted-foreground">{users.length} users assigned</p>
            {lockouts.length > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-destructive/10 text-destructive font-medium">
                {lockouts.length} locked out
              </span>
            )}
          </div>
        </div>
      </div>

      <UserReportingCards users={users} activeRoleFilter={filterRole} onRoleFilter={setFilterRole} onPendingClick={() => setPendingOpen(true)} />

      <Card className="p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by email or name..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={filterRegion} onValueChange={setFilterRegion}>
            <SelectTrigger className="w-full sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Regions</SelectItem>
              {REGIONS.map(region => (
                <SelectItem key={region} value={region}>{region}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={() => setInviteDialog(true)} className="gap-2">
            <Plus className="w-4 h-4" /> Invite User
          </Button>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <Users className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No users found</p>
        </Card>
      ) : (
        <>
        <Card className="overflow-hidden hidden md:block">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Name</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Email</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Phone</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Region</th>
                   <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Assigned Districts</th>
                   <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Role</th>
                   <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Language</th>
                   <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Requires Quote Approval</th>
                   <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Bypass Custom Approval</th>
                   <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Commission %</th>
                   <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Price Adj. %</th>
                   <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Assigned Stores</th>
                   <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Managed Regions</th>
                   <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Date Added</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Last Login</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">First Sign-in</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(user => {
                  const isLocked = lockouts.some(l => l.user_email === user.email);
                  return (
                  <tr key={user.id || user.email} className={`border-b last:border-0 hover:bg-muted/30 transition-colors ${isLocked ? 'bg-destructive/5' : ''}`}>
                    <td className="px-4 py-3 text-sm font-medium">
                      <div className="flex items-center gap-2">
                        <Input
                          defaultValue={formatName(user.display_name || user.full_name || '')}
                          className="h-8 w-40 text-sm font-medium"
                          onBlur={e => {
                            const cleaned = formatName(e.target.value);
                            e.target.value = cleaned;
                            const current = user.display_name || formatName(user.full_name || '');
                            if (cleaned !== current) {
                              updateMutation.mutate({ id: user.id, data: { display_name: cleaned } });
                            }
                          }}
                        />
                        {isLocked && (
                          <button
                            onClick={() => handleUnlockUser(user.email)}
                            className="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded bg-destructive text-destructive-foreground font-medium hover:bg-destructive/80 transition-colors"
                            title="Click to unlock this user"
                          >
                            <LockOpen className="w-3 h-3" /> Locked
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm">{user.email}</td>
                    <td className="px-4 py-3 text-sm">{user.phone || '—'}</td>
                    <td className="px-4 py-3">
                      <Select value={user.region || ''} onValueChange={v => handleUpdateRegion(user.id, v)}>
                        <SelectTrigger className="w-32 h-8 text-xs">
                          <SelectValue placeholder="Assign region" />
                        </SelectTrigger>
                        <SelectContent>
                          {REGIONS.map(region => (
                            <SelectItem key={region} value={region}>{region}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      {user.role === 'scheduling' ? (
                        <div>
                          <div className="flex flex-wrap gap-1 mb-1">
                            {(user.assigned_districts || []).map(d => (
                              <span key={d} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs bg-teal-50 text-teal-700 font-medium">
                                {d}
                                <button onClick={() => handleRemoveDistrict(user.id, d, user.assigned_districts || [])} className="hover:text-destructive">
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </span>
                            ))}
                          </div>
                          <Input
                            placeholder="+ Add district"
                            className="w-32 h-7 text-xs"
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                handleAddDistrict(user.id, e.target.value, user.assigned_districts || []);
                                e.target.value = '';
                              }
                            }}
                          />
                        </div>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <Select value={user.role || 'user'} onValueChange={v => handleUpdateRole(user.id, v)}>
                       <SelectTrigger className="w-32 h-8 text-xs">
                         <SelectValue />
                       </SelectTrigger>
                       <SelectContent>
                         <SelectItem value="admin">Admin</SelectItem>
                         <SelectItem value="user">User</SelectItem>
                         <SelectItem value="sales_manager">Sales Manager</SelectItem>
                         <SelectItem value="finance">Finance</SelectItem>
                         <SelectItem value="scheduling">Scheduling</SelectItem>
                         <SelectItem value="po_orderer">PO Orderer</SelectItem>
                         <SelectItem value="contract_admin">Contract Admin</SelectItem>
                          <SelectItem value="data_admin">Data Admin</SelectItem>
                            <SelectItem value="project_manager">Project Manager</SelectItem>
                            <SelectItem value="senior_project_manager">Senior Project Manager</SelectItem>
                            <SelectItem value="operations_manager">Operations Manager</SelectItem>
                            <SelectItem value="subcontractor">Subcontractor</SelectItem>
                            </SelectContent>
                            </Select>
                            {/* Additional roles the user can switch to themselves (set by admins) */}
                            <div className="mt-1.5 flex flex-wrap gap-1 max-w-[180px]">
                              {(user.available_roles || []).filter(r => r !== user.role).map(r => (
                                <span key={r} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs bg-blue-50 text-blue-700 font-medium">
                                  {ROLE_LABELS[r] || r}
                                  <button onClick={() => handleRemoveRole(user.id, r, user.available_roles || [])} className="hover:text-destructive">
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                </span>
                              ))}
                            </div>
                            <Select onValueChange={v => handleAddRole(user.id, v, user.available_roles || [], user.role)}>
                              <SelectTrigger className="w-32 h-7 text-xs mt-1">
                                <SelectValue placeholder="+ Add switchable role" />
                              </SelectTrigger>
                              <SelectContent>
                                {Object.keys(ROLE_LABELS).filter(r => r !== user.role && !(user.available_roles || []).includes(r)).map(r => (
                                  <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            </td>
                            <td className="px-4 py-3">
                            {/* French exists in Quebec only, so only a Quebec row can be set to it. */}
                            {canUseFrench(user.region) ? (
                              <Select value={user.language || 'fr'} onValueChange={v => updateMutation.mutate({ id: user.id, data: { language: v } })}>
                                <SelectTrigger className="w-24 h-8 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="en">🇨🇦 English</SelectItem>
                                  <SelectItem value="fr">🇫🇷 French</SelectItem>
                                </SelectContent>
                              </Select>
                            ) : (
                              <span className="text-xs text-muted-foreground">English</span>
                            )}
                          </td>
                    <td className="px-4 py-3">
                     <Switch
                       checked={!!user.requires_quote_approval}
                       onCheckedChange={v => adminOnlyUpdate(user.id, { requires_quote_approval: v })}
                       disabled={!isAdmin}
                       title="Require admin approval before this user can send quotes"
                     />
                    </td>
                    <td className="px-4 py-3">
                     <Switch
                       checked={!!user.can_bypass_custom_approval}
                       onCheckedChange={v => adminOnlyUpdate(user.id, { can_bypass_custom_approval: v })}
                       disabled={!isAdmin}
                       title="Allow this rep to bypass custom line item approval"
                     />
                    </td>
                    <td className="px-4 py-3">
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        placeholder="9"
                        defaultValue={user.commission_rate ?? 9}
                        className="w-20 h-8 text-xs"
                        onBlur={e => handleUpdateCommissionRate(user.id, e.target.value)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Input
                        type="number"
                        step="0.5"
                        placeholder="0"
                        defaultValue={user.service_price_adjustment_pct ?? 0}
                        className="w-20 h-8 text-xs"
                        onBlur={e => handleUpdatePriceAdjustment(user.id, e.target.value)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1 mb-1">
                        {(user.assigned_stores || []).map(sNum => (
                          <span key={sNum} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs bg-secondary/10 text-secondary font-medium">
                            #{sNum}
                            <button onClick={() => handleRemoveStore(user.id, sNum, user.assigned_stores || [])} className="hover:text-destructive">
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <Select onValueChange={v => handleAddStore(user.id, v, user.assigned_stores || [])}>
                        <SelectTrigger className="w-32 h-7 text-xs">
                          <SelectValue placeholder="+ Add store" />
                        </SelectTrigger>
                        <SelectContent>
                          {stores.filter(s => !(user.assigned_stores || []).includes(s.store_number)).map(s => (
                            <SelectItem key={s.store_number} value={s.store_number}>#{s.store_number} – {s.store_name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      {user.role === 'sales_manager' ? (
                        <div>
                          <div className="flex flex-wrap gap-1 mb-1">
                            {(user.managed_regions || []).map(r => (
                              <span key={r} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs bg-purple-50 text-purple-700 font-medium">
                                <MapPin className="w-2.5 h-2.5" />
                                {r}
                                <button onClick={() => {
                                  const updated = (user.managed_regions || []).filter(reg => reg !== r);
                                  adminOnlyUpdate(user.id, { managed_regions: updated });
                                }} className="hover:text-destructive">
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </span>
                            ))}
                          </div>
                          <Select onValueChange={v => {
                            const current = user.managed_regions || [];
                            if (!current.includes(v)) {
                              updateMutation.mutate({ id: user.id, data: { managed_regions: [...current, v] } });
                            }
                          }}>
                            <SelectTrigger className="w-40 h-7 text-xs">
                              <SelectValue placeholder="+ Add region" />
                            </SelectTrigger>
                            <SelectContent>
                              {REGIONS.filter(r => !(user.managed_regions || []).includes(r)).map(r => (
                                <SelectItem key={r} value={r}>{r}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                     {user.created_date ? format(new Date(user.created_date), 'MMM d, yyyy') : '—'}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {user.last_login_date ? (() => {
                        const days = Math.floor((new Date() - new Date(user.last_login_date)) / (1000 * 60 * 60 * 24));
                        const color = days <= 7 ? 'bg-emerald-50 text-emerald-700' : days <= 30 ? 'bg-amber-50 text-amber-600' : 'bg-red-50 text-red-600';
                        const label = days === 0 ? 'Today' : days === 1 ? '1 day ago' : `${days} days ago`;
                        return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${color}`}>{label}</span>;
                      })() : <span className="text-xs text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {user.first_sign_in_date ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                          ✓ {format(new Date(user.first_sign_in_date), 'MMM d, yyyy')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-600">
                          Pending
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-primary"
                        title="View profile"
                        onClick={() => navigate(`/sales-rep/${encodeURIComponent(user.email)}`)}
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-amber-600"
                        title="Send password reset email"
                        disabled={sendingReset === user.email}
                        onClick={() => handleSendPasswordReset(user.email)}
                      >
                        <KeyRound className="w-4 h-4" />
                      </Button>
                      <Button
                       variant="ghost"
                       size="icon"
                       className="h-8 w-8 text-muted-foreground hover:text-destructive"
                       onClick={() => setConfirmDeleteUser(user)}
                       disabled={deleteMutation.isPending}
                      >
                       <Trash2 className="w-4 h-4" />
                      </Button>
                      <UserAdminMenu user={user} />
                    </td>
                  </tr>
                );
              })}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Mobile card list */}
        <div className="md:hidden space-y-3">
          {filtered.map(user => {
            const isLocked = lockouts.some(l => l.user_email === user.email);
            return (
              <Card key={user.id || user.email} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm truncate">{formatName(user.display_name || user.full_name || '') || '—'}</p>
                    <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                    <p className="text-xs text-muted-foreground">{user.phone || '—'}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => navigate(`/sales-rep/${encodeURIComponent(user.email)}`)} title="View profile"><ExternalLink className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => setConfirmDeleteUser(user)} title="Delete"><Trash2 className="w-4 h-4" /></Button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-secondary/10 text-secondary font-medium">{ROLE_LABELS[user.role] || user.role}</span>
                  {user.region && <span className="text-muted-foreground">{user.region}</span>}
                  {isLocked && <button onClick={() => handleUnlockUser(user.email)} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-destructive text-destructive-foreground font-medium"><LockOpen className="w-3 h-3" /> Locked</button>}
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t">
                  <span>Added {user.created_date ? format(new Date(user.created_date), 'MMM d, yyyy') : '—'}</span>
                  <span>{user.last_login_date ? format(new Date(user.last_login_date), 'MMM d') : 'Never'}</span>
                </div>
              </Card>
            );
          })}
        </div>
        </>
      )}

      <ConfirmDeleteDialog
        open={!!confirmDeleteUser}
        onConfirm={() => { deleteMutation.mutate(confirmDeleteUser.id); setConfirmDeleteUser(null); }}
        onCancel={() => setConfirmDeleteUser(null)}
        itemName={confirmDeleteUser?.full_name || confirmDeleteUser?.email}
      />

      {/* Pending Sign-in drilldown — users invited but not yet logged in */}
      <Sheet open={pendingOpen} onOpenChange={setPendingOpen}>
        <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
          <SheetHeader className="mb-4">
            <SheetTitle>Pending Sign-in ({pendingUsers.length})</SheetTitle>
          </SheetHeader>
          <p className="text-sm text-muted-foreground mb-4">
            Users who have been sent an invite but haven't completed their first sign-in yet.
          </p>
          {pendingUsers.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-sm">
              <UserCheck className="w-10 h-10 opacity-20 mx-auto mb-3" />
              No pending invitations — everyone has signed in.
            </div>
          ) : (
            <div className="space-y-2">
              {pendingUsers.map(u => (
                <div
                  key={u.id || u.email}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg border hover:bg-muted/40 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{formatName(u.display_name || u.full_name || '') || '—'}</p>
                    <p className="text-xs text-muted-foreground truncate flex items-center gap-1">
                      <Mail className="w-3 h-3" /> {u.email}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {ROLE_LABELS[u.role] || u.role || '—'}
                      {u.region ? ` · ${u.region}` : ''}
                      {u.created_date ? ` · invited ${format(new Date(u.created_date), 'MMM d, yyyy')}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      disabled={sendingReset === u.email}
                      onClick={() => handleSendPasswordReset(u.email)}
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Resend
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      title="View profile"
                      onClick={() => { navigate(`/sales-rep/${encodeURIComponent(u.email)}`); setPendingOpen(false); }}
                    >
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={inviteDialog} onOpenChange={setInviteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite New User</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="user@example.com"
                value={inviteEmail}
                onChange={e => setInviteEmail(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="phone">Phone</Label>
              <Input
                id="phone"
                type="tel"
                placeholder="(555) 123-4567"
                value={invitePhone}
                onChange={e => setInvitePhone(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="region">Region</Label>
              <Select value={inviteRegion} onValueChange={setInviteRegion}>
                <SelectTrigger>
                  <SelectValue placeholder="Select region" />
                </SelectTrigger>
                <SelectContent>
                  {REGIONS.map(region => (
                    <SelectItem key={region} value={region}>{region}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="role">Role</Label>
              <Select value={inviteRole} onValueChange={setInviteRole}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                   <SelectItem value="admin">Admin</SelectItem>
                   <SelectItem value="user">User</SelectItem>
                   <SelectItem value="sales_manager">Sales Manager</SelectItem>
                   <SelectItem value="finance">Finance</SelectItem>
                   <SelectItem value="scheduling">Scheduling</SelectItem>
                   <SelectItem value="po_orderer">PO Orderer</SelectItem>
                   <SelectItem value="contract_admin">Contract Admin</SelectItem>
                   <SelectItem value="data_admin">Data Admin</SelectItem>
                   <SelectItem value="project_manager">Project Manager</SelectItem>
                   <SelectItem value="senior_project_manager">Senior Project Manager</SelectItem>
                   <SelectItem value="subcontractor">Subcontractor</SelectItem>
                   </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteDialog(false)}>Cancel</Button>
            <Button onClick={handleInvite} disabled={inviting}>
              {inviting ? 'Inviting...' : 'Send Invite'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}