import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { ensureContractLink } from '../../shared/quoteAccessLinks.ts';

// Issues the customer's contract signing link. The link carries a random token
// that the public contract page and the signature endpoint both validate, so
// only a person holding this link can open or sign the contract. Only staff who
// can already see the quote may ask for its link.
const STAFF_ROLES = [
  'admin', 'sales_manager', 'scheduling', 'finance', 'contract_admin',
  'po_orderer', 'project_manager', 'data_admin', 'hr',
];

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { quote_id } = await req.json().catch(() => ({}));
    if (!quote_id) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    const quote = await base44.asServiceRole.entities.Quote
      .get(quote_id)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    const entitled =
      STAFF_ROLES.includes(user.role) ||
      quote.sales_rep_email === user.email ||
      quote.created_by_id === user.id;
    if (!entitled) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const link = await ensureContractLink(base44, quote.id, user);
    return Response.json({ quote_id: quote.id, token: link.token });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}