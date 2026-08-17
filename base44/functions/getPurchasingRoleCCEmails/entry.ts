import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const PURCHASING_CC_EXCLUDE = new Set(['jave44russell@gmail.com']);
const PURCHASING_CC_ALWAYS_INCLUDE = ['kristina@tricoastrenos.com'];

async function getPurchasingRoleCCEmails(base44: any): Promise<string[]> {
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

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const emails = await getPurchasingRoleCCEmails(base44);

    // Always include the sending user so they're CC'd on their own PO send.
    const sender = (user.email || '').toLowerCase();
    const withSender = sender && !emails.map((e: string) => e.toLowerCase()).includes(sender)
      ? [...emails, sender]
      : emails;

    return Response.json({ emails: withSender });
  } catch (error) {
    console.error('getPurchasingRoleCCEmails error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});