// Shared rule for "this company/person is inactive".
//
// A deactivated subcontractor, vendor or installer keeps its records (and its
// history) but must not appear in active lists, holds or metrics. Compliance
// credentials are owned by one of those three, so lists of *active* compliance
// issues resolve the owner first and skip it when the owner is inactive.
export function inactiveOwnerKeys({ subcontractors = [], vendors = [], installers = [] } = {}) {
  const keys = new Set();
  subcontractors.forEach((s) => {
    if (s && s.is_active === false) keys.add(`subcontractor:${s.id}`);
  });
  vendors.forEach((v) => {
    if (v && v.is_active === false) keys.add(`vendor:${v.id}`);
  });
  installers.forEach((i) => {
    if (i && i.is_active === false) keys.add(`installer:${i.id}`);
  });
  return keys;
}

// owner_type on a VendorCredential is 'vendor' | 'installer' | 'subcontractor'.
export function isCredentialOwnedByInactive(credential, keys) {
  if (!credential?.owner_id || !keys) return false;
  return keys.has(`${credential.owner_type || 'vendor'}:${credential.owner_id}`);
}