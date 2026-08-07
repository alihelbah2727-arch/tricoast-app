/**
 * Shared lead auto-assignment for the lead-automation system.
 *
 * Routes a new inbound lead to a rep using the configured rules, in priority:
 *   1. LeadTypeAssignment  — explicit per renovation_type -> rep
 *   2. StoreAssignment     — one-to-many store -> rep(s); pick the assigned rep with the lightest open-load
 *   3. RepCapacityConfig   — active, on-capacity reps in the lead's region
 *   4. Fallback            — any active non-admin rep, lightest open-load
 *
 * Capacity is enforced via RepCapacityConfig (is_active / on_leave window / max_open_leads).
 * Open-load is computed from recent Lead records whose status is an open state.
 */

const OPEN_STATUSES = ['New', 'In Progress', 'Pending', 'On Hold'];

export interface LeadRouteContext {
  renovation_type?: string | null;
  store_number?: string | null;
  store_name?: string | null;
  region?: string | null;
}

export interface AssignmentResult {
  rep_email: string | null;
  rep_name: string | null;
  matched_rule: 'lead_type' | 'store' | 'capacity_region' | 'fallback' | 'none';
}

function norm(email?: string | null): string {
  return (email || '').toLowerCase();
}

export async function autoAssignRep(
  base44: any,
  ctx: LeadRouteContext
): Promise<AssignmentResult> {
  const [
    users,
    storeAssignments,
    typeAssignments,
    capacityConfigs,
    recentLeads,
  ] = await Promise.all([
    base44.asServiceRole.entities.User.list(),
    base44.asServiceRole.entities.StoreAssignment.list('-updated_date', 200),
    base44.asServiceRole.entities.LeadTypeAssignment.list('-updated_date', 200),
    base44.asServiceRole.entities.RepCapacityConfig.list('-updated_date', 200),
    base44.asServiceRole.entities.Lead.list('-created_date', 500),
  ]);

  const userByEmail = new Map<string, any>();
  for (const u of users) {
    if (u.email) userByEmail.set(norm(u.email), u);
  }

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
    if (!cap) return true; // no rule configured = available
    if (cap.is_active === false) return false;
    if (cap.on_leave) {
      if (!cap.leave_start_date && !cap.leave_end_date) return false; // unbounded leave
      if (cap.leave_start_date && today < cap.leave_start_date) return true; // leave starts in the future
      if (cap.leave_end_date && today > cap.leave_end_date) return true; // leave already ended
      return false; // inside the leave window
    }
    return true;
  }

  function hasCapacity(repEmail: string | null): boolean {
    if (!repEmail) return false;
    const cap = capByRep.get(norm(repEmail));
    if (!cap) return true;
    if (!cap.max_open_leads || cap.max_open_leads <= 0) return true; // 0 = unlimited
    return (openCount[norm(repEmail)] || 0) < cap.max_open_leads;
  }

  function pickLightest(emails: (string | null)[]): string | null {
    let best: string | null = null;
    let bestCount = Infinity;
    for (const e of emails) {
      if (!e) continue;
      if (!isAvailable(e) || !hasCapacity(e)) continue;
      const cnt = openCount[norm(e)] || 0;
      if (cnt < bestCount) {
        bestCount = cnt;
        best = e;
      }
    }
    return best;
  }

  // 1. LeadTypeAssignment + StoreAssignment intersection — reps who cover BOTH this
  //    store and this lead type. These are the most specific match; round-robin to the
  //    lightest-loaded available rep among them.
  if (ctx.renovation_type && ctx.store_number) {
    const type = String(ctx.renovation_type).toLowerCase();
    const typeReps = new Set(
      typeAssignments
        .filter((a: any) => a.renovation_type && String(a.renovation_type).toLowerCase() === type)
        .map((a: any) => a.rep_email)
        .filter(Boolean)
    );
    const bothReps = storeAssignments
      .filter(
        (a: any) =>
          String(a.store_number) === String(ctx.store_number) &&
          typeReps.has(a.rep_email)
      )
      .filter((a: any) => isAvailable(a.rep_email) && hasCapacity(a.rep_email));
    if (bothReps.length > 0) {
      let chosen: string | null = null;
      const recentForStoreType = recentLeads.find(
        (l: any) =>
          l.assigned_to_email &&
          String(l.store_number) === String(ctx.store_number)
      );
      if (recentForStoreType && bothReps.length > 1) {
        chosen = (bothReps.find(
          (a: any) => norm(a.rep_email) !== norm(recentForStoreType.assigned_to_email)
        )?.rep_email) || null;
      }
      if (!chosen) chosen = bothReps[0].rep_email;
      const u = userByEmail.get(norm(chosen));
      const repName = u?.full_name || bothReps.find((a: any) => a.rep_email === chosen)?.rep_name || '';
      return { rep_email: chosen, rep_name: repName, matched_rule: 'lead_type' };
    }
  }

  // 2. LeadTypeAssignment — explicit per-renovation-type routing. Round-robin across
  //    every rep assigned to this lead type (a type may have multiple reps), picking the
  //    lightest-loaded available one.
  if (ctx.renovation_type) {
    const type = String(ctx.renovation_type).toLowerCase();
    const typeReps = typeAssignments.filter(
      (a: any) => a.renovation_type && String(a.renovation_type).toLowerCase() === type
    );
    const availableTypeReps = typeReps.filter(
      (a: any) => isAvailable(a.rep_email) && hasCapacity(a.rep_email)
    );
    if (availableTypeReps.length > 0) {
      let chosen: string | null = null;
      const recentForType = recentLeads.find(
        (l: any) =>
          l.assigned_to_email &&
          l.renovation_type &&
          String(l.renovation_type).toLowerCase() === type
      );
      if (recentForType && availableTypeReps.length > 1) {
        chosen = (availableTypeReps.find(
          (a: any) => norm(a.rep_email) !== norm(recentForType.assigned_to_email)
        )?.rep_email) || null;
      }
      if (!chosen) {
        const picked = pickLightest(availableTypeReps.map((a: any) => a.rep_email));
        chosen = picked || availableTypeReps[0].rep_email;
      }
      const u = userByEmail.get(norm(chosen));
      const repName = u?.full_name || availableTypeReps.find((a: any) => a.rep_email === chosen)?.rep_name || '';
      return { rep_email: chosen, rep_name: repName, matched_rule: 'lead_type' };
    }
  }

  // 3. StoreAssignment — round-robin across the store's assigned reps (true 50/50 split):
  //    route to the assigned rep who did NOT receive the most recent lead from this store,
  //    still respecting RepCapacityConfig (is_active / on_leave / max_open_leads).
  if (ctx.store_number) {
    const storeReps = storeAssignments.filter(
      (a: any) => String(a.store_number) === String(ctx.store_number)
    );
    const availableReps = storeReps.filter(
      (a: any) => isAvailable(a.rep_email) && hasCapacity(a.rep_email)
    );
    if (availableReps.length > 0) {
      let chosen: string | null = null;
      // Find the most recent lead for this store to determine who is "next" in rotation
      const recentForStore = recentLeads.find(
        (l: any) => l.assigned_to_email && String(l.store_number) === String(ctx.store_number)
      );
      if (recentForStore && availableReps.length > 1) {
        chosen = (availableReps.find(
          (a: any) => norm(a.rep_email) !== norm(recentForStore.assigned_to_email)
        )?.rep_email) || null;
      }
      if (!chosen) chosen = availableReps[0].rep_email;
      const u = userByEmail.get(norm(chosen));
      const repName = u?.full_name || storeReps.find((a: any) => a.rep_email === chosen)?.rep_name || '';
      return { rep_email: chosen, rep_name: repName, matched_rule: 'store' };
    }
  }

  // 4. RepCapacityConfig active reps in the lead's region
  const regionActive = capacityConfigs
    .filter((c: any) => c.rep_email && isAvailable(c.rep_email) && hasCapacity(c.rep_email))
    .filter((c: any) => {
      if (!ctx.region) return true;
      const u = userByEmail.get(norm(c.rep_email));
      return !!u && u.region === ctx.region;
    })
    .map((c: any) => c.rep_email);
  if (regionActive.length > 0) {
    const chosen = pickLightest(regionActive);
    if (chosen) {
      const u = userByEmail.get(norm(chosen));
      return { rep_email: chosen, rep_name: u?.full_name || '', matched_rule: 'capacity_region' };
    }
  }

  // 5. Fallback — any active non-admin rep, lightest load
  const fallbackEmails = users
    .filter((u: any) => u.email && u.role !== 'admin' && u.is_active !== false)
    .map((u: any) => u.email);
  const chosen = pickLightest(fallbackEmails);
  if (chosen) {
    const u = userByEmail.get(norm(chosen));
    return { rep_email: chosen, rep_name: u?.full_name || '', matched_rule: 'fallback' };
  }

  return { rep_email: null, rep_name: null, matched_rule: 'none' };
}