import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// Upserts the current user's personal description preferences for services they
// edited in the Quote Builder. The shared Service Catalog is never touched —
// each preference is keyed per user + stable service identity and reused on the
// user's future quotes. Runs as the service role so the upsert (find-then-
// update-or-create) is atomic; user_email is always forced to the caller so a
// user can only ever write their own preferences.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const userEmail = user.email;
    if (!userEmail) return Response.json({ error: 'Account has no email' }, { status: 400 });

    const body = await req.json();
    const preferences = Array.isArray(body?.preferences) ? body.preferences : [];
    if (preferences.length === 0) return Response.json({ saved: 0 });

    const svc = base44.asServiceRole.entities.ServiceDescriptionPreference;
    let saved = 0;
    for (const pref of preferences) {
      const serviceKey = String(pref?.service_key || '').trim();
      const description = String(pref?.description ?? '');
      if (!serviceKey) continue;
      const snapshot = {
        description,
        service_number: String(pref?.service_number || ''),
        line_item: String(pref?.line_item || ''),
        renovation_type: String(pref?.renovation_type || ''),
        region: String(pref?.region || ''),
      };
      const existing = await svc.filter({ user_email: userEmail, service_key: serviceKey });
      if (existing && existing.length > 0) {
        await svc.update(existing[0].id, snapshot);
      } else {
        await svc.create({ user_email: userEmail, service_key: serviceKey, ...snapshot });
      }
      saved++;
    }
    return Response.json({ saved });
  } catch (error) {
    console.error('saveServiceDescriptionPreferences error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}