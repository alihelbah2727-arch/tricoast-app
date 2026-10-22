import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, Plus, Route as RouteIcon, X, Settings2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import ConsultantDayRouteForm from '@/components/scheduling/ConsultantDayRouteForm';
import AddressAutocompleteInput from '@/components/scheduling/AddressAutocompleteInput';
import RoutePlannerPreferences from '@/components/scheduling/RoutePlannerPreferences';
import { buildDrivingLegs } from '@/lib/buildDrivingLegs';
import { mergePrefs, orderStops, getOfficeCoord, validateFinishTime } from '@/lib/routePlannerPrefs';
import { useCurrentUser } from '@/lib/useCurrentUser';

function normalizeAddress(a) {
  return (a || '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
}

const MODES = [
  { key: 'addresses', label: 'Entered addresses' },
  { key: 'consultant', label: "Consultant's day" },
];

/**
 * Route planner with two modes:
 *  - Entered addresses: geocodes every line and routes through all of them in order.
 *  - Consultant's day: routes every site visit for one consultant on one date.
 * Emits the route(s) (RouteLinesLayer shape) via onAdHocRoute.
 *
 * Preferences (start/finish time, route order, office return, avoid tolls/highways)
 * are loaded as saved defaults from the user profile and can be overridden per route.
 */
export default function AdHocRoutePanel({ onAdHocRoute }) {
  const [mode, setMode] = useState('addresses');
  const [rows, setRows] = useState([{ text: '' }, { text: '' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [prefs, setPrefs] = useState(mergePrefs());
  const [prefsOpen, setPrefsOpen] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // The signed-in user comes from the shared auth state, so opening this panel
  // costs no extra /me request.
  const { user: currentUser } = useCurrentUser();

  // Load saved default preferences from the user profile.
  useEffect(() => {
    if (currentUser?.route_planner_prefs) setPrefs(mergePrefs(currentUser.route_planner_prefs));
  }, [currentUser]);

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

  const switchMode = (m) => {
    setMode(m);
    setError('');
    setNotice('');
    onAdHocRoute?.(null);
  };

  const plot = async () => {
    setError('');
    setNotice('');
    const entered = rows.map((r) => ({ ...r, text: r.text.trim() })).filter((r) => r.text);
    if (entered.length < 2) {
      setError('Enter at least 2 addresses to route between them.');
      return;
    }

    // Validate finish time against store hours. Ad-hoc addresses have no store,
    // so this uses the default window and reports it.
    const fv = validateFinishTime(prefs.finish_time, null);
    if (!fv.ok) {
      setError(fv.message);
      return;
    }

    setBusy(true);
    try {
      const toGeocode = entered.filter((r) => typeof r.lat !== 'number').map((r) => r.text);
      let results = [];
      if (toGeocode.length) {
        const geoRes = await base44.functions.invoke('geocodeAddresses', { addresses: toGeocode });
        results = geoRes.data?.results || [];
      }
      const coords = [];
      const unresolved = [];
      for (const r of entered) {
        if (typeof r.lat === 'number' && typeof r.lng === 'number') {
          coords.push({ lat: r.lat, lng: r.lng, title: r.text });
          continue;
        }
        const hit = results.find((x) => normalizeAddress(x.address) === normalizeAddress(r.text));
        if (typeof hit?.lat === 'number' && typeof hit?.lng === 'number') {
          coords.push({ lat: hit.lat, lng: hit.lng, title: r.text });
        } else {
          unresolved.push(r.text);
        }
      }
      if (coords.length < 2) {
        setError('Could not resolve enough addresses to a map location. Check the spelling / add city, province.');
        return;
      }

      // Apply route ordering (first stop stays as the start anchor).
      const ordered = orderStops(coords, prefs.route_order);

      // Optionally append the office as the final stop.
      let finalCoords = ordered;
      if (prefs.return_to_office) {
        const office = await getOfficeCoord();
        if (office) {
          finalCoords = [...ordered, office];
        } else {
          setError('Could not locate the office (4 Abacus Road) on the map — skipping office return.');
        }
      }

      const legs = await buildDrivingLegs(finalCoords, { avoid_tolls: prefs.avoid_tolls, avoid_highways: prefs.avoid_highways });
      onAdHocRoute?.([
        {
          consultant_name: 'Custom route',
          date: '',
          inefficient: false,
          stops: finalCoords.map((c) => ({ lat: c.lat, lng: c.lng, title: c.title, start: '', end: '' })),
          legs,
        },
      ]);
      const total = legs.reduce((s, l) => s + (l.drive_min || 0), 0);
      const orderLabel = prefs.route_order === 'furthest_first' ? 'furthest→shortest' : 'shortest→furthest';
      const parts = [
        `Routed ${finalCoords.length} stops · ${total} min total drive · ${orderLabel}`,
        `${prefs.start_time}–${prefs.finish_time}`,
        prefs.return_to_office ? 'returns to office' : null,
      ].filter(Boolean);
      setNotice(parts.join(' · '));
      if (prefs.avoid_tolls || prefs.avoid_highways) {
        setNotice((n) => `${n} · Note: toll/highway avoidance is recorded but not applied (OSRM public server limitation).`);
      }
      if (unresolved.length) {
        setError(`Skipped ${unresolved.length} unresolved address${unresolved.length !== 1 ? 'es' : ''}: ${unresolved.join('; ')}`);
      }
    } catch (e) {
      setError(e?.message || 'Failed to build route.');
    } finally {
      setBusy(false);
    }
  };

  const updateRow = (i, patch) => setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const removeRow = (i) => setRows((rs) => (rs.length > 2 ? rs.filter((_, idx) => idx !== i) : rs.map((r, idx) => (idx === i ? { text: '' } : r))));

  const clear = () => {
    setRows([{ text: '' }, { text: '' }]);
    setError('');
    setNotice('');
    onAdHocRoute?.(null);
  };

  return (
    <div className="rounded-lg border border-border bg-card p-3 space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold flex items-center gap-1.5">
          <RouteIcon className="w-3.5 h-3.5" /> Route planner
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setPrefsOpen((v) => !v)}
            className="text-muted-foreground hover:text-foreground"
            title="Route preferences"
          >
            <Settings2 className="w-3.5 h-3.5" />
          </button>
          <button onClick={clear} className="text-muted-foreground hover:text-foreground" title="Clear">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="inline-flex rounded-md border border-border p-0.5 bg-muted/40">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => switchMode(m.key)}
            className={`px-3 py-1 text-xs rounded font-medium transition-colors ${
              mode === m.key ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode === 'addresses' ? (
        <>
          {prefsOpen && (
            <RoutePlannerPreferences
              prefs={prefs}
              onChange={setPrefs}
              onSave={saveDefaults}
              saving={savingPrefs}
              showOrderToggle
            />
          )}
          <div className="space-y-1.5">
            {rows.map((r, i) => (
              <AddressAutocompleteInput
                key={i}
                value={r.text}
                placeholder={i === 0 ? 'Start typing an address, e.g. 123 King St W, Toronto' : `Stop ${i + 1}`}
                onChange={(text) => updateRow(i, { text, lat: undefined, lng: undefined })}
                onSelect={(s) => updateRow(i, { text: s.label, lat: s.lat, lng: s.lng })}
                onRemove={rows.length > 2 || r.text ? () => removeRow(i) : undefined}
              />
            ))}
            <button
              type="button"
              onClick={() => setRows((rs) => [...rs, { text: '' }])}
              className="text-xs text-primary hover:underline inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add stop
            </button>
          </div>
          {notice && <p className="text-xs text-emerald-600">{notice}</p>}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <Button size="sm" onClick={plot} disabled={busy} className="gap-1.5 w-full">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RouteIcon className="w-3.5 h-3.5" />}
            Plot route
          </Button>
        </>
      ) : (
        <ConsultantDayRouteForm onRoute={onAdHocRoute} />
      )}
    </div>
  );
}