import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';
import { filterRecipientsByQuoteDistrict } from '../../shared/districtRecipients.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const isAuthenticated = await base44.auth.isAuthenticated();
    if (!isAuthenticated) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    // Get all sold quotes with confirmed trade start dates
    const allQuotes = await base44.asServiceRole.entities.Quote.list(null, 1000);
    const soldQuotes = allQuotes.filter(q =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      q.is_active !== false &&
      q.trade_start_dates && Object.keys(q.trade_start_dates).length > 0
    );

    // Only quotes with at least one confirmed start date
    const confirmedQuotes = soldQuotes.filter(q => {
      return Object.values(q.trade_start_dates || {}).some(entry => {
        const type = typeof entry === 'object' ? entry.type : null;
        return type === 'confirmed';
      });
    });

    if (confirmedQuotes.length === 0) {
      return Response.json({ success: true, message: 'No confirmed start dates found', alerts: 0 });
    }

    // Get recent scope email logs (type = 'scope', status = 'success')
    const scopeLogs = await base44.asServiceRole.entities.EmailLog.filter({ type: 'scope', status: 'success' });

    // Build a set of "quoteId:trade" that have already had a scope sent
    const sentScopes = new Set();
    for (const log of scopeLogs) {
      if (!log.quote_id || !log.details) continue;
      try {
        const details = JSON.parse(log.details);
        if (details.trade) {
          sentScopes.add(`${log.quote_id}:${details.trade}`);
        }
      } catch {}
    }

    // Get recent notifications to avoid spamming (check if we already sent this alert in the last 7 days)
    const recentNotifications = await base44.asServiceRole.entities.Notification.filter({ type: 'unsent_scope_alert' });
    const recentlyAlerted = new Set();
    for (const n of recentNotifications) {
      if (!n.created_date) continue;
      const created = new Date(n.created_date);
      if (created >= sevenDaysAgo && n.quote_id && n.message) {
        // Extract trade from message to build key
        const match = n.message.match(/trade: ([^.]+)\./);
        if (match) recentlyAlerted.add(`${n.quote_id}:${match[1].trim()}`);
      }
    }

    // Find scheduling users to notify
    const allUsers = await base44.asServiceRole.entities.User.list();
    const schedulingUsers = allUsers.filter(u => u.role === 'scheduling' || u.role === 'admin');

    if (schedulingUsers.length === 0) {
      return Response.json({ success: true, message: 'No scheduling users found', alerts: 0 });
    }

    const eligibleSchedulingUsers = await filterRecipientsByNotificationRule(base44, 'unsent_trade_scopes', schedulingUsers);
    if (eligibleSchedulingUsers.length === 0) {
      return Response.json({ success: true, message: 'Unsent trade scopes notification disabled by notification rules', alerts: 0 });
    }

    const notifications = [];
    let alertCount = 0;

    for (const quote of confirmedQuotes) {
      const tradeDates = quote.trade_start_dates || {};
      for (const [trade, entry] of Object.entries(tradeDates)) {
        const type = typeof entry === 'object' ? entry.type : null;
        if (type !== 'confirmed') continue;

        const scopeKey = `${quote.id}:${trade}`;
        if (sentScopes.has(scopeKey)) continue; // scope already sent
        if (recentlyAlerted.has(scopeKey)) continue; // already alerted in last 7 days

        const startDate = typeof entry === 'object' ? entry.date : entry;
        const startFormatted = startDate
          ? new Date(startDate + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })
          : 'unknown date';

        for (const u of filterRecipientsByQuoteDistrict(eligibleSchedulingUsers, quote)) {
          notifications.push(
            base44.asServiceRole.entities.Notification.create({
              user_email: u.email,
              quote_id: quote.id,
              quote_number: quote.quote_number,
              type: 'unsent_scope_alert',
              message: `⚠️ Scope not sent for trade: ${trade}. ${quote.customer_name} (${quote.quote_number}) has a confirmed start date of ${startFormatted} but no scope document has been sent to the ${trade} contractor yet.`,
            })
          );
        }
        alertCount++;
      }
    }

    if (notifications.length > 0) {
      await Promise.all(notifications);
    }

    return Response.json({ success: true, alerts: alertCount, notifications: notifications.length });
  } catch (error) {
    console.error('alertUnsentTradeScopes error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});