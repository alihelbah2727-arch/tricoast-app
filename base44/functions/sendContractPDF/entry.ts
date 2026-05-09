import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { to, subject, verbiage, contractHtml, quoteNumber } = await req.json();

    if (!to || !contractHtml) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const recipients = Array.isArray(to) ? to : [to];

    // Upload contract HTML as a file and include a link in the body
    const htmlFile = new File(
      [new Blob([contractHtml], { type: 'text/html' })],
      `contract-${quoteNumber}.html`,
      { type: 'text/html' }
    );
    const { file_url } = await base44.asServiceRole.integrations.Core.UploadFile({ file: htmlFile });

    const bodyWithContract = `${verbiage || ''}<br/><br/><a href="${file_url}" style="display:inline-block;padding:10px 20px;background:#1B2A4A;color:white;text-decoration:none;border-radius:6px;font-weight:600;">View Contract</a>`;

    await Promise.all(recipients.filter(Boolean).map(email =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: email,
        subject: subject || `Contract for Signing – ${quoteNumber}`,
        body: bodyWithContract,
      })
    ));

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});