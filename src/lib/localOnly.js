// True only when the app is opened from this PC (the local copy). The local-only helpers
// (view as someone else, test data / live copy switch) ask the local server at /api/apps/local-*;
// on any other host they must not send anything, so they check this first.
export function isLocalCopy() {
  try {
    const h = window.location.hostname;
    return h === '127.0.0.1' || h === 'localhost';
  } catch {
    return false;
  }
}
