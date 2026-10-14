import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Route as RouteIcon } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAllUsers } from '@/lib/useAllUsers';

const todayStr = () => new Date().toISOString().slice(0, 10);

/**
 * Picks one consultant + one date and routes ALL of that consultant's
 * site visits (and job/trade starts) for that day via getConsultantRoutes.
 */
export default function ConsultantDayRouteForm({ onRoute }) {
  const { data: users = [] } = useAllUsers();
  const [email, setEmail] = useState('');
  const [date, setDate] = useState(todayStr());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const consultants = useMemo(
    () =>
      users
        .filter((u) => u.email && ['user', 'sales_rep', 'consultant', 'sales_manager', 'admin'].includes(u.role))
        .sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)),
    [users],
  );

  const plot = async () => {
    setError('');
    setNotice('');
    onRoute?.(null);
    if (!email) { setError('Select a consultant.'); return; }
    if (!date) { setError('Select a date.'); return; }
    setBusy(true);
    try {
      const res = await base44.functions.invoke('getConsultantRoutes', {
        start_date: date,
        end_date: date,
        consultant_email: email,
      });
      const routes = (res.data?.routes || []).filter(
        (r) => r.date === date && (r.consultant_email || '').toLowerCase() === email.toLowerCase(),
      );
      if (!routes.length) {
        setError('That consultant needs at least 2 located site visits on this day to draw a route.');
        return;
      }
      onRoute?.(routes);
      const stops = routes.reduce((s, r) => s + r.stops.length, 0);
      const mins = routes.reduce((s, r) => s + (r.total_drive_min || 0), 0);
      setNotice(`Routed ${stops} stops · ${mins} min total drive.`);
    } catch (e) {
      setError(e?.message || 'Failed to load the consultant route.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Select value={email} onValueChange={setEmail}>
          <SelectTrigger className="h-9 text-xs">
            <SelectValue placeholder="Select consultant" />
          </SelectTrigger>
          <SelectContent>
            {consultants.map((u) => (
              <SelectItem key={u.id || u.email} value={u.email}>
                {u.full_name || u.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 text-xs" />
      </div>
      {notice && <p className="text-xs text-emerald-600">{notice}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <Button size="sm" onClick={plot} disabled={busy} className="gap-1.5 w-full">
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RouteIcon className="w-3.5 h-3.5" />}
        Plot day route
      </Button>
    </div>
  );
}