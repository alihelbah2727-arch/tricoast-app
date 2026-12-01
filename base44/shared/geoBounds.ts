// Shared geographic bounds used by every geocoding path in the app.
// Plain module — no Deno.serve; import from functions and other shared modules.

/** True when a coordinate falls inside Canada's bounding box. */
export function isInCanada(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 41 && lat <= 84 && lng >= -141 && lng <= -52
  );
}