import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { kickoffPrompt } from '../../shared/roughMaterialRun.ts';
import { buildInstructionBlock, loadActiveInstructions } from '../../shared/roughMaterialInstructions.ts';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import { buildAfsScopeBlock } from '../../shared/roughMaterialsAfs.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    // Runs are resumed by watchRoughMaterialRun (short ticks while a dialog is open, plus a
    // scheduled sweep), never by holding this request open.
    //
    // One list per quote, started by whichever gate the job reaches first:
    //   gate 'p1'            — Payment 1 verified  ("Generate Rough Materials on P1")
    //   gate 'documentation' — documentation complete
    // A caller that names a gate is an automated run and gets the guards below; a plain
    // { quote_id } call is a manual generate from the app and always runs.
    const gate = body?.gate === 'p1' ? 'p1' : 'documentation';

    let quoteId: string | null = body?.quote_id || null;
    let isAutomation = !!body?.gate;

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

    // Automation guards. Either gate can start the list, so this only checks that the gate which
    // fired is genuinely satisfied and that the quote has no list yet.
    if (isAutomation) {
      // Add-on/child quotes are exempt from the documentation check entirely
      if (quote.parent_quote_id) {
        return Response.json({ skipped: 'Add-on/child quote — documentation check exempt' });
      }
      if (gate === 'p1') {
        if (!['Sold', 'Sold Paid in Full'].includes(quote.status)) {
          return Response.json({ skipped: 'Quote is not sold' });
        }
      } else if (quote.documentation_status !== 'complete') {
        return Response.json({ skipped: 'Documentation not complete' });
      }
      // One list per quote: skip when a list has already been saved for this quote
      if (quote.rough_materials_generated_at) {
        return Response.json({ skipped: 'Rough materials already generated for this quote' });
      }
    }

    const quoteNumber = quote.quote_number || '';
    const customerName = quote.customer_name || 'Customer';
    const renovationType = quote.renovation_type || '';

    if (!quoteNumber) {
      return Response.json({ error: 'Quote has no quote_number, cannot trigger rough materials generation' }, { status: 400 });
    }

    // A main job's list covers the job as it now stands: the sold scope plus every
    // active AFS change order raised on it. Change orders never get a list of their
    // own — their scope is folded into the parent's, so the crew buys one list.
    const afsScope = await buildAfsScopeBlock(base44, quote);
    if (afsScope.count > 0) {
      console.log(`Including ${afsScope.count} AFS change order(s) in the rough materials for ${quoteNumber}`);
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
    // The PM's confirmed standing instructions, carried into the run itself.
    const instructionBlock = buildInstructionBlock(await loadActiveInstructions(base44));

    const providedConversationId = typeof body?.conversation_id === 'string' ? body.conversation_id.trim() : '';
    let kickoff = '';

    if (!run) {
      const conversationName = `${customerName} Rough Materials List`;
      let conversationId = providedConversationId;

      if (conversationId) {
        kickoff = kickoffPrompt(quoteNumber, renovationType, afsScope.text, instructionBlock);
      } else {
        const conversation = await base44.asServiceRole.agents.createConversation({
          agent_name: 'rough_materials_advisor',
          metadata: { name: conversationName, description: `Rough materials run for quote ${quoteNumber}` }
        });
        conversationId = conversation.id;
        // Kick off the autonomous workflow
        await retryWithBackoff(() => base44.asServiceRole.agents.addMessage(conversation, {
          role: 'user',
          content: kickoffPrompt(quoteNumber, renovationType, afsScope.text, instructionBlock),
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

    // The quote is marked as generated in saveRoughMaterials, at the moment the list is actually
    // written — never here. A run that fails or times out therefore leaves no mark, so the other
    // gate (or a retry) can still start the list instead of the job being stuck with none.

    return Response.json({
      success: true,
      run_id: run.id,
      conversation_id: run.conversation_id,
      status: run.status,
      quote_number: quoteNumber,
      // Set only when the caller owns the conversation: the panel that started the run sends it.
      kickoff_prompt: kickoff,
    });
  } catch (error) {
    console.error('generateRoughMaterialsOnP1 error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});