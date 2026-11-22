/**
 * Shared utility — returns the list of global CC email addresses
 * stored in AppSettings under key "notification_cc_emails".
 * Returns [] if not configured or on error.
 */
export async function getNotificationCCEmails(base44: any): Promise<string[]> {
  try {
    const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'notification_cc_emails' });
    if (settings.length === 0) return [];
    return JSON.parse(settings[0].value) as string[];
  } catch {
    return [];
  }
}