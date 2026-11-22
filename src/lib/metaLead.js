// Meta (Facebook / Instagram) lead form answers.
// The importer stores the submitted answers inside the lead's notes, so they are
// parsed here into labeled fields for display on the lead record.

const DUPLICATE_KEYS = new Set([
  'email', 'email_address', 'phone', 'phone_number', 'full_name', 'name',
  'first_name', 'last_name', 'city', 'city_name',
]);

const ANSWER_LABELS = {
  is_homeowner: 'Homeowner',
  homeowner: 'Homeowner',
  own_home: 'Homeowner',
  property_type: 'Property type',
  property: 'Property type',
  type_of_property: 'Property type',
  timeline: 'Start timeline',
  start_timeline: 'Start timeline',
  renovation_timeline: 'Start timeline',
  when_start: 'Start timeline',
  when_are_you_looking_to_start: 'Start timeline',
  budget: 'Budget',
  budget_range: 'Budget',
};

const ORDER = { Homeowner: 0, 'Property type': 1, 'Start timeline': 2 };

const humanizeKey = (key) => {
  const k = String(key || '').trim().toLowerCase();
  if (ANSWER_LABELS[k]) return ANSWER_LABELS[k];
  return k
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());
};

const humanizeValue = (value) => {
  if (value === true) return 'Yes';
  if (value === false) return 'No';
  if (value === null || value === undefined) return '';
  const text = String(value).trim();
  if (!text) return '';
  if (/^[\d.,]+$/.test(text)) return text;
  return text
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
};

const safeJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// Legacy imports stored the answers as one run-together string such as
// "yeshomewithin_3–6_months". Split the recognizable answers out of it, peeling
// each answer off the front so the next one is no longer glued to it.
function parseLegacyAnswers(blob) {
  const answers = [];
  let rest = String(blob || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!rest) return answers;

  const timeline = rest.match(/(as_soon_as_possible|asap|within_\d+\s*[–-]\s*\d+_months|within_\d+_months|within_a_year)/i);
  if (timeline) {
    answers.push({ label: 'Start timeline', value: humanizeValue(timeline[0]) });
    rest = rest.replace(timeline[0], ' ');
  }

  const homeowner = rest.match(/^\s*(yes|no)/i);
  if (homeowner) {
    answers.push({ label: 'Homeowner', value: humanizeValue(homeowner[1]) });
    rest = rest.replace(homeowner[0], ' ');
  }

  const property = rest.match(/\b(home|house|condo|townhouse|town_home|townhome|apartment|commercial|basement)\b/i)
    || rest.match(/^\s*(home|house|condo|townhouse|townhome|apartment|commercial|basement)/i);
  if (property) {
    answers.push({ label: 'Property type', value: humanizeValue(property[0]) });
    rest = rest.replace(property[0], ' ');
  }

  const leftover = rest.replace(/\s+/g, ' ').trim();
  if (leftover && /[a-z0-9]/i.test(leftover) && leftover.length > 1) {
    answers.push({
      label: answers.length ? 'Other answer' : 'Form response',
      value: humanizeValue(leftover),
    });
  }
  return answers;
}

// Meta lead forms only ever capture tub-to-shower conversions, so every Meta
// lead is recognized as that single lead type.
export const META_LEAD_TYPE = 'Tub to Shower Conversion';

export function isMetaLead(lead) {
  if (!lead) return false;
  return /^META:/i.test(String(lead.booking_id || '')) || /facebook|instagram|meta/i.test(String(lead.source || ''));
}

/** Lead type a Meta lead is recognized as ('Tub to Shower Conversion'); '' for other leads. */
export function metaLeadType(lead) {
  return isMetaLead(lead) ? META_LEAD_TYPE : '';
}

/**
 * Parses a Meta-sourced lead into display-ready form answers.
 * Returns null for leads that did not come from Meta.
 */
export function parseMetaLead(lead) {
  if (!lead) return null;
  const booking = String(lead.booking_id || '');
  if (!isMetaLead(lead)) return null;

  const lines = String(lead.notes || '').split(/\r?\n/);
  const metadata = {};
  const prose = [];
  let formAnswers = null;
  let metaId = booking.replace(/^META:/i, '');

  for (const line of lines) {
    const text = line.trim();
    if (!text) continue;
    if (/^form answers:/i.test(text)) {
      const parsed = safeJson(text.replace(/^form answers:/i, '').trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) formAnswers = parsed;
      continue;
    }
    if (/^meta lead id:/i.test(text)) {
      metaId = text.replace(/^meta lead id:/i, '').trim() || metaId;
      continue;
    }
    const parsed = safeJson(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      Object.assign(metadata, parsed);
      continue;
    }
    prose.push(text);
  }

  const answers = [];
  if (formAnswers) {
    for (const [key, value] of Object.entries(formAnswers)) {
      if (DUPLICATE_KEYS.has(String(key).toLowerCase())) continue;
      const text = humanizeValue(value);
      if (!text) continue;
      answers.push({ label: humanizeKey(key), value: text });
    }
  }
  if (prose.length) answers.push(...parseLegacyAnswers(prose.join(' ')));

  answers.sort((a, b) => (ORDER[a.label] ?? 9) - (ORDER[b.label] ?? 9));

  const details = [];
  const submitted = metadata.submitted_at ? new Date(metadata.submitted_at) : null;
  if (submitted && !Number.isNaN(submitted.getTime())) details.push({ label: 'Submitted', value: submitted.toLocaleString() });
  if (metadata.campaign_name) details.push({ label: 'Campaign', value: metadata.campaign_name });
  if (metadata.form_id) details.push({ label: 'Form', value: String(metadata.form_id) });
  if (metadata.ad_id) details.push({ label: 'Ad', value: String(metadata.ad_id) });

  return { metaId, answers, details, campaign: metadata.campaign_name || '' };
}