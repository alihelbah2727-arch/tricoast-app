// Scheduling Hub job visibility.
//
// Lori oversees every job in the hub, not only the districts she is assigned to.
// While her district scope is cleared (the "Show All" district toggle is off)
// the district and scheduler-assignment restrictions are lifted for her; as soon
// as she selects districts, the normal scheduling rules apply again. Every other
// scheduling user keeps the standard district + assignment behaviour.
const SEE_ALL_JOBS_EMAILS = ['lori.iannizzi@tricoastrenos.com'];

// Whether this user is allowed to see every job when no district is selected.
export function canSeeAllJobs(email) {
  return SEE_ALL_JOBS_EMAILS.includes(String(email || '').trim().toLowerCase());
}

// Whether the all-jobs view applies right now: the user qualifies and no
// district scope is selected.
export function seesAllJobsNow(email, activeDistricts) {
  return canSeeAllJobs(email) && (!activeDistricts || activeDistricts.size === 0);
}