import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { loadTemplateCatalog } from '../../shared/roughTemplateOrder.ts';

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const items = await loadTemplateCatalog(base44);
    return Response.json({ items });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}