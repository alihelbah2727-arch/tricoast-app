import { base44 } from '@/api/base44Client';

/**
 * Adds a comment to a job's internal discussion and notifies everyone involved.
 *
 * Notified = every previous participant of the discussion plus anyone @mentioned,
 * excluding the author. @mentions send a 'mention' notification, everyone else a
 * 'comment' notification, and each notified person also gets an email.
 *
 * Shared by the discussion thread (QuoteComments) and by the quick-note actions
 * elsewhere in the app so every entry point behaves the same way.
 */
// audience 'customer': the message also shows on the customer's quote page.
// The customer page (getPublicQuoteComments) shows comments whose author_role is
// 'customer' or 'consultant', so a message to the customer is saved with
// author_role 'consultant' (no backend change needed). Staff notes keep the
// writer's own role and stay hidden from the customer.
export async function addQuoteComment({ quoteId, user, message, mentionedEmails = [], audience = 'staff' }) {
  const existing = await base44.entities.QuoteComment.filter({ quote_id: quoteId }, 'created_date', 200);

  const comment = await base44.entities.QuoteComment.create({
    quote_id: quoteId,
    author_email: user.email,
    author_name: user.full_name || user.email,
    author_role: audience === 'customer' ? 'consultant' : (user.role || 'user'),
    message,
    mentioned_emails: mentionedEmails,
  });

  const participants = new Set(
    existing.filter(c => c.author_email && c.author_email !== user.email).map(c => c.author_email)
  );
  for (const email of mentionedEmails) {
    if (email !== user.email) participants.add(email);
  }

  const isMention = (email) => mentionedEmails.includes(email);
  const authorName = user.full_name || user.email;
  const link = `${window.location.origin}/quote/${quoteId}`;

  const sendNotificationEmail = async (email) => {
    const mentioned = isMention(email);
    const subject = mentioned
      ? 'You were mentioned in a job discussion'
      : 'New comment on a job discussion';
    const body = `${authorName} ${mentioned ? 'mentioned you' : 'added a comment'} on a job discussion:\n\n"${message}"\n\nView and reply in Tri Coast OS:\n${link}`;
    try {
      await base44.functions.invoke('sendEmail', {
        to: email,
        subject,
        body,
        sent_by_email: user.email,
        from_name: authorName,
      });
    } catch (e) {
      console.error('Failed to send comment notification email:', e);
    }
  };

  for (const email of participants) {
    await base44.entities.Notification.create({
      user_email: email,
      quote_id: quoteId,
      type: isMention(email) ? 'mention' : 'comment',
      mentioned_by_email: user.email,
      mentioned_by_name: authorName,
      message: isMention(email)
        ? message.slice(0, 200)
        : `${authorName} commented: ${message.slice(0, 150)}`,
      read: false,
    });
    await sendNotificationEmail(email);
  }

  return comment;
}