import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { resolveContractLink } from '../../shared/quoteAccessLinks.ts';
import {
  accessCodeState,
  issueAccessCode,
  maskPhone,
  verifyAccessCode,
} from '../../shared/contractAccessCode.ts';

// Who may see or re-send a contract access code. Consultants reach their own
// quotes through the sales-rep check below, exactly like the signing link.
const STAFF_ROLES = [
  'admin', 'sales_manager', 'scheduling', 'finance', 'contract_admin',
  'po_orderer', 'project_manager', 'data_admin', 'hr',
];

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { action, quote_id, token, code } = body || {};

    if (!action || !quote_id) {
      return Response.json({ error: 'action and quote_id are required' }, { status: 400 });
    }

    // ---- Customer actions: authorized by the contract link token ----
    if (action === 'verify' || action === 'request') {
      const link = await resolveContractLink(base44, quote_id, token);
      if (!link) {
        return Response.json(
          { error: 'This link is no longer valid. Please ask your consultant for a new one.' },
          { status: 403 }
        );
      }

      const quote = await base44.asServiceRole.entities.Quote
        .get(quote_id)
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

      if (action === 'verify') {
        const result = await verifyAccessCode(base44, quote_id, code);
        if (!result.ok) {
          const message = result.reason === 'expired'
            ? 'That code has expired. Request a new code to continue.'
            : 'That code is not valid. Please check it and try again.';
          return Response.json({ error: message, reason: result.reason }, { status: 400 });
        }
        return Response.json({
          verified: true,
          grant_token: result.grant_token,
          expires_at: result.expires_at,
        });
      }

      // A replacement code may only be requested once the current one expired.
      const state = await accessCodeState(base44, quote_id);
      if (state.required && state.active) {
        return Response.json(
          {
            error: 'Your current code is still valid. Please use it, or wait for it to expire before requesting a new one.',
            expires_at: state.expires_at,
          },
          { status: 429 }
        );
      }

      const issued = await issueAccessCode(base44, {
        quote,
        phone: quote.customer_phone || '',
        salesRepEmail: quote.sales_rep_email || '',
        source: 'Customer request',
        actorEmail: quote.customer_email || '',
        actorName: quote.customer_name || '',
      });

      return Response.json({
        sent: issued.delivery_status === 'Sent',
        phone_masked: maskPhone(issued.phone),
        expires_at: issued.expires_at,
        delivery_error: issued.delivery_error || '',
      });
    }

    // ---- Consultant actions: signed-in staff entitled to the quote ----
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const quote = await base44.asServiceRole.entities.Quote
      .get(quote_id)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const entitled =
      STAFF_ROLES.includes(user.role) ||
      quote.sales_rep_email === user.email ||
      quote.created_by_id === user.id;
    if (!entitled) return Response.json({ error: 'Forbidden' }, { status: 403 });

    if (action === 'resend') {
      const issued = await issueAccessCode(base44, {
        quote,
        phone: quote.customer_phone || '',
        salesRepEmail: quote.sales_rep_email || '',
        source: 'Consultant resend',
        actorEmail: user.email,
        actorName: user.full_name || '',
      });
      return Response.json({
        code: issued.code,
        expires_at: issued.expires_at,
        delivery_status: issued.delivery_status,
        delivery_error: issued.delivery_error || '',
        phone_masked: maskPhone(issued.phone),
      });
    }

    return Response.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}