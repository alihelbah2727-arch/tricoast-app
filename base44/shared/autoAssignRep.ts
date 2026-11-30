/**
 * Shared lead auto-assignment for the lead-automation system.
 *
 * Uses the unified Store catalog. Each StoreCatalog record carries the routing
 * config (status, lead_types, representative_emails). Routes a new inbound lead
 * to a rep, in priority:
 *   1. Store match — the lead's store_number maps to an Active StoreCatalog record
 *      whose lead_types (if any) include the lead's renovation_type. Round-robin
 *      among that store's reps, avoiding the rep who took the most recent lead for
 *      the store. Respects RepCapacityConfig (is_active / on_leave / max_open_leads).
 *   2. Lead-type match — union of reps from every Active store whose lead_types
 *      include the lead's renovation_type. Round-robin the lightest-loaded available
 *      rep, avoiding the rep who took the most recent lead of the same type.
 *   3. RepCapacityConfig — active, on-capacity reps in the lead's region (lightest load).
 *   4. No match — the lead is left unassigned so it surfaces in the Lead Automation
 *      intake tab for manual management and assignment. There is no automatic
 *      fallback to an arbitrary non-admin user.
 *
 * Open-load is computed from recent Lead records whose status is an open state.
 */

import { canonicalRenovationType } from './leadTypeMapper.ts';

const OPEN_STATUSES = ['New', 'In Progress', 'Pending', 'On Hold'];

// Sales category → renovation subtypes mapping (mirrors src/lib/leadTypeMap.js).
// Lead Automation routing is configured by Sales category; an inbound lead
// carries a renovation subtype, so we reverse-map it to its category(ies) to
// decide whether a store or LeadTypeAssignment covers it.
const LEAD_TYPE_RENOVATION_MAP: Record<string, string[]> = {
  Bathroom: ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Tub to Shower Conversion', 'Basement Bath New Build'],
  'Tub to Shower Conversion': ['Tub to Shower Conversion'],
  Kitchen: ['Full Kitchen Renovation'],
  Tiles: ['Tile Install'],
  Basement: ['Basement Bath New Build'],
  Measure: ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build', 'Full Kitchen Renovation', 'Home Renos', 'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install'],
  'Accessible Homes': ['Home Renos'],
  INSTALL: ['Home Renos', 'Tile Install'],
  'Purchase Order': ['Miscellaneous Fees'],
  'Revised Purchase Order': ['Miscellaneous Fees'],
  'Cancelled Purchase Order': ['Miscellaneous Fees'],
};

function categoriesForRenovationType(renovationType: string): string[] {
  // Normalize variant spellings ("3 Piece Bathroom" → "3PC Bathroom") so a
  // parsed lead still matches the allocation configured for its enum value.
  const rt = String(canonicalRenovationType(renovationType) || renovationType).toLowerCase();
  const cats: string[] = [];
  for (const [cat, types] of Object.entries(LEAD_TYPE_RENOVATION_MAP)) {
    if (types.some((t) => t.toLowerCase() === rt)) cats.push(cat);
  }
  return cats;
}

// True when a configured lead-type/category value covers a lead's renovation subtype.
// Matches directly (legacy renovation-type entries + project types) or via category.
function leadTypeCoversRenovation(leadType: string, renovationType: string): boolean {
  const lt = String(leadType).toLowerCase();
  const rt = String(canonicalRenovationType(renovationType) || renovationType).toLowerCase();
  if (lt === rt) return true;
  return categoriesForRenovationType(rt).some((c) => c.toLowerCase() === lt);
}

function storeCoversRenovation(types: string[], renovationType: string | null | undefined): boolean {
  if (!types.length || !renovationType) return true;
  return types.some((t) => leadTypeCoversRenovation(t, String(renovationType)));
}

// Categories that "cover" almost every renovation subtype. They must never
// match a store override implicitly — a Measure allocation would otherwise be
// applied to every Bathroom / Tub-to-Shower / Basement lead and hand them all
// to the Measure rep. They only apply to leads whose own lead type is that
// category (matched exactly below).
const CATCH_ALL_CATEGORIES = new Set(['measure', 'install']);

