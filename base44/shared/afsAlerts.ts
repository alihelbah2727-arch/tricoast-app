/**
 * Persistent AFS alerts for the operational teams.
 *
 * When an AFS change order is added, changed or cancelled on a job, the people
 * who actually build the job need to know — not only purchasing. This writes one
 * persistent Notification row (type 'afs_change') per recipient, which the
 * dashboard AFS alert card and the notification bell both read. Rows stay until
 * the recipient acknowledges or dismisses them, so an AFS change cannot be
 * missed by being offline when it happened.
 *
 * Recipients:
 *   - Project management (project_manager, senior_project_manager)
 *   - Scheduling (scheduling)
 *   - Operations managers, who oversee both
 *   - Subcontractors/contractors, but only those actually assigned to the job
 *
 * The person who made the change never alerts themself.
 */

const AFS_ALERT_ROLES = new Set([
  'project_manager',
  'senior_project_manager',
  'operations_manager',
  'scheduling',
  'contractor',
  'subcontractor',
]);

const SUBCONTRACTOR_ROLES = new Set(['contractor', 'subcontractor']);

export type AfsAlertAction = 'created' | 'updated' | 'cancelled';

const ACTION_LABEL: Record<string, string> = {
  created: 'New AFS added',
  updated: 'AFS updated',
  cancelled: 'AFS cancelled',
};

function money(value: number): string {
  const abs = Math.abs(value);
  const text = abs.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${value < 0 ? '-' : ''}$${text}`;
}

/**
 * Names a subcontractor user is known by, keyed by the email that matched a
 * Subcontractor record. Used to decide whether the job's assigned trades include
 * them — a subcontractor should only be alerted about their own jobs.
 */
async function subcontractorNamesByEmail(base44: any, emails: string[]): Promise<Map<string, Set<string>>> {
  const map = new Map<string, Set<string>>();
  if (!emails.length) return map;
  let subs: any[] = [];
  try {
    subs = await base44.asServiceRole.entities.Subcontractor.list('-created_date', 1000);
  } catch {
    return map;
  }
  const wanted = new Set(emails.map((e) => String(e).toLowerCase()));
  for (const sub of subs || []) {
    const emailsOf = [
      sub.email,
      sub.installer_email,
      ...(Array.isArray(sub.installers) ? sub.installers.map((i: any) => i?.email) : []),
      ...(Array.isArray(sub.contacts) ? sub.contacts.map((c: any) => c?.email) : []),
    ]
      .filter(Boolean)
      .map((e: any) => String(e).toLowerCase());
    const names = [sub.name, sub.contact_name].filter(Boolean).map((n: any) => String(n).toLowerCase());
    for (const email of emailsOf) {
      if (!wanted.has(email)) continue;
      const set = map.get(email) || new Set<string>();
      names.forEach((n) => set.add(n));
      map.set(email, set);
    }
  }
  return map;
}

export interface AfsAlertInput {
  action: AfsAlertAction;
  addonQuote?: any;
  parentQuote?: any;
  actorEmail?: string;
}

/** Write the AFS alert for every affected team member. Returns the row count. */
export async function notifyAfsChange(base44: any, { action, addonQuote, parentQuote, actorEmail }: AfsAlertInput): Promise<number> {
  if (!parentQuote?.id) return 0;
  if (!['created', 'updated', 'cancelled'].includes(action)) return 0;

  let users: any[] = [];
  try {
    const listed = await base44.asServiceRole.entities.User.list('-created_date', 1000);
    users = Array.isArray(listed) ? listed : (listed?.items || []);
  } catch {
    return 0;
  }

  const recipients = (users || []).filter(
    (u) => u?.email && AFS_ALERT_ROLES.has(u.role) && String(u.email).toLowerCase() !== String(actorEmail || '').toLowerCase(),
  );
  if (!recipients.length) return 0;

  const subUsers = recipients.filter((u) => SUBCONTRACTOR_ROLES.has(u.role));
  const namesByEmail = subUsers.length
    ? await subcontractorNamesByEmail(base44, subUsers.map((u) => u.email))
    : new Map<string, Set<string>>();
  const jobContractors = new Set(
    Object.values(parentQuote.trade_contractors || {})
      .filter(Boolean)
      .map((v: any) => String(v).toLowerCase()),
  );

  const amount = Number(addonQuote?.total) || 0;
  const customer = parentQuote.customer_name || 'this job';
  const parentNumber = parentQuote.quote_number || '';
  const addonNumber = addonQuote?.quote_number || '';
  const message = [
    `📝 ${ACTION_LABEL[action]} for ${customer}`,
    parentNumber ? `(${parentNumber})` : '',
    addonNumber ? `· change order ${addonNumber}` : '',
    amount !== 0 ? `· ${money(amount)}` : '',
  ]
    .filter(Boolean)
    .join(' ') + '. Review the updated scope.';

  const rows: any[] = [];
  for (const u of recipients) {
    if (SUBCONTRACTOR_ROLES.has(u.role)) {
      const names = namesByEmail.get(u.email);
      const assigned = names ? Array.from(names).some((n) => jobContractors.has(n)) : false;
      if (!assigned) continue;
    }
    rows.push({
      user_email: u.email,
      type: 'afs_change',
      quote_id: parentQuote.id,
      quote_number: parentNumber,
      message,
      afs_action: action,
      afs_addon_id: addonQuote?.id || '',
    });
  }
  if (!rows.length) return 0;

  for (let i = 0; i < rows.length; i += 100) {
    await base44.asServiceRole.entities.Notification.bulkCreate(rows.slice(i, i + 100));
  }
  return rows.length;
}