/**
 * One-time SMS access codes for the customer contract page.
 *
 * A contract link carries a token, but the contract itself is gated by a code
 * that only the customer's phone receives: every contract send issues a fresh
 * 6-digit code, texts it, and supersedes the previous one. A code lives for 15
 * minutes; after that the customer can request a replacement from the contract
 * page. Verifying a code issues a grant token that the page presents when it
 * loads the document, and that grant stops working when the code expires.
 */
import { sendSms, buildContractAccessCodeSmsBody } from './sendSms.ts';
import { retryWithBackoff } from './retryWithBackoff.ts';

export const ACCESS_CODE_TTL_MINUTES = 15;

function rows(result: any): any[] {
  if (Array.isArray(result)) return result;
  return Array.isArray(result?.items) ? result.items : [];
}

function randomToken(): string {
  const uuid = (globalThis.crypto as any)?.randomUUID?.();
  if (uuid) return String(uuid).replace(/-/g, '');
  const bytes = new Uint8Array(16);
  (globalThis.crypto as any).getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateAccessCode(): string {
  const bytes = new Uint8Array(4);
  (globalThis.crypto as any).getRandomValues(bytes);
  const n = ((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3];
  return String(100000 + (n % 900000));
}

export function maskPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return '';
  return `••• ••• ${digits.slice(-4)}`;
}

/** The most recent code issued for a quote, or null when none was ever sent. */
export async function latestAccessCode(base44: any, quoteId: string) {
  const found = rows(
    await retryWithBackoff(() =>
      base44.asServiceRole.entities.ContractAccessCode.filter({ quote_id: quoteId }, '-created_date', 1)
    )
  )[0];
  return found || null;
}

/**
 * Whether the contract page for this quote has to be unlocked with a code.
 *
 * Only a code that actually reached the customer's phone locks the contract: a
 * quote that never had a code texted (an older link) stays open, and a failed
 * text can never lock a customer out of the contract they were sent.
 */
export async function accessCodeState(base44: any, quoteId: string) {
  const recent = rows(
    await retryWithBackoff(() =>
      base44.asServiceRole.entities.ContractAccessCode.filter({ quote_id: quoteId }, '-created_date', 10)
    )
  );
  const delivered = recent.find((c) => c.delivery_status === 'Sent');
  if (!delivered) return { required: false, active: false, expired: false };
  const expiresAt = delivered?.expires_at ? new Date(delivered.expires_at).getTime() : 0;
  const active = delivered?.status === 'Active' && expiresAt > Date.now();
  return {
    required: true,
    active,
    expired: !active,
    phone_masked: maskPhone(delivered?.phone || ''),
    expires_at: delivered?.expires_at || '',
    sent_at: delivered?.sent_at || '',
  };
}

/**
 * Issues a new code for the quote (superseding the previous one) and texts it
 * to the customer. A failed text never throws: the row records why it failed so
 * the consultant can see it and text again.
 */
export async function issueAccessCode(
  base44: any,
  { quote, phone, source, actorEmail, actorName, salesRepEmail }: {
    quote: any;
    phone: string;
    source: string;
    actorEmail?: string;
    actorName?: string;
    salesRepEmail?: string;
  }
) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ACCESS_CODE_TTL_MINUTES * 60000).toISOString();
  const code = generateAccessCode();

  let record = await retryWithBackoff(() =>
    base44.asServiceRole.entities.ContractAccessCode.create({
      quote_id: quote.id,
      quote_number: quote.quote_number || '',
      customer_name: quote.customer_name || '',
      sales_rep_email: salesRepEmail || quote.sales_rep_email || '',
      code,
      phone: phone || '',
      expires_at: expiresAt,
      sent_at: now.toISOString(),
      status: 'Undelivered',
      source,
      requested_by_email: actorEmail || '',
      requested_by_name: actorName || '',
      delivery_status: 'Pending',
    })
  );

  let deliveryStatus = 'Failed';
  let deliveryError = '';
  if (!phone) {
    deliveryError = 'No customer phone number on file';
  } else {
    try {
      await sendSms({
        to: phone,
        body: buildContractAccessCodeSmsBody({
          customerName: quote.customer_name,
          quoteNumber: quote.quote_number,
          code,
          minutes: ACCESS_CODE_TTL_MINUTES,
        }),
      });
      deliveryStatus = 'Sent';
    } catch (err: any) {
      deliveryError = err?.message || String(err);
      console.error('Contract access code SMS failed:', deliveryError);
    }
  }

  // Only a code the customer actually received becomes the current code — a
  // failed text leaves the previous code working instead of locking them out.
  if (deliveryStatus === 'Sent') {
    await retryWithBackoff(() =>
      base44.asServiceRole.entities.ContractAccessCode.updateMany(
        { quote_id: quote.id, status: 'Active', id: { $ne: record.id } },
        { $set: { status: 'Superseded' } }
      )
    ).catch(() => null);
  }

  record = await retryWithBackoff(() =>
    base44.asServiceRole.entities.ContractAccessCode.update(record.id, {
      status: deliveryStatus === 'Sent' ? 'Active' : 'Undelivered',
      delivery_status: deliveryStatus,
      delivery_error: deliveryError,
    })
  ).catch(() => record);

  return { ...record, delivery_status: deliveryStatus, delivery_error: deliveryError };
}

/** Checks an entered code. Only the newest, still-valid code is accepted. */
export async function verifyAccessCode(base44: any, quoteId: string, submitted: string) {
  const code = String(submitted || '').replace(/\D/g, '');
  if (code.length !== 6) return { ok: false, reason: 'invalid' };

  const found = rows(
    await retryWithBackoff(() =>
      base44.asServiceRole.entities.ContractAccessCode.filter({ quote_id: quoteId, code }, '-created_date', 1)
    )
  )[0];
  if (!found) return { ok: false, reason: 'invalid' };
  if (found.status === 'Superseded' || found.status === 'Undelivered') {
    return { ok: false, reason: 'superseded' };
  }
  if (!found.expires_at || new Date(found.expires_at).getTime() <= Date.now()) {
    return { ok: false, reason: 'expired' };
  }

  const grant = randomToken();
  await retryWithBackoff(() =>
    base44.asServiceRole.entities.ContractAccessCode.update(found.id, {
      grant_token: grant,
      verified_at: new Date().toISOString(),
      attempts: (found.attempts || 0) + 1,
    })
  );

  return { ok: true, grant_token: grant, expires_at: found.expires_at };
}

/** A grant only unlocks the contract while the code that produced it is valid. */
export async function hasValidGrant(base44: any, quoteId: string, grant: string) {
  if (!grant || typeof grant !== 'string') return false;
  const found = rows(
    await retryWithBackoff(() =>
      base44.asServiceRole.entities.ContractAccessCode.filter(
        { quote_id: quoteId, grant_token: grant },
        '-created_date',
        1
      )
    )
  )[0];
  if (!found) return false;
  if (found.status !== 'Active') return false;
  return !!found.expires_at && new Date(found.expires_at).getTime() > Date.now();
}