// Resolve each store rep's effective target percentage (0-100) for a lead: a
// per-lead-type override (lead_type_rep_percentages) takes precedence over the
// store's default rep_percentages. Both arrays are parallel to
// representative_emails. Returns one entry per rep with { email, pct }.
// An override key matches, in order: the lead's own lead_type (the sales
// category the allocation is configured against), the lead's exact renovation
// subtype, then a category that covers the subtype (catch-alls excluded).
function resolveStoreRepPercents(
  store: any,
  renovationType: string | null | undefined,
  leadType?: string | null
) {
  const emails: string[] = Array.isArray(store.representative_emails) ? store.representative_emails.filter(Boolean) : [];
  const n = emails.length;
  let pcts: (number | undefined)[] = Array.isArray(store.rep_percentages) ? store.rep_percentages.slice(0, n) : [];
  while (pcts.length < n) pcts.push(undefined);
  if (renovationType || leadType) {
    const overrides = store.lead_type_rep_percentages || {};
    const keys = Object.keys(overrides);
    const lt = String(leadType || '').trim().toLowerCase();
    const rt = String(renovationType || '').trim().toLowerCase();
    let matched = lt ? keys.find((k) => k.trim().toLowerCase() === lt) : undefined;
    if (!matched && rt) matched = keys.find((k) => k.trim().toLowerCase() === rt);
    if (!matched && renovationType) {
      matched = keys.find(
        (k) =>
          !CATCH_ALL_CATEGORIES.has(k.trim().toLowerCase()) &&
          leadTypeCoversRenovation(k, renovationType)
      );
    }
    if (matched) {
      pcts = ((overrides as any)[matched] || []).slice(0, n);
      while (pcts.length < n) pcts.push(undefined);
    }
  }
  return emails.map((e, i) => ({ email: e, pct: Number(pcts[i]) || 0 }));
}

export interface LeadRouteContext {
  lead_type?: string | null;
  renovation_type?: string | null;
  project_type?: string | null;
  store_number?: string | null;
  store_name?: string | null;
  region?: string | null;
}

export interface AssignmentResult {
  rep_email: string | null;
  rep_name: string | null;
  matched_rule: 'lead_type' | 'store' | 'capacity_region' | 'none';
}

function norm(email?: string | null): string {
  return (email || '').toLowerCase();
}

