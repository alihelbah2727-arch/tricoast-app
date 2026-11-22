/**
 * Shared helper — ensures the sending user is CC'd on outgoing system emails.
 * Merges an existing CC list with the sender's email, de-duping against the
 * "to" recipients and the existing CC list. Returns undefined when there is
 * nothing to CC (so callers can always set `cc: buildSenderCc(...)` and let
 * JSON.stringify omit it).
 *
 * @param senderEmail  email of the logged-in user triggering the send (may be '')
 * @param toList       the "to" recipient(s), array or string
 * @param existingCc   any pre-existing CC list, array or string
 */
export function buildSenderCc(
  senderEmail?: string | null,
  toList?: string | string[],
  existingCc?: string | string[]
): string[] | undefined {
  const toArr = (Array.isArray(toList) ? toList : [toList]).filter(Boolean).map((e) => e.toLowerCase());
  const rawCc = (Array.isArray(existingCc) ? existingCc : [existingCc])
    .filter((e): e is string => Boolean(e))
    .map((e) => e.trim())
    .filter(Boolean);

  // A CC that repeats a "to" recipient (the same person, often typed in a
  // different case) is not a meaningful CC, and Resend rejects the whole email
  // for it. Drop it here so the send is not lost over a redundant address.
  const seen = new Set<string>();
  const ccArr = rawCc.filter((e) => {
    const lower = e.toLowerCase();
    if (toArr.includes(lower) || seen.has(lower)) return false;
    seen.add(lower);
    return true;
  });

  if (!senderEmail) return ccArr.length ? ccArr : undefined;

  const lower = senderEmail.toLowerCase();
  if (toArr.includes(lower)) return ccArr.length ? ccArr : undefined;
  if (ccArr.map((c) => c.toLowerCase()).includes(lower)) return ccArr.length ? ccArr : undefined;

  return [...ccArr, senderEmail];
}

/**
 * Shared helper — returns the email addresses of all users in the purchasing
 * (po_orderer) role. Used to auto-CC purchasing on PO emails sent to vendors.
 * Returns [] if none or on error.
 *
 * Hard-coded overrides: jave44russell@gmail.com is explicitly excluded, and
 * kristina@tricoastrenos.com is always included (even without a po_orderer
 * role assignment).
 */
const PURCHASING_CC_EXCLUDE = new Set(['jave44russell@gmail.com']);
const PURCHASING_CC_ALWAYS_INCLUDE = ['kristina@tricoastrenos.com'];

export async function getPurchasingRoleCCEmails(base44: any): Promise<string[]> {
  const result = new Set<string>();
  try {
    const users = await base44.asServiceRole.entities.User.filter({ role: 'po_orderer' });
    for (const u of users || []) {
      if (u?.email) result.add(u.email.toLowerCase());
    }
  } catch {
    /* fall through to include the always-include list */
  }
  for (const e of PURCHASING_CC_EXCLUDE) result.delete(e);
  for (const e of PURCHASING_CC_ALWAYS_INCLUDE) result.add(e.toLowerCase());
  return Array.from(result);
}