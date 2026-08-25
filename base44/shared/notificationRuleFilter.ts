/**
 * Filters a list of candidate INTERNAL-staff recipients by the NotificationRule
 * configured for `notificationKey`.
 *
 * Behavior:
 * - If no rule exists for the key, return all candidates (preserve legacy behavior).
 * - If rule.enabled === false, return [] (notification turned off entirely).
 * - Otherwise keep only candidates whose `role` is in rule.enabled_roles.
 *   If enabled_roles is empty, return [] (no roles selected = nobody gets it).
 *
 * External recipients (customers, subcontractors, the rep who owns a record) are
 * NOT meant to be gated here — pass only internal staff as candidates. Any failure
 * to read the rule falls back to returning all candidates so notifications keep
 * flowing (fail-open), since these are operational alerts.
 */
export async function filterRecipientsByNotificationRule(base44, notificationKey, candidateUsers) {
  if (!candidateUsers || candidateUsers.length === 0) return [];
  try {
    const rules = await base44.asServiceRole.entities.NotificationRule.filter({ notification_key: notificationKey });
    const rule = rules && rules[0];
    if (!rule) return candidateUsers;
    if (rule.enabled === false) return [];
    const enabledRoles = Array.isArray(rule.enabled_roles) ? rule.enabled_roles : [];
    if (enabledRoles.length === 0) return [];
    return candidateUsers.filter(u => u && u.role && enabledRoles.includes(u.role));
  } catch (e) {
    return candidateUsers;
  }
}

/**
 * Returns true if `channel` ('email' | 'in_app') is enabled on the rule.
 * Missing channels list = all channels allowed (preserve legacy behavior).
 */
export function isChannelEnabledForRule(rule, channel) {
  if (!rule) return true;
  if (!Array.isArray(rule.channels) || rule.channels.length === 0) return true;
  return rule.channels.includes(channel);
}