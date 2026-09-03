import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { getBillingWindowStatus } from '../../shared/consultantBillingWindow.ts';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const status = await getBillingWindowStatus(base44);
    return Response.json(status);
  } catch (error) {
    console.error('getConsultantBillingWindow error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}