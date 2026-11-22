import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Daily job that reconciles each employee's stored `status` against their
 * TimeOffRecords based on today's date:
 *   - employee with an active leave today (start_date <= today <= end_date)
 *     and status != 'On Leave'  →  set status = 'On Leave'
 *   - employee currently 'On Leave' but with no active leave today  →  set
 *     status = 'Active'
 *
 * It also re-stamps each TimeOffRecord.status to Active / Completed / Scheduled
 * so stored status stays consistent with the calendar (the HR UI recomputes
 * status on display, but other filters rely on the stored value).
 *
 * Input:  none
 * Output: { activated, deactivated, records_updated }
 */
export default async function syncEmployeeLeaveStatus(req) {
  try {
    const base44 = createClientFromRequest(req);

    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

    // Load every non-cancelled time-off record (service role bypasses RLS).
    const records = await base44.asServiceRole.entities.TimeOffRecord.list('-updated_date', 2000);
    const live = (records || []).filter((r) => r.status !== 'Cancelled' && r.start_date && r.end_date);

    // Group active leaves by employee email.
    const activeByEmail = new Map();
    for (const r of live) {
      if (r.start_date <= today && r.end_date >= today) {
        const key = (r.employee_email || '').toLowerCase();
        if (!activeByEmail.has(key)) activeByEmail.set(key, r);
      }
    }

    // Re-stamp TimeOffRecord.status to match the calendar.
    let recordsUpdated = 0;
    const recordUpdates = [];
    for (const r of live) {
      let next;
      if (r.start_date <= today && r.end_date >= today) next = 'Active';
      else if (r.end_date < today) next = 'Completed';
      else next = 'Scheduled';
      if (r.status !== next) {
        recordUpdates.push({ id: r.id, status: next });
        recordsUpdated++;
      }
    }
    if (recordUpdates.length > 0) {
      await base44.asServiceRole.entities.TimeOffRecord.bulkUpdate(recordUpdates);
    }

    // Load employees (service role bypasses RLS). Only operate on real employee
    // records — skip pending/onboarding rows that aren't leave-eligible.
    const employees = await base44.asServiceRole.entities.Employee.list('-updated_date', 2000);

    const toActivate = []; // status -> 'On Leave'
    const toDeactivate = []; // status -> 'Active'

    for (const emp of employees) {
      if (!emp.email) continue;
      if (emp.status === 'Pending Onboarding') continue; // don't touch onboarding rows
      const key = emp.email.toLowerCase();
      const hasActive = activeByEmail.has(key);
      if (hasActive && emp.status !== 'On Leave') {
        toActivate.push({ id: emp.id, status: 'On Leave' });
      } else if (!hasActive && emp.status === 'On Leave') {
        toDeactivate.push({ id: emp.id, status: 'Active' });
      }
    }

    if (toActivate.length > 0) await base44.asServiceRole.entities.Employee.bulkUpdate(toActivate);
    if (toDeactivate.length > 0) await base44.asServiceRole.entities.Employee.bulkUpdate(toDeactivate);

    return Response.json({
      activated: toActivate.length,
      deactivated: toDeactivate.length,
      records_updated: recordsUpdated,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}