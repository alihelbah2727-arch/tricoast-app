import { isCommittedAddOn, addOnScopeChangeLines, money } from './addOnRollup.ts';

/**
 * Operational review flags for a committed add-on.
 *
 * When an add-on is signed it changes the main job's scope. The teams that own
 * the work — scheduling, purchasing, project management — must SEE that change,
 * but nothing may be booked, ordered, assigned or scheduled automatically: a
 * duplicate POs, extra schedule or double assignment would double the job's
 * cost. So the change is raised as an action pin on the main job, visible to
 * those roles, and each team decides what to amend.
 *
 * Idempotent: one pin per add-on (`item_id`) per job, so re-signing, editing or
 * re-running the flow never stacks duplicate flags.
 */

export const ADDON_REVIEW_ROLES = [
  'scheduling',
  'po_orderer',
  'purchasing',
  'project_manager',
  'senior_project_manager',
  'operations_manager',
];

export async function raiseAddOnReviewFlag(base44: any, addon: any, parent: any) {
  if (!addon || !parent?.id) return { created: false, reason: 'missing_parent' };
  if (!isCommittedAddOn(addon)) return { created: false, reason: 'not_committed' };

  const itemId = `addon-review-${addon.id}`;
  const existing = await base44.asServiceRole.entities.ActionPin.filter({
    quote_id: parent.id,
    item_id: itemId,
  });
  if ((existing || []).some((p: any) => p.is_active !== false)) {
    return { created: false, reason: 'already_flagged', pin_id: existing[0]?.id };
  }

  const lines = addOnScopeChangeLines(addon).slice(0, 6);
  const amount = money(addon.total);
  const message = `Signed add-on ${addon.quote_number || ''} (${amount < 0 ? '-' : '+'}$${Math.abs(amount).toFixed(2)}) changes this job's scope. `
    + 'Review scheduling, contractor assignments, materials/POs and PM tasks — nothing has been booked or ordered automatically.'
    + (lines.length ? ` Changes: ${lines.join('; ')}` : '');

  const pin = await base44.asServiceRole.entities.ActionPin.create({
    item_id: itemId,
    quote_id: parent.id,
    quote_customer_name: parent.customer_name || addon.customer_name || '',
    message,
    target_roles: ADDON_REVIEW_ROLES,
    pinned_by_name: 'TriCoast OS',
    pinned_by_email: 'system',
    is_active: true,
  });

  return { created: true, pin_id: pin?.id, addon_id: addon.id, quote_id: parent.id };
}