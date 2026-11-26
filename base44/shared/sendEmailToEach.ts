/**
 * The built-in email service takes exactly ONE address per send ("'to' must be a
 * single email address"), so a notification meant for several people is sent once
 * per recipient instead of handing it a combined list. Duplicates are removed so
 * nobody receives the same notification twice.
 */
export async function sendEmailToEach(
  client: any,
  { to, subject, body, from_name, category }: {
    to: string | string[] | null | undefined;
    subject: string;
    body: string;
    from_name?: string;
    category?: string;
  },
): Promise<{ sent: number; recipients: string[] }> {
  const list = Array.isArray(to) ? to : String(to || '').split(/[,;]/);
  const recipients = [
    ...new Set(
      list
        .map((value) => String(value || '').trim().toLowerCase())
        .filter((value) => value.includes('@')),
    ),
  ];

  let sent = 0;
  for (const email of recipients) {
    await client.integrations.Core.SendEmail({
      to: email,
      subject,
      body,
      ...(from_name ? { from_name } : {}),
      ...(category ? { category } : {}),
    });
    sent += 1;
  }

  return { sent, recipients };
}