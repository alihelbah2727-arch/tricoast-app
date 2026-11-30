import React, { useMemo, useState, useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, Tooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { MapPin, Loader2, Sparkles, Route as RouteIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import RouteLinesLayer from '@/components/scheduling/RouteLinesLayer';
import RouteAlertsBanner from '@/components/scheduling/RouteAlertsBanner';
import FindBestAppointmentDialog from '@/components/scheduling/FindBestAppointmentDialog';
import AdHocRoutePanel from '@/components/scheduling/AdHocRoutePanel';
import { formatPersonName } from '@/lib/displayName';

const STATUS_COLORS = {
  New: '#64748b',
  Pending: '#6366f1',
  Sent: '#3b82f6',
  Sold: '#10b981',
  'Sold Paid in Full': '#8b5cf6',
  Merged: '#94a3b8',
  Cancelled: '#ef4444',
};

const TYPE_HEX = {
  site_visit: '#3b82f6',
  job_start: '#10b981',
  trade_start: '#14b8a6',
  payment_due: '#8b5cf6',
  payment_reprocess: '#f59e0b',
  material_eta: '#f97316',
  po_sent: '#64748b',
  follow_up: '#6366f1',
  delivery_date: '#06b6d4',
  tentative_date: '#d946ef',
};

const STATUS_LEGEND = [
  { label: 'New', color: STATUS_COLORS.New },
  { label: 'Sent', color: STATUS_COLORS.Sent },
  { label: 'Sold', color: STATUS_COLORS.Sold },
  { label: 'Sold Paid in Full', color: STATUS_COLORS['Sold Paid in Full'] },
];

function normalizeAddress(a) {
  return (a || '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
}

function FitBounds({ points, pointsKey }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) { map.setView(points[0], 13); return; }
    const lats = points.map((p) => p[0]);
    const lngs = points.map((p) => p[1]);
    map.fitBounds(
      [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]],
      { padding: [40, 40] },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsKey]);
  return null;
}

function badgeColor(status) {
  return status ? (STATUS_COLORS[status] || '#94a3b8') : null;
}

function GroupPopup({ g }) {
  return (
    <div className="min-w-[220px]">
      <div className="px-3 py-2 text-white text-xs font-semibold rounded-t" style={{ background: g.color }}>
        {g.address}
      </div>
      <div className="p-3 space-y-1.5 max-h-56 overflow-auto">
        {g.items.slice(0, 6).map((it, j) => {
          const badge = badgeColor(it.status);
          return (
            <div key={j} className="text-xs border-b border-border/60 last:border-0 pb-1.5 last:pb-0 mb-1.5 last:mb-0">
              <div className="flex items-start gap-1.5">
                <span className="w-2 h-2 rounded-full shrink-0 mt-1" style={{ background: it.tColor }} />
                <span className="font-medium leading-snug flex-1">{it.title}</span>
                {badge && (
                  <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold text-white" style={{ background: badge }}>
                    {it.status}
                  </span>
                )}
              </div>
              <div className="text-muted-foreground mt-0.5 ml-3.5">{it.subtitle || it.date}</div>
              {it.repName && <div className="text-muted-foreground ml-3.5">Rep: {it.repName}</div>}
            </div>
          );
        })}
        {g.items.length > 6 && <p className="text-xs text-muted-foreground">+{g.items.length - 6} more</p>}
      </div>
      {g.primaryLink && (
        <div className="px-3 pb-3">
          <Link to={g.primaryLink} className="inline-flex items-center justify-center w-full rounded-md bg-primary text-primary-foreground text-xs font-medium px-3 py-1.5 hover:bg-primary/90">
            Open job
          </Link>
        </div>
      )}
    </div>
  );
}

