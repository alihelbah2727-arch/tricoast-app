import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { quoteId, services, materials } = body || {};
    if (!quoteId || quoteId === 'new') return Response.json({ error: 'quoteId required' }, { status: 400 });

    // Authorize against the parent quote
    const parents = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
    const parent = parents && parents[0];
    if (!parent) return Response.json({ error: 'Quote not found' }, { status: 404 });
    const authorized = user.email === parent.sales_rep_email
      || ['admin', 'sales_manager', 'data_admin', 'finance', 'scheduling', 'project_manager', 'po_orderer'].includes(user.role);
    if (!authorized) return Response.json({ error: 'Not authorized for this quote' }, { status: 403 });

    // Services: wipe the old lines, then recreate (service role bypasses RLS so
    // lines created by another user/admin actually get deleted — no accumulation)
    const oldServices = await base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId });
    await Promise.all(oldServices.map((s) => base44.asServiceRole.entities.ServiceLineItem.delete(s.id).catch(() => {})));
    const savedServices = await Promise.all((Array.isArray(services) ? services : []).map((s) => {
      const { _key, id, created_date, updated_date, created_by, ...sData } = s;
      return base44.asServiceRole.entities.ServiceLineItem.create({
        ...sData, quote_id: quoteId, is_optional: s.is_optional ?? false,
      });
    }));

    // Materials: wipe + recreate
    const oldMaterials = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId });
    await Promise.all(oldMaterials.map((m) => base44.asServiceRole.entities.MaterialLineItem.delete(m.id).catch(() => {})));
    const savedMaterials = await Promise.all((Array.isArray(materials) ? materials : []).map((m) => {
      const { _key, id, created_date, updated_date, created_by, ...mData } = m;
      return base44.asServiceRole.entities.MaterialLineItem.create({ ...mData, quote_id: quoteId });
    }));

    return Response.json({ success: true, savedServices, savedMaterials });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}