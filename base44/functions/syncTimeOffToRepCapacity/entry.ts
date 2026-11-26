import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Syncs TimeOffRecords for an employee to their RepCapacityConfig so the lead
 * auto-assignment engine (autoAssignRep.ts) skips consultants who are on leave.
 *
 * Called from the HR Portal Time Off panel after a leave is created or cancelled.
 * Recomputes the on_leave state from ALL of the employee's non-cancelled,
 * non-completed TimeOffRecords so overlapping/multiple leaves are handled
 * correctly.
 *
 * Input:  { employee_email: string }
 * Output: { on_leave: boolean, leave_start_date, leave_end_date, rep_capacity_id, action }
 */
export default async function syncTimeOffToRepCapacity(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const employeeEmail = (body?.employee_email || '').toLowerCase().trim();

    if (!employeeEmail) {
      return Response.json({ error: 'employee_email is required' }, { status: 400 });
    }

    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

    // Fetch all time-off records for this employee
    const records = await base44.asServiceRole.entities.TimeOffRecord.filter({
      employee_email: employeeEmail,
    });

    // A rep is only "on leave" for routing purposes when a leave is active today.
    // Future (Scheduled) leave does not block lead assignment until it starts.
    const active = records
      .filter((r) => r.status !== 'Cancelled' && r.status !== 'Completed')
      .filter((r) => r.start_date && r.end_date && r.start_date <= today && r.end_date >= today)
      .sort((a, b) => a.start_date.localeCompare(b.start_date));

    const shouldBeOnLeave = active.length > 0;
    const leaveStartDate = shouldBeOnLeave ? active[0].start_date : null;
    const leaveEndDate = shouldBeOnLeave ? active[0].end_date : null;

    // Find the matching RepCapacityConfig by rep_email
    const capacityConfigs = await base44.asServiceRole.entities.RepCapacityConfig.list('-updated_date', 500);
    const existing = capacityConfigs.find(
      (c) => (c.rep_email || '').toLowerCase() === employeeEmail
    );

    // Look up the employee record to get name + department (for creating a new config)
    const employees = await base44.asServiceRole.entities.Employee.filter({ email: employeeEmail });
    const employee = employees?.[0];
    const isSalesStaff = employee?.department === 'Sales';

    let repCapacityId = existing?.id || null;
    let action = 'none';

    if (existing) {
      // Update existing config
      const updates = {
        on_leave: shouldBeOnLeave,
        leave_start_date: leaveStartDate,
        leave_end_date: leaveEndDate,
        updated_by_email: user.email,
      };
      await base44.asServiceRole.entities.RepCapacityConfig.update(existing.id, updates);
      action = shouldBeOnLeave ? 'marked_on_leave' : 'cleared_leave';
    } else if (shouldBeOnLeave && (isSalesStaff || employee)) {
      // Only create a capacity config if the employee is in Sales or exists as an employee.
      // Non-sales staff without a RepCapacityConfig don't participate in lead routing anyway.
      if (isSalesStaff) {
        const created = await base44.asServiceRole.entities.RepCapacityConfig.create({
          rep_email: employeeEmail,
          rep_name: employee?.full_name || '',
          is_active: true,
          on_leave: true,
          leave_start_date: leaveStartDate,
          leave_end_date: leaveEndDate,
          max_open_leads: 0,
          updated_by_email: user.email,
        });
        repCapacityId = created.id;
        action = 'created_on_leave';
      } else {
        action = 'skipped_non_sales';
      }
    } else {
      action = 'no_config_no_leave';
    }

    return Response.json({
      employee_email: employeeEmail,
      on_leave: shouldBeOnLeave,
      leave_start_date: leaveStartDate,
      leave_end_date: leaveEndDate,
      // Only leave that is active today drives routing, so that is what is reported.
      // (This used to read a variable from an older "active or upcoming" version that
      // no longer exists, which crashed the reply after the capacity record had
      // already been saved and turned every successful sync into a 500.)
      active_leave_count: active.length,
      rep_capacity_id: repCapacityId,
      action,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}