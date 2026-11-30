import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Search, UserCircle2, Plus, ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { formatPersonName } from '@/lib/displayName';

const REGIONS = ['GTA', 'Ontario', 'Alberta', 'British Columbia', 'Manitoba', 'Saskatchewan', 'Quebec', 'Atlantic'];

export default function SalesReps() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filterRegion, setFilterRegion] = useState('All');
  const [inviteDialog, setInviteDialog] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteRegion, setInviteRegion] = useState('');
  const [inviting, setInviting] = useState(false);

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: () => base44.entities.User.list('-created_date', 100),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.User.update(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  const salesReps = users.filter(u => u.role === 'user');

  const filtered = salesReps.filter(u => {
    const matchSearch = !search ||
      u.email?.toLowerCase().includes(search.toLowerCase()) ||
      u.full_name?.toLowerCase().includes(search.toLowerCase());
    const matchRegion = filterRegion === 'All' || u.region === filterRegion;
    return matchSearch && matchRegion;
  });

  const handleInvite = async () => {
    if (!inviteEmail || !inviteRegion) {
      toast.error('Please fill in email and region');
      return;
    }
    setInviting(true);
    try {
      await base44.users.inviteUser(inviteEmail, 'user');
      setTimeout(async () => {
        const invited = await base44.entities.User.filter({ email: inviteEmail });
        if (invited.length > 0) {
          await updateMutation.mutateAsync({ id: invited[0].id, data: { region: inviteRegion, phone: invitePhone } });
        }
        queryClient.invalidateQueries({ queryKey: ['users'] });
      }, 1000);
      setInviteEmail(''); setInvitePhone(''); setInviteRegion('');
      setInviteDialog(false);
      toast.success(`Invite sent to ${inviteEmail}`);
    } catch {
      toast.error('Failed to send invite');
    } finally {
      setInviting(false);
    }
  };

  const handleUpdateRegion = (userId, newRegion) => {
    updateMutation.mutate({ id: userId, data: { region: newRegion } });
  };

  const handleUpdateCommissionRate = (userId, value) => {
    const rate = parseFloat(value);
    if (!isNaN(rate)) updateMutation.mutate({ id: userId, data: { commission_rate: rate } });
  };

  const handleUpdatePriceAdjustment = (userId, value) => {
    updateMutation.mutate({ id: userId, data: { service_price_adjustment_pct: parseFloat(value) || 0 } });
  };

  return (
    <div>
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <UserCircle2 className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Consultants</h1>
          <p className="text-sm text-muted-foreground">{salesReps.length} consultants</p>
        </div>
      </div>

      <Card className="p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by name or email..."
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
              {REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button onClick={() => setInviteDialog(true)} className="gap-2">
            <Plus className="w-4 h-4" /> Invite Consultant
          </Button>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <UserCircle2 className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No consultants found</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Name</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Email</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Phone</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Region</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Commission %</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Price Adj. %</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Date Added</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(rep => (
                  <tr key={rep.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 text-sm font-medium">{formatPersonName(rep.full_name) || '—'}</td>
                    <td className="px-4 py-3 text-sm">{rep.email}</td>
                    <td className="px-4 py-3 text-sm">{rep.phone || '—'}</td>
                    <td className="px-4 py-3">
                      <Select value={rep.region || ''} onValueChange={v => handleUpdateRegion(rep.id, v)}>
                        <SelectTrigger className="w-32 h-8 text-xs">
                          <SelectValue placeholder="Assign region" />
                        </SelectTrigger>
                        <SelectContent>
                          {REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      <Input
                        type="number" min="0" max="100" step="0.5"
                        value={rep.commission_rate || 9}
                        onChange={e => handleUpdateCommissionRate(rep.id, e.target.value)}
                        className="w-20 h-8 text-xs"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Input
                        type="number" step="0.5"
                        value={rep.service_price_adjustment_pct ?? 0}
                        onChange={e => handleUpdatePriceAdjustment(rep.id, e.target.value)}
                        className="w-20 h-8 text-xs"
                      />
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {rep.created_date ? format(new Date(rep.created_date), 'MMM d, yyyy') : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Button
                        variant="ghost" size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-primary"
                        onClick={() => navigate(`/sales-rep/${encodeURIComponent(rep.email)}`)}
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Dialog open={inviteDialog} onOpenChange={setInviteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite Consultant</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>Email</Label>
              <Input type="email" placeholder="rep@example.com" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} />
            </div>
            <div>
              <Label>Phone</Label>
              <Input type="tel" placeholder="(555) 123-4567" value={invitePhone} onChange={e => setInvitePhone(e.target.value)} />
            </div>
            <div>
              <Label>Region</Label>
              <Select value={inviteRegion} onValueChange={setInviteRegion}>
                <SelectTrigger><SelectValue placeholder="Select region" /></SelectTrigger>
                <SelectContent>
                  {REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteDialog(false)}>Cancel</Button>
            <Button onClick={handleInvite} disabled={inviting}>{inviting ? 'Inviting...' : 'Send Invite'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}