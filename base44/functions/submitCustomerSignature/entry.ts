import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { buildLockRecord, lockFlags } from '../../shared/contractLock.ts';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import { resolveContractLink, markLinkSigned } from '../../shared/quoteAccessLinks.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id, token, customer_signature, customer_signature_date, customer_printed_name } = await req.json();

    if (!quote_id || !customer_signature) {
      return Response.json({ error: 'quote_id and customer_signature are required' }, { status: 400 });
    }

    // A signature is only accepted from the customer's own issued link: the
    // token in that link is validated against this quote before anything is
    // written, so a quote id on its own can never sign a contract.
    const link = await resolveContractLink(base44, quote_id, token);
    if (!link) {
      return Response.json({ error: 'This signing link is no longer valid. Please ask your consultant for a new one.' }, { status: 403 });
    }

    // Every read below is retried: the platform limits entity traffic per minute,
    // and a customer signing at a busy moment must not be shown a failure.
    // Verify the quote exists
    let existingQuote = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.get(quote_id));
    if (!existingQuote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // If this quote was merged into a parent, redirect the signature to the parent quote
    // so customers who click an old contract link still sign the active quote.
    let targetQuoteId = quote_id;
    if (existingQuote.status === 'Merged') {
      const parents = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter({
        merged_from_quote_ids: quote_id,
        status: { $ne: 'Cancelled' },
      }));
      const parentQuote = parents[0];
      if (parentQuote) {
        existingQuote = parentQuote;
        targetQuoteId = parentQuote.id;
      } else {
        return Response.json({ error: 'Quote is not in a signable state' }, { status: 403 });
      }
    }

    // Only allow signing quotes that are not already Sold, Cancelled, or Merged
    const unsignableStatuses = ['Sold', 'Sold Paid in Full', 'Cancelled'];
    if (unsignableStatuses.includes(existingQuote.status)) {
      return Response.json({ error: 'Quote is not in a signable state' }, { status: 403 });
    }

    // Signature gate: the photo/drawing requirement was removed — a quote may
    // be signed (and marked Sold) even when no picture or drawing is attached.

    // Signing is what marks the contract signed: the quote moves to Sold and
    // carries the customer's signature, date and printed name from then on.
    const updateData: Record<string, unknown> = { customer_signature, customer_signature_date, status: 'Sold' };
    if (customer_printed_name) updateData.customer_printed_name = customer_printed_name;

    // 1. Update the Quote
    const quote = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.update(targetQuoteId, updateData));

    // 1b. Freeze the agreed contract value at the moment of signing. What the
    //     customer signed is locked as-is — signing never re-derives it from
    //     today's line items, and a repeat sign event is a no-op.
    try {
      const [existingLocks, svc, mat, kids] = await retryWithBackoff(() => Promise.all([
        base44.asServiceRole.entities.ContractValueLock.filter({ quote_id: targetQuoteId }),
        base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: targetQuoteId }),
        base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: targetQuoteId }),
        base44.asServiceRole.entities.Quote.filter({ parent_quote_id: targetQuoteId }),
      ]));
      if (!existingLocks || existingLocks.length === 0) {
        const fresh = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.get(targetQuoteId));
        const now = new Date().toISOString();
        const record = buildLockRecord({
          quote: fresh,
          services: svc || [],
          materials: mat || [],
          childQuotes: kids || [],
          lockedBy: 'customer-signature',
          lockedByName: customer_printed_name || fresh?.customer_printed_name || '',
          lockedTrigger: 'signed',
          now,
        });
        const valueLock = await base44.asServiceRole.entities.ContractValueLock.create(record);
        await base44.asServiceRole.entities.Quote.update(targetQuoteId, lockFlags(valueLock.id, 'signed', now));
      }
    } catch (lockErr) {
      // A signing must never fail because of the snapshot — the Sold-status lock
      // workflow picks the recorded sale values up as a backstop.
      console.error('Contract value lock on signature failed:', lockErr);
    }

    // 2. Write a backup log entry — preserved even if the quote is later overwritten
    try {
      const quoteData = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.get(targetQuoteId));
      const ip = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown';
      await base44.asServiceRole.entities.CustomerSignatureLog.create({
        quote_id: targetQuoteId,
        quote_number: quoteData?.quote_number || '',
        customer_name: quoteData?.customer_name || '',
        customer_printed_name: customer_printed_name || '',
        customer_signature,
        customer_signature_date: customer_signature_date || new Date().toISOString(),
        signed_at: new Date().toISOString(),
        ip_address: ip,
      });
    } catch (backupErr) {
      // Never fail the main request because of the backup
      console.error('Signature backup failed:', backupErr);
    }

    await markLinkSigned(base44, link);

    // Tell the sales rep their countersignature is needed. This runs here, on the
    // server, because the customer signing the contract has no app session — the
    // generic email endpoint now only accepts signed-in users.
    try {
      const repEmail = String(quote?.sales_rep_email || '').trim();
      if (repEmail.includes('@')) {
        const appBase = (Deno.env.get('APP_BASE_URL') || 'https://tricoast-os.com').replace(/\/$/, '');
        const quotePreviewUrl = `${appBase}/quote-preview/${targetQuoteId}`;
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: repEmail,
          subject: `ACTION REQUIRED: Please Sign the Contract – ${quote.customer_name} – ${quote.quote_number}`,
          body: `
            <p>Great news! <strong>${quote.customer_name}</strong> has just completed their digital signature on the contract for <strong>${quote.renovation_type}</strong> (Quote #${quote.quote_number}).</p>
            <p><strong>Your signature is now required to finalize the contract.</strong> Please sign it as soon as possible.</p>
            <br/>
            <a href="${quotePreviewUrl}" style="display:inline-block;padding:12px 24px;background:#F26522;color:white;text-decoration:none;border-radius:6px;font-weight:700;font-size:15px;">Sign the Contract Now</a>
            <br/><br/>
            <p style="font-size:12px;color:#888;">If the button doesn't work, copy this link: ${quotePreviewUrl}</p>
          `,
        });
      }
    } catch (notifyErr) {
      // The signature is already saved — a failed nudge must never undo it.
      console.error('Rep signature notification failed:', notifyErr);
    }

    return Response.json({ success: true, quote });
  } catch (error) {
    console.error('submitCustomerSignature error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});