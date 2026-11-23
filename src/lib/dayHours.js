// Per-weekday visible hour range for the Master Calendar day view.
// Each weekday (0 = Sunday … 6 = Saturday) keeps its own start/end time so the
// day view only draws the hours that matter for that day. Saved per browser.

const STORAGE_KEY = 'tricoast.masterCalendar.dayHours';

export const DEFAULT_HOURS = { start: '08:00', end: '18:00' };

const pad = (n) => String(n).padStart(2, '0');

// Start options: 00:00 → 23:00. End options: 01:00 → 24:00 (24:00 = midnight).
export const START_OPTIONS = Array.from({ length: 24 }, (_, h) => `${pad(h)}:00`);
export const END_OPTIONS = Array.from({ length: 24 }, (_, i) => `${pad(i + 1)}:00`);

// 'HH:MM' → minutes since midnight. Returns null for anything unusable.
export function hhmmToMinutes(v) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59) return null;
  return h * 60 + min;
}

// Preset site-visit windows, so a visit without explicit times still lands on
// the right part of the day view.
export const PRESET_WINDOW_MINUTES = {
  morning: { start: 8 * 60, end: 12 * 60, label: 'Morning' },
  afternoon: { start: 12 * 60, end: 17 * 60, label: 'Afternoon' },
  evening: { start: 17 * 60, end: 21 * 60, label: 'Evening' },
};

// Keep end after start: bumping the end to start + 1h when needed.
export function normalizeRange(start, end) {
  const s = hhmmToMinutes(start);
  const e = hhmmToMinutes(end);
  if (s == null || e == null) return { ...DEFAULT_HOURS };
  if (e <= s) return { start, end: `${pad(Math.min(24, Math.floor(s / 60) + 1))}:00` };
  return { start, end };
}

export function defaultDayHours() {
  const out = {};
  for (let i = 0; i < 7; i++) out[i] = { ...DEFAULT_HOURS };
  return out;
}

export function loadDayHours() {
  const base = defaultDayHours();
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    for (let i = 0; i < 7; i++) {
      const v = raw?.[i];
      if (!v) continue;
      if (START_OPTIONS.includes(v.start) && END_OPTIONS.includes(v.end)) {
        base[i] = normalizeRange(v.start, v.end);
      }
    }
  } catch {
    return defaultDayHours();
  }
  return base;
}

export function saveDayHours(hours) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(hours));
  } catch {
    /* storage unavailable — the setting simply won't persist */
  }
}