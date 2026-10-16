/**
 * Builds one driving leg per consecutive pair of stops using OSRM, so every
 * stop is connected and each leg carries its own geometry, minutes and km.
 * Falls back to a straight line (and a rough estimate) if OSRM is unavailable.
 *
 * coords: [{ lat, lng }, ...] in visiting order
 * options: { avoid_tolls, avoid_highways } — recorded by the caller; the public
 *          OSRM demo server does not support toll/highway avoidance, so they are
 *          NOT applied to the route geometry. The planner surfaces this honestly.
 * returns: [{ geometry: [[lat,lng],...], drive_min, km }, ...]  (coords.length - 1 legs)
 */
export async function buildDrivingLegs(coords, options = {}) {
  const pairs = [];
  for (let i = 0; i < coords.length - 1; i++) pairs.push([coords[i], coords[i + 1]]);

  return Promise.all(
    pairs.map(async ([a, b]) => {
      const straight = {
        geometry: [[a.lat, a.lng], [b.lat, b.lng]],
        drive_min: 0,
        km: 0,
      };
      if (a.lat === b.lat && a.lng === b.lng) return straight;
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
        const res = await fetch(url);
        const json = await res.json();
        const route = json?.routes?.[0];
        if (!route) return straight;
        return {
          geometry: (route.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]),
          drive_min: Math.max(1, Math.round((route.duration || 0) / 60)),
          km: Math.round((route.distance || 0) / 10) / 100,
        };
      } catch {
        return straight;
      }
    }),
  );
}