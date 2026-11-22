/**
 * Local draft store for a composed-but-unsent email.
 *
 * A cancelled send is restored into the composer as an editable draft; keeping a
 * copy here means that draft also survives a page refresh or a closed tab.
 */
const PREFIX = 'tricoast:email-draft:';

export function saveEmailDraft(key, draft) {
  if (!key) return;
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ ...draft, saved_at: new Date().toISOString() }));
  } catch (_) {
    /* storage unavailable — the in-memory composer still holds the text */
  }
}

export function readEmailDraft(key) {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function clearEmailDraft(key) {
  if (!key) return;
  try {
    localStorage.removeItem(PREFIX + key);
  } catch (_) {
    /* nothing to clear */
  }
}