/**
 * The single definition of "this lead arrived through lead intake".
 *
 * Intake leads are written by the automation, never by a person: the Outlook /
 * Home Depot email parser and the HD API both create leads with the app's
 * service identity. A lead a rep types into the app carries that rep's own
 * account, even when its source reads 'Home Depot', so it is NOT intake and must
 * not appear in the Lead Intake list.
 *
 * The Lead Intake list, the Duplicates review and the intake stats all read
 * their cohort from here, so the three tabs can never disagree.
 */

// 'Facebook' is the legacy value for Meta lead-form imports; new imports are
// written as 'Meta'. Both belong to the intake cohort.
export const INTAKE_SOURCES = ['Home Depot', 'Outlook Email', 'Repeat Customer', 'Meta', 'Facebook'];

// Leads created by the app's own automation carry created_by 'service+<id>'.
const AUTOMATION_CREATOR_PREFIX = 'service+';

export const isIntakeLead = (lead) =>
  !!lead &&
  INTAKE_SOURCES.includes(lead.source) &&
  (String(lead.created_by || '').startsWith(AUTOMATION_CREATOR_PREFIX) ||
    // Home Depot leads always carry a booking_id from the HD intake flow, whether
    // the lead was pulled by the automation or by an admin/manager through the HD
    // intake dashboard. Treat any HD lead with a booking_id as intake.
    (!!lead.booking_id && lead.source === 'Home Depot'));

export const filterIntakeLeads = (leads) => (leads || []).filter(isIntakeLead);