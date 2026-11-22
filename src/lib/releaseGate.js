// Client helpers for the QA Release Gate. The server evaluates the criteria and
// owns every authorization decision; these only mirror the permissions for what
// the screen shows and style the gate status.

export const RELEASE_STATUS_STYLE = {
  'Ready for Release': 'bg-emerald-100 text-emerald-700',
  'At Risk': 'bg-amber-100 text-amber-700',
  Blocked: 'bg-red-100 text-red-700',
};

function emailList(emails) {
  return (Array.isArray(emails) ? emails : [])
    .map((value) => String(value || '').trim().toLowerCase())
    .filter(Boolean);
}

/** No IT Manager list configured means admins are the IT Managers. */
export function isItManagerClient(user, itManagerEmails) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const list = emailList(itManagerEmails);
  if (!list.length) return false;
  return list.indexOf(String(user.email || '').trim().toLowerCase()) !== -1;
}

export function canApproveRelease(user, itManagerEmails) {
  return isItManagerClient(user, itManagerEmails);
}

export function canManageRelease(user, itManagerEmails) {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'data_admin') return true;
  return isItManagerClient(user, itManagerEmails);
}

export function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString();
}

export function shortSha(release) {
  if (!release) return '';
  return release.commit_short || String(release.commit_sha || '').slice(0, 7);
}

export function errorMessage(error, fallback) {
  const data = error && error.response ? error.response.data : null;
  if (data && data.error) return data.error;
  return fallback;
}