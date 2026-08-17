// Module-level flag indicating whether Read-Only Mode is currently active.
// Synced by useReadOnlyMode() (polled from the backend), then consumed by
// the Proxy wrap on base44Client.js's `base44.entities` to throw on writes
// immediately, without an extra round-trip per mutation call.
let _readOnly = false;

export function setReadOnlyState(b) {
  _readOnly = !!b;
}

export function isReadOnly() {
  return _readOnly;
}