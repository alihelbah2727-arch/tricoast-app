import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { schedulingUserCoversDistrict } from '../../shared/districtRecipients.ts';
import { kickoffPrompt } from '../../shared/roughMaterialRun.ts';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';

// Wrap external requests with a timeout so a stalled provider can't hold the
// function open past the platform's 120s proxy read timeout.
async function fetchWithTimeout(url, options, timeoutMs = 20000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (e) {
    if (e?.name === 'AbortError') throw new Error(`Request timed out after ${timeoutMs}ms`);
    throw e;
  } finally {
    clearTimeout(id);
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    // Runs are resumed by watchRoughMaterialRun (short ticks while a dialog is open, plus a
    // scheduled sweep), never by holding this request open.



    // Support both direct invocation { quote_id } and entity automation payload
    // { event, data, old_data } fired by the "Generate Rough Materials on
    // Documentation Complete" workflow on a Quote update.
    let quoteId: string | null = body?.quote_id || null;
    let isAutomation = false;

    if (!quoteId) {
      // Entity automation mode — Quote update where documentation_status became complete
      const { event, data } = body;
      if (event?.type !== 'update' || event?.entity_name !== 'Quote') {
        return Response.json({ skipped: 'Not a Quote update' });
      }
      quoteId = data?.id || event?.entity_id;
      if (!quoteId) {
        return Response.json({ error: 'Missing quote id' }, { status: 400 });
      }
      isAutomation = true;
    }

    // Fetch the associated quote
    const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
    if (!quote) {
      return Response.json({ error: `Quote not found for id: ${quoteId}` }, { status: 404 });
    }

    // Automation guard: only on the first documentation-complete transition
    if (isAutomation) {
      // Add-on/child quotes are exempt from the documentation check entirely
      if (quote.parent_quote_id) {
        return Response.json({ skipped: 'Add-on/child quote — documentation check exempt' });
      }
      if (quote.documentation_status !== 'complete') {
        return Response.json({ skipped: 'Documentation not complete' });
      }
      // First-time only: skip if rough materials were already generated for this quote
      if (quote.rough_materials_generated_at) {
        return Response.json({ skipped: 'Rough materials already generated for this quote' });
      }
    }

    const quoteNumber = quote.quote_number || '';
    const customerName = quote.customer_name || 'Customer';
    const pmEmail = quote.project_manager_email;
    const pmName = quote.project_manager_name || 'Project Manager';
    const renovationType = quote.renovation_type || '';

    if (!quoteNumber) {
      return Response.json({ error: 'Quote has no quote_number, cannot trigger rough materials generation' }, { status: 400 });
    }

    // Who asked for this run (best-effort — automated runs have no signed-in user).
    let caller: any = null;
    let requestedByEmail = '';
    try {
      caller = await base44.auth.me();
      requestedByEmail = caller?.email || '';
    } catch {
      caller = null;
      requestedByEmail = '';
    }
    const source = isAutomation ? 'automation' : (body?.source || 'manual');

    // One run per quote: re-attach to a run that is already in flight, so a second click
    // (or a duplicate documentation-complete event) can never start a parallel list.
    const recentRuns = await base44.asServiceRole.entities.RoughMaterialRun
      .filter({ quote_id: quoteId }, '-created_date', 10)
      .catch(() => []);
    let run = (recentRuns || []).find((r: any) => r.status === 'running') || null;

    // A run started in the app already has a conversation: that panel shows the advisor's
    // stream and continues the advisor itself, so the run is recorded against it and the
    // opening message is handed back to the caller to send. An automated run has nobody to do
    // that, so its conversation is created here and the advisor started with the service role
    // — which is also what lets the background worker continue it later.
    const providedConversationId = typeof body?.conversation_id === 'string' ? body.conversation_id.trim() : '';
    let kickoff = '';

    if (!run) {
      const conversationName = `${customerName} Rough Materials List`;
      let conversationId = providedConversationId;

      if (conversationId) {
        kickoff = kickoffPrompt(quoteNumber, renovationType);
      } else {
        const conversation = await base44.asServiceRole.agents.createConversation({
          agent_name: 'rough_materials_advisor',
          metadata: { name: conversationName, description: `Rough materials run for quote ${quoteNumber}` }
        });
        conversationId = conversation.id;
        // Kick off the autonomous workflow
        await retryWithBackoff(() => base44.asServiceRole.agents.addMessage(conversation, {
          role: 'user',
          content: kickoffPrompt(quoteNumber, renovationType),
        }), { maxRetries: 2 });
      }

      run = await base44.asServiceRole.entities.RoughMaterialRun.create({
        quote_id: quoteId,
        quote_number: quoteNumber,
        customer_name: customerName,
        conversation_id: conversationId,
        conversation_name: conversationName,
        status: 'running',
        stage: 'starting',
        stage_label: 'Starting the advisor',
        progress_pct: 0,
        started_at: new Date().toISOString(),
        source,
        requested_by_email: requestedByEmail,
      });

      console.log(`Started rough materials advisor run ${run.id} (conversation ${conversationId}) for quote ${quoteNumber}`);
    } else {
      console.log(`Re-attached to running rough materials run ${run.id} for quote ${quoteNumber}`);
    }

    // This returns as soon as the run exists, so the dialog never hangs on a long generation.
    // The advisor's turn is already running from the kickoff message; watchRoughMaterialRun
    // (short ticks while a dialog is open, plus a scheduled sweep) continues it whenever its
    // turn ends before saveRoughMaterials, so nobody ever has to type "continue".
    console.log(`Rough materials run ${run.id} kicked off for quote ${quoteNumber}`);

    // Mark this quote as having had rough materials generated so later
    // documentation_status transitions (e.g. complete → flagged → complete
    // again) do not re-trigger a duplicate advisor conversation. Manual
    // re-generation from the Rough Materials tab still works because the
    // direct { quote_id } path bypasses the marker check above.
    if (!quote.rough_materials_generated_at) {
      await base44.asServiceRole.entities.Quote.update(quoteId, {
        rough_materials_generated_at: new Date().toISOString(),
      });
    }

    // Send email to PM if assigned
    if (pmEmail) {
      const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
      if (RESEND_API_KEY) {
        const appUrl = `https://tricoast-os.com`;
        const roughMaterialsUrl = `${appUrl}/rough-materials-advisor`;

        const html = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="background: #1B2A4A; padding: 20px; border-radius: 8px 8px 0 0;">
              <h1 style="color: white; margin: 0; font-size: 20px;">Rough Materials List — Action Required</h1>
              <p style="color: #93c5fd; margin: 5px 0 0 0; font-size: 14px;">Documentation Complete · ${quoteNumber}</p>
            </div>
            <div style="background: #f8fafc; padding: 24px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
              <p style="color: #374151; font-size: 15px;">Hi ${pmName},</p>
              <p style="color: #374151; font-size: 15px;">
                Documentation is now complete for <strong>${customerName}</strong> (${quoteNumber} — ${renovationType}).
                The Rough Materials Advisor has automatically generated a rough materials list for this job and it is ready for your review.
              </p>
              <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
                <table style="width: 100%; border-collapse: collapse;">
                  <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Customer:</strong></td><td style="padding: 6px 0; font-size: 14px;">${customerName}</td></tr>
                  <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Quote #:</strong></td><td style="padding: 6px 0; font-size: 14px; font-family: monospace;">${quoteNumber}</td></tr>
                  <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Renovation Type:</strong></td><td style="padding: 6px 0; font-size: 14px;">${renovationType}</td></tr>
                </table>
              </div>
              <p style="color: #374151; font-size: 15px;">Please review the generated list, verify quantities and SKUs, and confirm it is ready for purchasing.</p>
              <div style="text-align: center; margin: 24px 0;">
                <a href="${roughMaterialsUrl}" style="display: inline-block; padding: 12px 28px; background: #F26522; color: white; text-decoration: none; border-radius: 6px; font-weight: 700; font-size: 14px;">
                  Review Rough Materials List
                </a>
              </div>
              <p style="color: #6b7280; font-size: 13px; margin-top: 20px;">
                This was automatically triggered when documentation was marked complete in the Tri Coast OS.
              </p>
            </div>
          </div>
        `;

        const resendRes = await fetchWithTimeout('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'Tri Coast Renovations <noreply@tricoast-os.com>',
            to: [pmEmail],
            subject: `Action Required: Rough Materials Ready for Review — ${quoteNumber} (${customerName})`,
            html,
          }),
        });

        if (!resendRes.ok) {
          const errText = await resendRes.text();
          console.error('Failed to send PM rough materials email:', errText);
        } else {
          console.log(`Rough materials PM notification sent to ${pmEmail}`);

          // Log the email
          await base44.asServiceRole.entities.EmailLog.create({
            type: 'general',
            quote_id: quote.id,
            quote_number: quoteNumber,
            customer_name: customerName,
            recipient_email: pmEmail,
            recipients: pmEmail,
            subject: `Action Required: Rough Materials Ready for Review — ${quoteNumber} (${customerName})`,
            sent_by_email: 'system',
            status: 'success',
            details: 'Rough materials list auto-generated on documentation complete and sent to PM for review',
          });
        }
      } else {
        console.warn('RESEND_API_KEY not set — skipping PM email');
      }
    } else {
      console.warn(`No PM assigned to quote ${quoteNumber} — alerting admins to assign a PM`);

      // Alert all admin users that a PM needs to be assigned
      const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
      if (RESEND_API_KEY) {
        const allUsers = await base44.asServiceRole.entities.User.list();
        const adminEmails = allUsers
          .filter((u: any) => u.role === 'admin' || (u.role === 'scheduling' && schedulingUserCoversDistrict(u, quote.district)))
          .map((u: any) => u.email)
          .filter(Boolean);

        if (adminEmails.length > 0) {
          const appUrl = `https://tricoast-os.com`;
          const quoteUrl = `${appUrl}/quote/${quoteId}`;

          const html = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
              <div style="background: #dc2626; padding: 20px; border-radius: 8px 8px 0 0;">
                <h1 style="color: white; margin: 0; font-size: 20px;">⚠️ Action Required: Assign Project Manager</h1>
                <p style="color: #fca5a5; margin: 5px 0 0 0; font-size: 14px;">Documentation Complete · ${quoteNumber}</p>
              </div>
              <div style="background: #f8fafc; padding: 24px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
                <p style="color: #374151; font-size: 15px;">Documentation is now complete for <strong>${customerName}</strong> (${quoteNumber} — ${renovationType}), but <strong>no Project Manager has been assigned</strong> to this quote.</p>
                <p style="color: #374151; font-size: 15px;">The Rough Materials Advisor has generated the materials list, but the PM notification could not be sent. Please assign a Project Manager so they can be alerted.</p>
                <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
                  <table style="width: 100%; border-collapse: collapse;">
                    <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Customer:</strong></td><td style="padding: 6px 0; font-size: 14px;">${customerName}</td></tr>
                    <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Quote #:</strong></td><td style="padding: 6px 0; font-size: 14px; font-family: monospace;">${quoteNumber}</td></tr>
                    <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Renovation Type:</strong></td><td style="padding: 6px 0; font-size: 14px;">${renovationType}</td></tr>
                  </table>
                </div>
                <div style="text-align: center; margin: 24px 0;">
                  <a href="${quoteUrl}" style="display: inline-block; padding: 12px 28px; background: #dc2626; color: white; text-decoration: none; border-radius: 6px; font-weight: 700; font-size: 14px;">
                    Assign Project Manager Now
                  </a>
                </div>
                <p style="color: #6b7280; font-size: 13px;">Once a PM is assigned, they will automatically receive the rough materials review notification.</p>
              </div>
            </div>
          `;

          const resendRes = await fetchWithTimeout('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${RESEND_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: 'Tri Coast Renovations <noreply@tricoast-os.com>',
              to: adminEmails,
              subject: `⚠️ Action Required: Assign PM for ${quoteNumber} (${customerName}) — Rough Materials Ready`,
              html,
            }),
          });

          if (resendRes.ok) {
            console.log(`Admin PM-assignment alert sent for quote ${quoteNumber}`);
            await base44.asServiceRole.entities.EmailLog.create({
              type: 'general',
              quote_id: quote.id,
              quote_number: quoteNumber,
              customer_name: customerName,
              recipient_email: adminEmails.join(', '),
              recipients: adminEmails.join(', '),
              subject: `⚠️ Action Required: Assign PM for ${quoteNumber} — Rough Materials Ready`,
              sent_by_email: 'system',
              status: 'success',
              details: 'Documentation complete but no PM assigned — admins alerted to assign one',
            });
          } else {
            const errText = await resendRes.text();
            console.error('Failed to send admin PM-assignment alert:', errText);
          }
        }
      }
    }

    return Response.json({
      success: true,
      run_id: run.id,
      conversation_id: run.conversation_id,
      status: run.status,
      quote_number: quoteNumber,
      pm_notified: !!pmEmail,
      // Set only when the caller owns the conversation: the panel that started the run sends it.
      kickoff_prompt: kickoff,
    });
  } catch (error) {
    console.error('generateRoughMaterialsOnP1 error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});