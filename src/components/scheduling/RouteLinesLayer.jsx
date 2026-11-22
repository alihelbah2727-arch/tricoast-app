import React from 'react';
import { Polyline, CircleMarker, Tooltip } from 'react-leaflet';

/**
 * Draws a consultant's same-day route as connected polylines between their
 * ordered appointments, with stop markers and a travel-time tooltip on each leg.
 * Inefficient legs (over the configured max-drive) render red; normal legs blue.
 */
export default function RouteLinesLayer({ routes }) {
  if (!routes?.length) return null;
  return (
    <>
      {routes.map((r, ri) => {
        const lineColor = r.inefficient ? '#ef4444' : '#2563eb';
        return (
          <React.Fragment key={`route-${ri}`}>
            {r.legs.map((leg, li) => (
              <Polyline
                key={`leg-${ri}-${li}`}
                positions={leg.geometry}
                pathOptions={{
                  color: lineColor,
                  weight: 3,
                  opacity: 0.7,
                  dashArray: r.inefficient ? '6 6' : undefined,
                }}
              >
                <Tooltip sticky>
                  <div className="text-xs">
                    <div className="font-semibold">{r.consultant_name} · {r.date}</div>
                    <div>Leg {li + 1}: {leg.drive_min} min · {leg.km} km</div>
                    {r.inefficient && <div className="text-red-600">Over max drive — inefficient route</div>}
                  </div>
                </Tooltip>
              </Polyline>
            ))}
            {r.stops.map((s, si) => (
              <CircleMarker
                key={`stop-${ri}-${si}`}
                center={[s.lat, s.lng]}
                radius={5}
                pathOptions={{
                  color: lineColor,
                  fillColor: si === 0 ? '#16a34a' : si === r.stops.length - 1 ? '#dc2626' : lineColor,
                  fillOpacity: 0.9,
                  weight: 2,
                }}
              >
                <Tooltip>
                  <div className="text-xs">
                    <div className="font-semibold">{s.title}</div>
                    <div>{s.start}–{s.end}</div>
                    <div className="text-muted-foreground">{r.consultant_name} · stop {si + 1}/{r.stops.length}</div>
                  </div>
                </Tooltip>
              </CircleMarker>
            ))}
          </React.Fragment>
        );
      })}
    </>
  );
}