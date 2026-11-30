import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Route as RouteIcon, Settings2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAllUsers } from '@/lib/useAllUsers';
import RoutePlannerPreferences from '@/components/scheduling/RoutePlannerPreferences';
import { useCurrentUser } from '@/lib/useCurrentUser';
import { mergePrefs, getOfficeCoord, validateFinishTime, computeStoreWindow, getStoresForWindow, haversineKm } from '@/lib/routePlannerPrefs';
import { formatPersonName } from '@/lib/displayName';

const todayStr = () => new Date().toISOString().slice(0, 10);

/**
 * Picks one consultant + one date and routes ALL of that consultant's
 * site visits (and job/trade starts) for that day via getConsultantRoutes.
 *
 * Stops follow appointment order (times are fixed), so route-order preferences
 * are not applied here — only the time window, optional office return, and
 * toll/highway notices (the latter surfaced as a provider limitation).
 */
export default function ConsultantDayRouteForm({ onRoute }) {
  const { data: users = [] } = useAllUsers();
  const [email, setEmail] = useState('');
  const [date, setDate] = useState(todayStr());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [prefs, setPrefs] = useState(mergePrefs());
  const [prefsOpen, setPrefsOpen] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [storeWindow, setStoreWindow] = useState(null);

  const consultants = useMemo(
    () =>
      users
        .filter((u) => u.email && ['user', 'sales_rep', 'consultant', 'sales_manager', 'admin'].includes(u.role))
        .sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)),
    [users],
  );

  // The signed-in user comes from the shared auth state — no extra /me request.
  const { user: currentUser } = useCurrentUser();

  // Load saved default preferences from the user profile.
  useEffect(() => {
    if (currentUser?.route_planner_prefs) setPrefs(mergePrefs(currentUser.route_planner_prefs));
  }, [currentUser]);

  // When a consultant is selected, resolve their store-hours window.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!email) { setStoreWindow(null); return; }
      const stores = await getStoresForWindow();
      if (!cancelled) setStoreWindow(computeStoreWindow(stores, email));
    })();
    return () => { cancelled = true; };
  }, [email]);

  const saveDefaults = async () => {
    setSavingPrefs(true);
    try {
      await base44.auth.updateMe({ route_planner_prefs: prefs });
      setNotice('Saved as your default route preferences.');
    } catch (e) {
      setError(e?.message || 'Could not save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const plot = async () => {
    setError('');
    setNotice('');
    onRoute?.(null);
    if (!email) { setError('Select a consultant.'); return; }
    if (!date) { setError('Select a date.'); return; }

    // Validate finish time against the consultant's store hours (or default window).
    const fv = validateFinishTime(prefs.finish_time, storeWindow);
    if (!fv.ok) {
      setError(fv.message);
      return;
    }

    setBusy(true);
    try {
      const res = await base44.functions.invoke('getConsultantRoutes', {
        start_date: date,
        end_date: date,
        consultant_email: email,
      });
      let routes = (res.data?.routes || []).filter(
        (r) => r.date === date && (r.consultant_email || '').toLowerCase() === email.toLowerCase(),
      );
      if (!routes.length) {
        setError('That consultant needs at least 2 located site visits on this day to draw a route.');
        return;
      }

      // Optionally append the office as the final stop on each route.
      if (prefs.return_to_office) {
        const office = await getOfficeCoord();
        if (office) {
          routes = routes.map((r) => {
            const last = r.stops[r.stops.length - 1];
            if (!last) return r;
            const km = Math.round(haversineKm(last, office) * 10) / 10;
            const drive_min = Math.max(1, Math.round((km / 50) * 60));
            return {
              ...r,
              stops: [...r.stops, { ...office, start: '', end: '' }],
              legs: [...r.legs, { geometry: [[last.lat, last.lng], [office.lat, office.lng]], drive_min, km }],
              total_drive_min: (r.total_drive_min || 0) + drive_min,
            };
          });
        } else {
          setError('Could not locate the office (4 Abacus Road) — skipping office return.');
        }
      }

      onRoute?.(routes);
      const stops = routes.reduce((s, r) => s + r.stops.length, 0);
      const mins = routes.reduce((s, r) => s + (r.total_drive_min || 0), 0);
      const parts = [
        `Routed ${stops} stops · ${mins} min total drive`,
        `${prefs.start_time}–${prefs.finish_time}`,
        prefs.return_to_office ? 'returns to office' : null,
      ].filter(Boolean);
      setNotice(parts.join(' · '));
      if (prefs.avoid_tolls || prefs.avoid_highways) {
        setNotice((n) => `${n} · Note: toll/highway avoidance is recorded but not applied (OSRM public server limitation).`);
      }
    } catch (e) {
      setError(e?.message || 'Failed to load the consultant route.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-muted-foreground">Preferences</span>
        <button onClick={() => setPrefsOpen((v) => !v)} className="text-muted-foreground hover:text-foreground" title="Route preferences">
          <Settings2 className="w-3.5 h-3.5" />
        </button>
      </div>
      {prefsOpen && (
        <RoutePlannerPreferences
          prefs={prefs}
          onChange={setPrefs}
          onSave={saveDefaults}
          saving={savingPrefs}
          storeWindow={storeWindow}
          showOrderToggle={false}
        />
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Select value={email} onValueChange={setEmail}>
          <SelectTrigger className="h-9 text-xs">
            <SelectValue placeholder="Select consultant" />
          </SelectTrigger>
          <SelectContent>
            {consultants.map((u) => (
              <SelectItem key={u.id || u.email} value={u.email}>
                {formatPersonName(u.full_name) || u.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 text-xs" />
      </div>
      <p className="text-[10px] text-muted-foreground">
        Stops follow appointment order; ordering preferences apply to the address mode.
      </p>
      {notice && <p className="text-xs text-emerald-600">{notice}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <Button size="sm" onClick={plot} disabled={busy} className="gap-1.5 w-full">
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RouteIcon className="w-3.5 h-3.5" />}
        Plot day route
      </Button>
    </div>
  );
}