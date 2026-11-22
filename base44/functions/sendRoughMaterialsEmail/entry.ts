import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { Resend } from 'npm:resend@4.0.0';
import { secrets } from 'base44:runtime';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';
import { normalizeEmailList } from '../../shared/normalizeEmail.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { to, cc, subject, htmlBody } = await req.json();
    if (!to || !htmlBody) return Response.json({ error: 'Missing required fields' }, { status: 400 });

    const resend = new Resend(secrets.get('RESEND_API_KEY'));

    const recipients = normalizeEmailList(to);
    const ccList = cc ? (Array.isArray(cc) ? cc : [cc]) : [];

    const fromName = user.full_name || 'Tri Coast Home Services';
    const from = `${fromName} <noreply@tricoast-os.com>`;
    const signatureHtml = await getUserSignatureHtml(base44, user.email, htmlBody);

    const { data, error } = await resend.emails.send({
      from,
      to: recipients,
      cc: buildSenderCc(user.email, recipients, ccList),
      reply_to: buildReplyTo('rm', '', user.email) || user.email,
      subject,
      html: htmlBody + (signatureHtml || ''),
    });

    if (error) {
      console.error('Resend error:', error);
      return Response.json({ error: error.message }, { status: 500 });
    }

    // Log the send
    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      recipient_email: recipients[0],
      recipients: [...recipients, ...ccList].join(', '),
      subject,
      sent_by_email: user.email,
      status: 'success',
      details: `Rough materials report sent via Resend`,
    });

    return Response.json({ ok: true, id: data?.id });
  } catch (error) {
    console.error('sendRoughMaterialsEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}