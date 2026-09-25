import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Route as RouteIcon, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';

function normalizeAddress(a) {
  return (a || '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Free-text multi-address input. Geocodes each non-empty line via the existing
 * geocodeAddresses function, then builds a single OSRM driving route through the
 * stops in entered order. Emits the route (RouteLinesLayer shape) via onAdHocRoute.
 */
export default function AdHocRoutePanel({ onAdHocRoute }) {
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const plot = async () => {
    setError('');
    const addresses = raw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (addresses.length < 2) {
      setError('Enter at least 2 addresses (one per line) to route between them.');
      return;
    }
    setBusy(true);
    try {
      const geoRes = await base44.functions.invoke('geocodeAddresses', { addresses });
      const coords = [];
      for (let i = 0; i < addresses.length; i++) {
        const hit = (geoRes.data?.results || []).find(
          (r) => normalizeAddress(r.address) === normalizeAddress(addresses[i]),
        );
        if (typeof hit?.lat === 'number' && typeof hit?.lng === 'number') {
          coords.push({ lat: hit.lat, lng: hit.lng, title: addresses[i] });
        }
      }
      if (coords.length < 2) {
        setError('Could not resolve enough addresses to a map location. Check the spelling / add city, province.');
        return;
      }

      // Build OSRM driving legs between consecutive stops.
      const coordStr = coords.map((c) => `${c.lng},${c.lat}`).join(';');
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`;
      const osrmRes = await fetch(osrmUrl);
      const osrmJson = await osrmRes.json();
      const legs = [];
      if (osrmJson?.routes?.[0]) {
        const route = osrmJson.routes[0];
        let legIdx = 0;
        for (const seg of route.legs || []) {
          // OSRM leg geometry is a slice of the full route geometry; approximate by
          // slicing the full coordinates array at the accumulated step count.
          legs.push({
            geometry: (route.geometry?.coordinates || [])
              .map(([lng, lat]) => [lat, lng]),
            drive_min: Math.round((seg.duration || 0) / 60),
            km: Math.round((seg.distance || 0) / 10) / 100,
          });
          legIdx++;
        }
        // Fallback: if OSRM didn't split legs, draw one polyline through all coords.
        if (legs.length === 0) {
          legs.push({
            geometry: (route.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]),
            drive_min: Math.round((route.duration || 0) / 60),
            km: Math.round((route.distance || 0) / 10) / 100,
          });
        }
      } else {
        // Fallback straight-line legs if OSRM is unavailable.
        for (let i = 0; i < coords.length - 1; i++) {
          legs.push({
            geometry: [[coords[i].lat, coords[i].lng], [coords[i + 1].lat, coords[i + 1].lng]],
            drive_min: 0,
            km: 0,
          });
        }
      }

      onAdHocRoute?.({
        consultant_name: 'Custom route',
        date: '',
        inefficient: false,
        stops: coords.map((c, i) => ({
          lat: c.lat,
          lng: c.lng,
          title: c.title,
          start: '',
          end: '',
        })),
        legs,
      });
    } catch (e) {
      setError(e?.message || 'Failed to build route.');
    } finally {
      setBusy(false);
    }
  };

  const clear = () => {
    setRaw('');
    setError('');
    onAdHocRoute?.(null);
  };

  return (
    <div className="rounded-lg border border-border bg-card p-3 space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold flex items-center gap-1.5">
          <RouteIcon className="w-3.5 h-3.5" /> Custom route
        </div>
        <button onClick={clear} className="text-muted-foreground hover:text-foreground" title="Clear">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <Textarea
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        placeholder={'Enter one address per line, e.g.\n123 King St W, Toronto, ON\n456 Bloor St E, Toronto, ON\n789 Yonge St, Toronto, ON'}
        rows={4}
        className="text-xs"
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
      <Button size="sm" onClick={plot} disabled={busy} className="gap-1.5 w-full">
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RouteIcon className="w-3.5 h-3.5" />}
        Plot route
      </Button>
    </div>
  );
}