// deno-lint-ignore-file no-undef
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

// Returns whether the calling app user has connected their Outlook account via
// the app-user connector. The frontend Profile page uses this to show the
// "Connect Outlook" / "Connected" state for any role that uses "Open in Outlook"
// PO drafts — currently admin and po_orderer (purchasing) roles.
const OUTLOOK_CONNECTOR_ID = '69fe47d47271a0db3c7ddfda';

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // getCurrentAppUserConnection throws when the user has not yet authorized the
    // connector — that is the "not connected" state, not an error.
    let connected = false;
    try {
      const { accessToken } = await base44.asServiceRole.connectors.getCurrentAppUserConnection(OUTLOOK_CONNECTOR_ID);
      connected = !!accessToken;
    } catch {
      connected = false;
    }

    return Response.json({ connected });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}