function dominantColor(members) {
  const counts = {};
  for (const m of members) counts[m.color] = (counts[m.color] || 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

function ClusterPopup({ members }) {
  const color = dominantColor(members);
  return (
    <div className="min-w-[240px]">
      <div className="px-3 py-2 text-white text-xs font-semibold rounded-t" style={{ background: color }}>
        {members.length} nearby jobs
      </div>
      <div className="p-3 space-y-1.5 max-h-60 overflow-auto">
        {members.slice(0, 8).map((g, j) => {
          const badge = badgeColor(g.items[0]?.status);
          const row = (
            <div className="text-xs flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: g.color }} />
              <span className="font-medium flex-1 truncate">{g.address}</span>
              {g.items.length > 1 && <span className="text-muted-foreground shrink-0">{g.items.length}</span>}
              {badge && (
                <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold text-white" style={{ background: badge }}>
                  {g.items[0].status}
                </span>
              )}
            </div>
          );
          return g.primaryLink ? (
            <Link key={j} to={g.primaryLink} className="block -mx-1 px-1 rounded hover:bg-muted/40">{row}</Link>
          ) : (
            <div key={j}>{row}</div>
          );
        })}
        {members.length > 8 && <p className="text-xs text-muted-foreground">+{members.length - 8} more</p>}
      </div>
    </div>
  );
}

// Zoom-aware clustering: pins within ~46px on screen merge into one circle that
// splits apart as you zoom in. Recomputes on map move/zoom.
function PinClusters({ pinned }) {
  const map = useMap();
  const [clusters, setClusters] = useState([]);
  useEffect(() => {
    const R = 46;
    const compute = () => {
      if (!pinned.length) { setClusters([]); return; }
      const pts = pinned.map((g) => ({ g, px: map.latLngToContainerPoint([g.coord.lat, g.coord.lng]) }));
      const used = new Array(pts.length).fill(false);
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        if (used[i]) continue;
        used[i] = true;
        const members = [pts[i].g];
        let sx = pts[i].px.x;
        let sy = pts[i].px.y;
        for (let j = i + 1; j < pts.length; j++) {
          if (used[j]) continue;
          const dx = pts[j].px.x - pts[i].px.x;
          const dy = pts[j].px.y - pts[i].px.y;
          if (dx * dx + dy * dy <= R * R) {
            used[j] = true;
            members.push(pts[j].g);
            sx += pts[j].px.x;
            sy += pts[j].px.y;
          }
        }
        out.push({ members, center: map.containerPointToLatLng([sx / members.length, sy / members.length]) });
      }
      setClusters(out);
    };
    compute();
    map.on('moveend zoomend', compute);
    return () => { map.off('moveend zoomend', compute); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned, map]);

  return (
    <>
      {clusters.map((cl, i) => {
        const single = cl.members.length === 1;
        const g = cl.members[0];
        const color = single ? g.color : dominantColor(cl.members);
        const radius = single ? Math.min(6 + g.items.length, 14) : Math.min(8 + cl.members.length, 20);
        return (
          <CircleMarker
            key={i}
            center={cl.center}
            radius={radius}
            pathOptions={{ color, fillColor: color, fillOpacity: single ? 0.85 : 0.7, weight: 2 }}
          >
            <Tooltip direction="top" offset={[0, -6]}>
              {single
                ? `${g.items.length} event${g.items.length !== 1 ? 's' : ''} · ${g.address}`
                : `${cl.members.length} nearby jobs`}
            </Tooltip>
            <Popup>
              {single ? <GroupPopup g={g} /> : <ClusterPopup members={cl.members} />}
            </Popup>
          </CircleMarker>
        );
      })}
    </>
  );
}

export default function JobMap({ events, data, isLoading }) {
  const [coords, setCoords] = useState({});
  const [geocoding, setGeocoding] = useState(false);
  const [showRoutes, setShowRoutes] = useState(false);
  const [routes, setRoutes] = useState([]);
  const [routesLoading, setRoutesLoading] = useState(false);
  const [routeAlerts, setRouteAlerts] = useState([]);
  const [alertsDismissed, setAlertsDismissed] = useState(false);
  const [findApptOpen, setFindApptOpen] = useState(false);
  const [adHocRoute, setAdHocRoute] = useState(null);

  const leadsNeedingVisit = useMemo(
    () => (data?.leads || []).filter((l) => l.address && ['New', 'Pending', 'In Progress'].includes(l.status) && !l.site_visit_date),
    [data?.leads],
  );

  const dateRange = useMemo(() => {
    if (!events?.length) return null;
    let min = events[0].date, max = events[0].date;
    for (const e of events) { if (e.date < min) min = e.date; if (e.date > max) max = e.date; }
    return { start: min, end: max };
  }, [events]);

  useEffect(() => {
    if (!showRoutes || !dateRange) { setRoutes([]); setRouteAlerts([]); return; }
    let cancelled = false;
    (async () => {
      setRoutesLoading(true);
      try {
        const res = await base44.functions.invoke('getConsultantRoutes', { start_date: dateRange.start, end_date: dateRange.end });
        if (!cancelled) {
          setRoutes(res.data?.routes || []);
          setRouteAlerts(res.data?.alerts || []);
          setAlertsDismissed(false);
        }
      } catch (e) {
        console.error('routes fetch failed', e);
      } finally {
        if (!cancelled) setRoutesLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showRoutes, dateRange?.start, dateRange?.end]);

  const quoteMap = useMemo(() => Object.fromEntries((data?.quotes || []).map((q) => [q.id, q])), [data]);
  const leadMap = useMemo(() => Object.fromEntries((data?.leads || []).map((l) => [l.id, l])), [data]);
  const materialMap = useMemo(() => Object.fromEntries((data?.materials || []).map((m) => [m.id, m])), [data]);
  const reportMap = useMemo(() => Object.fromEntries((data?.reports || []).map((r) => [r.id, r])), [data]);
  const activityMap = useMemo(() => Object.fromEntries((data?.activities || []).map((a) => [a.id, a])), [data]);

  const leadAddress = (l) => [l?.address, l?.city, l?.postal_code, l?.region].filter(Boolean).join(', ');
  const quoteAddress = (q) => {
    if (!q) return '';
    const lead = q.lead_id ? leadMap[q.lead_id] : null;
    if (!q.customer_address) return lead ? leadAddress(lead) : '';
    const parts = [q.customer_address];
    const lower = q.customer_address.toLowerCase();
    const city = lead?.city;
    const region = q.region || lead?.region;
    const postal = lead?.postal_code;
    if (city && !lower.includes(city.toLowerCase())) parts.push(city);
    if (region && !lower.includes(region.toLowerCase())) parts.push(region);
    if (postal && !lower.includes(postal.toLowerCase())) parts.push(postal);
    return parts.filter(Boolean).join(', ');
  };
  const addressFor = (e) => {
    const m = e.meta || {};
    if (m.kind === 'quote') return quoteAddress(quoteMap[m.id]);
    if (m.kind === 'lead') return leadAddress(leadMap[m.id]);
    if (m.kind === 'activity') { const a = activityMap[m.id]; const l = a && leadMap[a.lead_id]; return l ? leadAddress(l) : ''; }
    if (m.kind === 'material') { const mat = materialMap[m.id]; const q = mat && quoteMap[mat.quote_id]; return quoteAddress(q); }
    if (m.kind === 'report') { const r = reportMap[m.id]; const q = r && quoteMap[r.quote_id]; return quoteAddress(q); }
    return '';
  };

  const groups = useMemo(() => {
    const map = {};
    for (const e of events || []) {
      const a = addressFor(e);
      if (!a) continue;
      const k = normalizeAddress(a);
      if (!k) continue;
      (map[k] ||= { address: a, items: [] }).items.push(e);
    }
    return Object.values(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, quoteMap, leadMap, materialMap, reportMap, activityMap]);

  const addressesKey = useMemo(() => groups.map((g) => g.address).join('\u0001'), [groups]);

  useEffect(() => {
    if (!groups.length) { setCoords({}); return; }
    let cancelled = false;
    (async () => {
      setGeocoding(true);
      try {
        const res = await base44.functions.invoke('geocodeAddresses', { addresses: groups.map((g) => g.address) });
        const map = {};
        for (const r of res.data?.results || []) {
          if (typeof r.lat === 'number' && typeof r.lng === 'number') {
            map[normalizeAddress(r.address)] = { lat: r.lat, lng: r.lng };
          }
        }
        if (!cancelled) setCoords(map);
      } catch (err) {
        console.error('geocode failed', err);
      } finally {
        if (!cancelled) setGeocoding(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressesKey]);

  const pinColor = (group) => {
    const qEv = group.items.find((e) => e.meta?.kind === 'quote');
    if (qEv) {
      const q = quoteMap[qEv.meta.id];
      if (q?.status && STATUS_COLORS[q.status]) return STATUS_COLORS[q.status];
    }
    return TYPE_HEX[group.items[0].type] || '#64748b';
  };

  const recordFor = (e) => {
    const m = e.meta || {};
    if (m.kind === 'quote') { const q = quoteMap[m.id]; return { status: q?.status, repName: q?.sales_rep_name }; }
    if (m.kind === 'lead') { const l = leadMap[m.id]; return { status: l?.status, repName: formatPersonName(l?.assigned_to_name) }; }
    if (m.kind === 'activity') { const a = activityMap[m.id]; const l = a && leadMap[a.lead_id]; return { status: l?.status, repName: formatPersonName(l?.assigned_to_name) }; }
    if (m.kind === 'material') { const q = quoteMap[materialMap[m.id]?.quote_id]; return { status: q?.status, repName: q?.sales_rep_name }; }
    if (m.kind === 'report') { const q = quoteMap[reportMap[m.id]?.quote_id]; return { status: q?.status, repName: q?.sales_rep_name }; }
    return {};
  };

  const pinned = groups
    .filter((g) => coords[normalizeAddress(g.address)])
    .map((g) => {
      const coord = coords[normalizeAddress(g.address)];
      const items = g.items.map((e) => {
        const rec = recordFor(e);
        return {
          title: e.title,
          subtitle: e.subtitle,
          date: e.date,
          link: e.link,
          status: rec.status,
          repName: rec.repName,
          tColor: TYPE_HEX[e.type] || '#64748b',
        };
      });
      const primaryLink = (g.items.find((e) => e.link) || g.items[0])?.link;
      return { address: g.address, coord, color: pinColor(g), primaryLink, items };
    });
  const fitPoints = [
    ...pinned.map((g) => [g.coord.lat, g.coord.lng]),
    ...((adHocRoute || []).flatMap((r) => r.stops.map((s) => [s.lat, s.lng]))),
  ];
  const pointsKey = fitPoints.map((p) => `${p[0]},${p[1]}`).join('|');
  const allRoutes = adHocRoute?.length ? [...routes, ...adHocRoute] : routes;

  if (isLoading) {
    return (
      <Card className="p-4">
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <MapPin className="w-3.5 h-3.5" /> {pinned.length} pinned · {groups.length} with address · {Math.max(groups.length - pinned.length, 0)} unresolved
        </span>
        {geocoding && (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> resolving addresses…
          </span>
        )}
        <span className="flex flex-wrap items-center gap-2 ml-auto">
          {STATUS_LEGEND.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} /> {s.label}
            </span>
          ))}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setFindApptOpen(true)} className="gap-1.5" disabled={!leadsNeedingVisit.length}>
          <Sparkles className="w-3.5 h-3.5" /> Find Best Appointment
        </Button>
        <Button
          variant={showRoutes ? 'default' : 'outline'}
          size="sm"
          onClick={() => setShowRoutes((v) => !v)}
          className="gap-1.5"
          title="Draw each consultant's same-day route between appointments, with travel time and inefficiency alerts"
        >
          <RouteIcon className="w-3.5 h-3.5" /> {showRoutes ? 'Hide routes' : 'Show routes'}
          {routesLoading && <Loader2 className="w-3 h-3 animate-spin" />}
        </Button>
        {showRoutes && routes.length > 0 && (
          <span className="text-xs text-muted-foreground">{routes.length} route{routes.length !== 1 ? 's' : ''} · {routeAlerts.length} alert{routeAlerts.length !== 1 ? 's' : ''}</span>
        )}
      </div>

      {showRoutes && !alertsDismissed && routeAlerts.length > 0 && (
        <RouteAlertsBanner alerts={routeAlerts} onDismiss={() => setAlertsDismissed(true)} />
      )}

      <AdHocRoutePanel onAdHocRoute={setAdHocRoute} />

      <Card className="p-0 overflow-hidden">
        <div style={{ height: '70vh' }}>
          <MapContainer center={[43.6532, -79.3832]} zoom={6} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
            <TileLayer
              attribution='&copy; <a href="https://www.esri.com">Esri</a>, HERE, Garmin, USGS, USDA'
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
            />
            <FitBounds points={fitPoints} pointsKey={pointsKey} />
            <PinClusters pinned={pinned} />
            {showRoutes && <RouteLinesLayer routes={allRoutes} />}
            {!showRoutes && adHocRoute?.length > 0 && <RouteLinesLayer routes={adHocRoute} />}
          </MapContainer>
        </div>
      </Card>

      {groups.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-6">
          No events with an address in the current filter.
        </p>
      )}

      <FindBestAppointmentDialog
        open={findApptOpen}
        leads={leadsNeedingVisit}
        onClose={() => setFindApptOpen(false)}
      />
    </div>
  );
}