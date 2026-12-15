// New UI: which leads belong to the same customer ("repeat customers").
//
// Two leads are the same customer when:
//   - one is linked to the other (parent_lead_id, set by staff or when a lead was
//     created for a customer who already had one), or
//   - they have the same name AND the same email, or
//   - they have the same name AND the same phone number (last 10 digits).
//
// Email alone is not enough: on the live copy one address is on 47 leads for 45
// different people (a store or staff address typed in when the customer had none).
// Links are followed through, so A~B and B~C puts A, B and C together.

const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9À-ɏ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const normEmail = (s) => String(s || '').trim().toLowerCase();
const normPhone = (s) => {
  const d = String(s || '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? d : '';
};

/**
 * @param {Array<object>} leads
 * @returns {{ groupOf: Map<string,string>, members: Map<string,Array<object>> }}
 *   groupOf: lead id -> group key, only for leads whose customer has 2+ leads.
 *   members: group key -> that customer's leads, newest first.
 */
export function repeatCustomerIndex(leads = []) {
  const parent = new Map();
  const find = (id) => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r);
    let c = id;
    while (parent.get(c) !== r) { const n = parent.get(c); parent.set(c, r); c = n; }
    return r;
  };
  const union = (a, b) => {
    const ra = find(a); const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  const byId = new Map();
  for (const l of leads) {
    if (!l?.id) continue;
    byId.set(l.id, l);
    parent.set(l.id, l.id);
  }

  const firstByKey = new Map();
  const join = (key, id) => {
    if (!key) return;
    const first = firstByKey.get(key);
    if (first) union(first, id); else firstByKey.set(key, id);
  };

  for (const l of byId.values()) {
    if (l.parent_lead_id && byId.has(l.parent_lead_id)) union(l.parent_lead_id, l.id);
    const name = normName(l.customer_name);
    if (!name) continue;
    const email = normEmail(l.email);
    const phone = normPhone(l.phone);
    if (email) join(`e|${name}|${email}`, l.id);
    if (phone) join(`p|${name}|${phone}`, l.id);
  }

  const all = new Map();
  for (const id of byId.keys()) {
    const root = find(id);
    if (!all.has(root)) all.set(root, []);
    all.get(root).push(byId.get(id));
  }

  const groupOf = new Map();
  const members = new Map();
  const time = (l) => new Date(l.created_date || 0).getTime() || 0;
  for (const [root, list] of all) {
    if (list.length < 2) continue;
    list.sort((a, b) => time(b) - time(a));
    members.set(root, list);
    for (const l of list) groupOf.set(l.id, root);
  }
  return { groupOf, members };
}

/** The other leads of this lead's customer (newest first), or [] if it is their only lead. */
export function otherLeadsOf(index, lead) {
  const key = index?.groupOf?.get(lead?.id);
  if (!key) return [];
  return index.members.get(key).filter((l) => l.id !== lead.id);
}
