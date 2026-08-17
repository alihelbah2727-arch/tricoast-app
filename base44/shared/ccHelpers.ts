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
  const ccArr = (Array.isArray(existingCc) ? existingCc : [existingCc]).filter(Boolean) as string[];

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
 */
export async function getPurchasingRoleCCEmails(base44: any): Promise<string[]> {
  try {
    const users = await base44.asServiceRole.entities.User.filter({ role: 'po_orderer' });
    return (users || [])
      .map((u: any) => u?.email)
      .filter((e: string | undefined): e is string => !!e);
  } catch {
    return [];
  }
}