import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Admin save of AI calling settings + (optional) qualification questions.
 * Upserts the single AICallingSettings record and bulk-replaces questions.
 *
 * Payload: { settings, questions? }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const { settings = {}, questions } = await req.json().catch(() => ({}));

    const existing = await base44.asServiceRole.entities.AICallingSettings.list('-updated_date', 1);
    const payload = { ...settings, updated_by_email: user.email };
    let settingsId;
    if (existing[0]) {
      await base44.entities.AICallingSettings.update(existing[0].id, payload);
      settingsId = existing[0].id;
    } else {
      const created = await base44.entities.AICallingSettings.create(payload);
      settingsId = created.id;
    }

    // Bulk-replace questions when provided.
    if (Array.isArray(questions)) {
      const existingQs = await base44.asServiceRole.entities.AIQualificationQuestion.list('-updated_date', 1000);
      for (const q of existingQs) {
        await base44.asServiceRole.entities.AIQualificationQuestion.delete(q.id);
      }
      if (questions.length) {
        const rows = questions.map((q: any, i: number) => ({
          lead_type: q.lead_type || 'All',
          question_text: q.question_text,
          question_key: q.question_key || `q${i}_${(q.lead_type || 'all').toLowerCase().replace(/[^a-z0-9]/g, '')}`,
          required: q.required || 'required',
          condition_expression: q.condition_expression || '',
          sort_order: q.sort_order ?? i,
          is_active: q.is_active !== false,
          updated_by_email: user.email,
        }));
        await base44.asServiceRole.entities.AIQualificationQuestion.bulkCreate(rows);
      }
    }

    return Response.json({ ok: true, settings_id: settingsId });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});