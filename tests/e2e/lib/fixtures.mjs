// Reusable entity factories for the Playwright regression suite.
//
// Every factory returns a plain object with the fields the real SDK records
// carry. Tests compose these into isolated datasets passed to mockApp().
// IDs are deterministic within a test (call counters) so assertions can pin a
// specific record without relying on creation order or timestamps.

let _seq = 0;
const nextId = (p) => `${p}-${++_seq}`;

export function makeUser(overrides = {}) {
  return {
    id: nextId('usr'),
    email: `user${_seq}@example.invalid`,
    full_name: `Test User ${_seq}`,
    role: 'admin',
    passcode_verified: true,
    region: 'Ontario',
    first_sign_in_date: '2026-01-01',
    ...overrides,
  };
}

export const ROLES = {
  admin: (o = {}) => makeUser({ role: 'admin', full_name: 'Admin User', email: 'admin@example.invalid', id: 'adm1', ...o }),
  salesRep: (o = {}) => makeUser({ role: 'user', full_name: 'Jordan Rep', email: 'rep@example.invalid', id: 'rep1', ...o }),
  salesManager: (o = {}) => makeUser({ role: 'sales_manager', full_name: 'Casey Manager', email: 'manager@example.invalid', id: 'mgr1', ...o }),
  dataAdmin: (o = {}) => makeUser({ role: 'data_admin', full_name: 'Dana Data', email: 'data@example.invalid', id: 'dat1', ...o }),
  contractor: (o = {}) => makeUser({ role: 'contractor', full_name: 'Pat Contractor', email: 'pat@example.invalid', id: 'con1', ...o }),
  subcontractor: (o = {}) => makeUser({ role: 'subcontractor', full_name: 'Sam Sub', email: 'sam@example.invalid', id: 'sub1', ...o }),
  finance: (o = {}) => makeUser({ role: 'finance', full_name: 'Fin Finance', email: 'fin@example.invalid', id: 'fin1', ...o }),
  scheduling: (o = {}) => makeUser({ role: 'scheduling', full_name: 'Sue Schedule', email: 'sched@example.invalid', id: 'sch1', ...o }),
  poOrderer: (o = {}) => makeUser({ role: 'po_orderer', full_name: 'Perry Order', email: 'po@example.invalid', id: 'po1', ...o }),
  projectManager: (o = []) => makeUser({ role: 'project_manager', full_name: 'PM Person', email: 'pm@example.invalid', id: 'pm1', ...o }),
};

export function makeLead(overrides = {}) {
  return {
    id: nextId('led'),
    lead_number: String(1000 + _seq),
    customer_name: `Lead Customer ${_seq}`,
    email: `lead${_seq}@example.invalid`,
    phone: '4165550000',
    address: `${_seq} Test Street`,
    city: 'Toronto',
    postal_code: 'M1M1M1',
    lead_type: 'Bathroom',
    renovation_type: '3PC Bathroom',
    project_type: 'Supply & Install',
    region: 'Ontario',
    district: 'GTA',
    store_number: '7001',
    store_name: 'Test Store #7001',
    status: 'New',
    source: 'Online',
    assigned_to_email: 'rep@example.invalid',
    assigned_to_name: 'Jordan Rep',
    date_lead_captured: '2026-10-01',
    created_date: '2026-10-01T01:00:00Z',
    updated_date: '2026-10-01T01:00:00Z',
    ...overrides,
  };
}

export function makeQuote(overrides = {}) {
  return {
    id: nextId('qt'),
    quote_number: `TC-${1000 + _seq}`,
    customer_name: `Quote Customer ${_seq}`,
    customer_email: `quote${_seq}@example.invalid`,
    customer_phone: '4165550001',
    renovation_type: '3PC Bathroom',
    region: 'Ontario',
    status: 'New',
    is_active: true,
    is_deleted: false,
    sales_rep_name: 'Jordan Rep',
    sales_rep_email: 'rep@example.invalid',
    store_number: '7001',
    total: 5000,
    subtotal: 4424.78,
    tax: 575.22,
    created_date: '2026-10-01T01:00:00Z',
    updated_date: '2026-10-01T01:00:00Z',
    ...overrides,
  };
}

export function makeCustomer(overrides = {}) {
  return {
    id: nextId('cus'),
    name: `Customer ${_seq}`,
    email: `cust${_seq}@example.invalid`,
    phone: '4165550002',
    address: `${_seq} Cust Ave`,
    region: 'Ontario',
    assigned_to_email: 'rep@example.invalid',
    assigned_to_name: 'Jordan Rep',
    created_date: '2026-10-01T01:00:00Z',
    ...overrides,
  };
}

// Reset the counter between test files so IDs stay predictable.
export function resetIds() { _seq = 0; }