export async function autoAssignRep(
  base44: any,
  ctx: LeadRouteContext
): Promise<AssignmentResult> {
  const [users, stores, capacityConfigs, recentLeads, leadTypeAssignments] = await Promise.all([
    base44.asServiceRole.entities.User.list(),
    base44.asServiceRole.entities.StoreCatalog.list('-updated_date', 1000),
    base44.asServiceRole.entities.RepCapacityConfig.list('-updated_date', 200),
    base44.asServiceRole.entities.Lead.list('-created_date', 500),
    base44.asServiceRole.entities.LeadTypeAssignment.list('-created_date', 1000),
  ]);

  const userByEmail = new Map<string, any>();
  for (const u of users) {
    if (u.email) userByEmail.set(norm(u.email), u);
  }
  const nameByEmail = (email: string | null): string => {
    if (!email) return '';
    const u = userByEmail.get(norm(email));
    return u?.full_name || '';
  };

  // Region of a rep, resolved from the User record. Used to keep lead-type and
  // store-fallback routing inside the lead's region — an out-of-region rep must
  // never inherit a lead just because the in-region store rep is unavailable.
  const regionOf = (email: string | null): string => {
    if (!email) return '';
    const u = userByEmail.get(norm(email));
    return (u?.region as string) || '';
  };

  // Open-lead count per rep
  const openCount: Record<string, number> = {};
  for (const l of recentLeads) {
    if (!l.assigned_to_email) continue;
    if (!OPEN_STATUSES.includes(l.status)) continue;
    const k = norm(l.assigned_to_email);
    openCount[k] = (openCount[k] || 0) + 1;
  }

  const capByRep = new Map<string, any>();
  for (const c of capacityConfigs) {
    if (c.rep_email) capByRep.set(norm(c.rep_email), c);
  }
  const today = new Date().toISOString().split('T')[0];

  function isAvailable(repEmail: string | null): boolean {
    if (!repEmail) return false;
    const cap = capByRep.get(norm(repEmail));
    if (!cap) return true;
    if (cap.is_active === false) return false;
    if (cap.on_leave) {
      if (!cap.leave_start_date && !cap.leave_end_date) return false;
      if (cap.leave_start_date && today < cap.leave_start_date) return true;
      if (cap.leave_end_date && today > cap.leave_end_date) return true;
      return false;
    }
    return true;
  }

  function hasCapacity(repEmail: string | null): boolean {
    if (!repEmail) return false;
    const cap = capByRep.get(norm(repEmail));
    if (!cap) return true;
    if (!cap.max_open_leads || cap.max_open_leads <= 0) return true;
    return (openCount[norm(repEmail)] || 0) < cap.max_open_leads;
  }

  function eligible(email: string | null): boolean {
    return !!email && isAvailable(email) && hasCapacity(email);
  }

  function pickLightest(emails: (string | null)[]): string | null {
    let best: string | null = null;
    let bestCount = Infinity;
    for (const e of emails) {
      if (!e || !eligible(e)) continue;
      const cnt = openCount[norm(e)] || 0;
      if (cnt < bestCount) {
        bestCount = cnt;
        best = e;
      }
    }
    return best;
  }

  // Round-robin: prefer a rep different from whoever took the most recent matching
  // lead; among the rest pick the lightest loaded.
  function roundRobin(candidates: string[], lastRepEmail: string | null): string | null {
    const avail = candidates.filter(eligible);
    if (avail.length === 0) return null;
    if (lastRepEmail && avail.length > 1) {
      const diff = avail.find((e) => norm(e) !== norm(lastRepEmail));
      if (diff) return diff;
    }
    return pickLightest(avail) || avail[0];
  }

  // 0. Project-type LeadTypeAssignment — for lead types that have no
  //    renovation_type enum value (e.g. "Renos for Realtors"), the parser sets
  //    project_type instead. An explicit LeadTypeAssignment for that project
  //    type takes precedence over store routing so a dedicated rep (e.g. 100%)
  //    always receives these leads.
  if (!ctx.renovation_type && ctx.project_type) {
    const type = String(ctx.project_type).toLowerCase();
    const rows = leadTypeAssignments.filter(
      (a: any) => a.rep_email && String(a.renovation_type).toLowerCase() === type
    );
    if (rows.length > 0) {
      const reps: string[] = rows.map((a: any) => a.rep_email);
      const pctRaw: number[] = rows.map((a: any) => Number(a.percentage) || 0);
      let totalPct = 0;
      for (let i = 0; i < reps.length; i++) totalPct += pctRaw[i] || 0;
      const targetShare: Record<string, number> = {};
      reps.forEach((e, i) => {
        const p = totalPct > 0 ? (pctRaw[i] || 0) / totalPct : 1 / reps.length;
        targetShare[norm(e)] = Math.max(p, 0);
      });
      const typeCount: Record<string, number> = {};
      for (const e of reps) typeCount[norm(e)] = 0;
      for (const l of recentLeads) {
        if (!l.assigned_to_email) continue;
        const ltype = (l.renovation_type || l.project_type || '').toLowerCase();
        if (ltype !== type) continue;
        const k = norm(l.assigned_to_email);
        if (k in typeCount) typeCount[k]++;
      }
      const avail = reps.filter(eligible);
      if (avail.length > 0) {
        const totalTypeCount = avail.reduce((s, e) => s + typeCount[norm(e)], 0);
        let chosen: string | null = null;
        let bestRatio = Infinity;
        for (const e of avail) {
          const k = norm(e);
          const target = targetShare[k] || 0;
          if (target <= 0) continue;
          const actual = totalTypeCount > 0 ? typeCount[k] / totalTypeCount : 0;
          const ratio = actual / target;
          if (ratio < bestRatio) { bestRatio = ratio; chosen = e; }
        }
        if (!chosen) chosen = pickLightest(avail) || avail[0];
        if (chosen) {
          return { rep_email: chosen, rep_name: nameByEmail(chosen) || (rows.find((a: any) => norm(a.rep_email) === norm(chosen))?.rep_name || ''), matched_rule: 'lead_type' };
        }
      }
    }
  }

  // 1. Store match
  // Store numbers are compared trimmed: the Store catalog carries entries saved
  // with stray whitespace ("7046  "), and an exact string compare would miss the
  // store's own allocation and silently fall through to region-wide routing.
  const storeKey = (v: any): string => String(v ?? '').trim();
  if (ctx.store_number) {
    const store = stores.find(
      (s: any) => storeKey(s.store_number) === storeKey(ctx.store_number) && s.status !== 'Inactive'
    );
    if (store) {
      const types: string[] = Array.isArray(store.lead_types) ? store.lead_types : [];
      const typeOk = storeCoversRenovation(types, ctx.renovation_type);
      if (typeOk) {
        // Exclude reps who have an explicit 0% LeadTypeAssignment share for this
        // lead's renovation type — a 0% rep must never receive leads of that
        // type through the store-match path. Applies to every lead type with
        // LeadTypeAssignment rows. Only applied when at least one rep holds a
        // positive share for the type (all-zero means even split).
        let storeReps: string[] = (Array.isArray(store.representative_emails) ? store.representative_emails : []).filter(Boolean);
        // Honor the store's own allocation: drop reps whose effective percentage
        // for this lead type (per-lead-type override if present, else the store
        // default) is 0 — but only when at least one rep on the store holds a
        // positive share (all-zero / empty means even split).
        if (ctx.renovation_type && storeReps.length > 0) {
          const resolved = resolveStoreRepPercents(store, ctx.renovation_type, ctx.lead_type);
          const hasPositive = resolved.some((r) => r.pct > 0);
          if (hasPositive) {
            const blocked = new Set<string>();
            for (const r of resolved) {
              if (r.pct <= 0) blocked.add(norm(r.email));
            }
            storeReps = storeReps.filter((e) => !blocked.has(norm(e)));
          }
        }
        if (ctx.renovation_type) {
          const typeRows = leadTypeAssignments.filter(
            (a: any) => a.rep_email && leadTypeCoversRenovation(String(a.renovation_type), String(ctx.renovation_type))
          );
          const hasPositive = typeRows.some((a: any) => (Number(a.percentage) || 0) > 0);
          if (hasPositive) {
            const blocked = new Set<string>();
            for (const a of typeRows) {
              if ((Number(a.percentage) || 0) <= 0) blocked.add(norm(a.rep_email));
            }
            storeReps = storeReps.filter((e) => !blocked.has(norm(e)));
          }
        }
        const reps: string[] = storeReps;
        if (reps.length > 0) {
          // Round-robin evenly: pick the eligible rep with the fewest leads
          // assigned for this store; tie-break by whoever hasn't received a
          // store lead the longest (oldest last assignment first). This keeps
          // assignments distributed evenly across every consultant on the store.
          const storeCount: Record<string, number> = {};
          const lastAt: Record<string, number> = {};
          for (const e of reps) {
            storeCount[norm(e)] = 0;
            lastAt[norm(e)] = -Infinity;
          }
          for (const l of recentLeads) {
            if (!l.assigned_to_email) continue;
            if (storeKey(l.store_number) !== storeKey(ctx.store_number)) continue;
            const k = norm(l.assigned_to_email);
            if (k in storeCount) {
              storeCount[k]++;
              const ts = l.created_date ? new Date(l.created_date).getTime() : 0;
              if (ts > lastAt[k]) lastAt[k] = ts;
            }
          }
          const avail = reps.filter(eligible);
          if (avail.length > 0) {
            avail.sort((a, b) => {
              const ka = norm(a), kb = norm(b);
              if (storeCount[ka] !== storeCount[kb]) return storeCount[ka] - storeCount[kb];
              return lastAt[ka] - lastAt[kb];
            });
            const chosen = avail[0];
            const idx = reps.indexOf(chosen);
            return {
              rep_email: chosen,
              rep_name: nameByEmail(chosen) || (Array.isArray(store.rep_names) ? store.rep_names[idx] || '' : ''),
              matched_rule: 'store',
            };
          }
        }
      }
    }
  }

  // 2. Lead-type match — explicit LeadTypeAssignment rows (with percentages) first,
  //    falling back to the union of reps from active stores that list this lead type.
  if (ctx.renovation_type) {
    const type = String(ctx.renovation_type).toLowerCase();
    const rows = leadTypeAssignments.filter(
      (a: any) => a.rep_email && leadTypeCoversRenovation(String(a.renovation_type), String(ctx.renovation_type))
    );
    if (rows.length > 0) {
      const reps: string[] = rows.map((a: any) => a.rep_email);
      const pctRaw: number[] = rows.map((a: any) => Number(a.percentage) || 0);
      let totalPct = 0;
      for (let i = 0; i < reps.length; i++) totalPct += pctRaw[i] || 0;
      const targetShare: Record<string, number> = {};
      reps.forEach((e, i) => {
        const p = totalPct > 0 ? (pctRaw[i] || 0) / totalPct : 1 / reps.length;
        targetShare[norm(e)] = Math.max(p, 0);
      });
      const typeCount: Record<string, number> = {};
      const lastAt: Record<string, number> = {};
      for (const e of reps) { typeCount[norm(e)] = 0; lastAt[norm(e)] = -Infinity; }
      for (const l of recentLeads) {
        if (!l.assigned_to_email) continue;
        if (!l.renovation_type || String(l.renovation_type).toLowerCase() !== type) continue;
        const k = norm(l.assigned_to_email);
        if (k in typeCount) {
          typeCount[k]++;
          const ts = l.created_date ? new Date(l.created_date).getTime() : 0;
          if (ts > lastAt[k]) lastAt[k] = ts;
        }
      }
      let avail = reps.filter(eligible);
      if (ctx.region) avail = avail.filter((e) => regionOf(e) === ctx.region);
      if (avail.length > 0) {
        const totalTypeCount = avail.reduce((s, e) => s + typeCount[norm(e)], 0);
        let chosen: string | null = null;
        let bestRatio = Infinity;
        for (const e of avail) {
          const k = norm(e);
          const target = targetShare[k] || 0;
          if (target <= 0) continue;
          const actual = totalTypeCount > 0 ? typeCount[k] / totalTypeCount : 0;
          const ratio = actual / target;
          if (ratio < bestRatio) { bestRatio = ratio; chosen = e; }
        }
        if (!chosen) {
          avail.sort((a, b) => {
            const ka = norm(a), kb = norm(b);
            if (typeCount[ka] !== typeCount[kb]) return typeCount[ka] - typeCount[kb];
            return lastAt[ka] - lastAt[kb];
          });
          chosen = avail[0];
        }
        if (chosen) {
          return { rep_email: chosen, rep_name: nameByEmail(chosen), matched_rule: 'lead_type' };
        }
      }
    } else {
      // No explicit assignment rows for this type — union reps from active stores.
      const typeReps = new Set<string>();
      for (const s of stores) {
        if (s.status === 'Inactive') continue;
        const types: string[] = Array.isArray(s.lead_types) ? s.lead_types : [];
        if (!storeCoversRenovation(types, String(ctx.renovation_type))) continue;
        for (const e of Array.isArray(s.representative_emails) ? s.representative_emails : []) {
          if (e) typeReps.add(e);
        }
      }
      let typeRepList = Array.from(typeReps);
      if (ctx.region) typeRepList = typeRepList.filter((e) => regionOf(e) === ctx.region);
      if (typeRepList.length > 0) {
        const recentForType = recentLeads.find(
          (l: any) =>
            l.assigned_to_email &&
            l.renovation_type &&
            String(l.renovation_type).toLowerCase() === type
        );
        const chosen = roundRobin(typeRepList, recentForType?.assigned_to_email || null);
        if (chosen) {
          return { rep_email: chosen, rep_name: nameByEmail(chosen), matched_rule: 'lead_type' };
        }
      }
    }
  }

  // 3. RepCapacityConfig active reps in the lead's region
  const regionActive = capacityConfigs
    .filter((c: any) => c.rep_email && eligible(c.rep_email))
    .filter((c: any) => {
      if (!ctx.region) return true;
      const u = userByEmail.get(norm(c.rep_email));
      return !!u && u.region === ctx.region;
    })
    .map((c: any) => c.rep_email);
  if (regionActive.length > 0) {
    const chosen = pickLightest(regionActive);
    if (chosen) {
      return { rep_email: chosen, rep_name: nameByEmail(chosen), matched_rule: 'capacity_region' };
    }
  }

  // 4. No eligible rep — leave unassigned so the lead surfaces in the Lead
  //    Automation intake tab for manual review/assignment. Do NOT fall back to
  //    an arbitrary non-admin user; that silently routes leads to the wrong rep.
  return { rep_email: null, rep_name: null, matched_rule: 'none' };
}