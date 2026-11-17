// Keeps the in-app "What's New" feed in step with the software updates the app
// has already announced. Every SystemUpdateLog record (written when an update is
// emailed to the team) is mirrored into one WhatsNewFeature entry, linked back by
// source_id so a re-run never duplicates an announcement.

const MAX_TITLE = 120;

function decodeEntities(text: string): string {
  return String(text || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '-')
    .replace(/&ndash;/gi, '-')
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&ldquo;/gi, '"')
    .replace(/&rdquo;/gi, '"')
    .replace(/&hellip;/gi, '...')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

// One short, readable line for the popover out of the email's HTML body.
export function summaryFromMessage(html: string): string {
  const text = decodeEntities(
    String(html || '')
      .replace(/<\s*(br|\/p|\/div|\/li|\/ul|\/ol|\/h[1-6]|\/tr|\/td)\s*>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return '';

  // Drop the greeting the email opens with ("Hi team," / "Hello everyone,").
  const body = text
    .replace(/^(hi|hey|hello|good morning|good afternoon|team)\b[^.!?]{0,40}[,!.]\s*/i, '')
    .trim() || text;

  if (body.length <= 180) return body;
  const cut = body.slice(0, 180);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 120 ? lastSpace : 180).trim()}...`;
}

function titleFromSubject(subject: string): string {
  const title = decodeEntities(subject).replace(/\s+/g, ' ').trim();
  return title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1).trim()}...` : title;
}

/**
 * Mirrors recent SystemUpdateLog records into WhatsNewFeature entries.
 * Pass a service-role client so it works from scheduled runs too.
 */
export async function syncWhatsNewFromUpdateLogs(admin, options: { limit?: number } = {}) {
  const limit = options.limit || 30;

  const logsResult = await admin.entities.SystemUpdateLog.list('-sent_at', limit);
  const logRows = Array.isArray(logsResult) ? logsResult : logsResult?.items || [];
  const logs = logRows.filter((log) => log?.id && log?.subject && log?.sent_at);

  const featureResult = await admin.entities.WhatsNewFeature.list('-published_at', 200);
  const featureRows = Array.isArray(featureResult) ? featureResult : featureResult?.items || [];
  const alreadySynced = new Set(
    featureRows.filter((f) => f.source === 'update_log').map((f) => f.source_id).filter(Boolean),
  );

  const created = [];
  for (const log of logs) {
    if (alreadySynced.has(log.id)) continue;

    const roles = Array.isArray(log.target_roles) ? log.target_roles.filter(Boolean) : [];
    const entry = await admin.entities.WhatsNewFeature.create({
      title: titleFromSubject(log.subject),
      description: summaryFromMessage(log.message),
      published_at: log.sent_at,
      is_active: true,
      visible_roles: log.target_audience === 'roles' ? roles : [],
      created_by_email: log.sent_by_email || '',
      source: 'update_log',
      source_id: log.id,
    });

    alreadySynced.add(log.id);
    created.push({ id: entry.id, title: entry.title, published_at: entry.published_at });
  }

  return { scanned: logs.length, created: created.length, entries: created };
}