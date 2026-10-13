import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Saves which stores are eligible for AI calling.
 * Payload: { store_numbers: string[] }
 * Marks the filter as enabled, so only these stores qualify (empty = none).
 * Restricted to admins and data admins.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user || !['admin', 'data_admin'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const { store_numbers } = await req.json().catch(() => ({}));
    if (!Array.isArray(store_numbers)) {
      return Response.json({ error: 'store_numbers must be an array' }, { status: 400 });
    }
    const cleaned = Array.from(new Set(store_numbers.map((s: any) => String(s).trim()).filter(Boolean)));

    const payload = {
      store_filter_enabled: true,
      allowed_store_numbers: cleaned,
      updated_by_email: user.email,
    };
    const existing = await base44.asServiceRole.entities.AICallingSettings.list('-updated_date', 1);
    if (existing[0]) {
      await base44.asServiceRole.entities.AICallingSettings.update(existing[0].id, payload);
    } else {
      await base44.asServiceRole.entities.AICallingSettings.create(payload);
    }
    return Response.json({ ok: true, count: cleaned.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});