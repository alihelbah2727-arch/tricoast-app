import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, Plus, Route as RouteIcon, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import ConsultantDayRouteForm from '@/components/scheduling/ConsultantDayRouteForm';
import AddressAutocompleteInput from '@/components/scheduling/AddressAutocompleteInput';
import { buildDrivingLegs } from '@/lib/buildDrivingLegs';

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
 */
export default function AdHocRoutePanel({ onAdHocRoute }) {
  const [mode, setMode] = useState('addresses');
  // Each row: { text, lat?, lng? } — lat/lng are present when a suggestion was picked.
  const [rows, setRows] = useState([{ text: '' }, { text: '' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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
    setBusy(true);
    try {
      // Only geocode rows that weren't picked from the suggestions list.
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

      const legs = await buildDrivingLegs(coords);
      onAdHocRoute?.([
        {
          consultant_name: 'Custom route',
          date: '',
          inefficient: false,
          stops: coords.map((c) => ({ lat: c.lat, lng: c.lng, title: c.title, start: '', end: '' })),
          legs,
        },
      ]);
      const total = legs.reduce((s, l) => s + (l.drive_min || 0), 0);
      setNotice(`Routed ${coords.length} stops · ${total} min total drive.`);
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
        <button onClick={clear} className="text-muted-foreground hover:text-foreground" title="Clear">
          <X className="w-3.5 h-3.5" />
        </button>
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