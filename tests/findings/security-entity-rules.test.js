/**
 * Security findings S13 / S2 / D23 — entity row-level security (rls) rules.
 *
 * Every base44/entities/<Name>.jsonc may carry an "rls" block with keys
 * create / read / update / delete. A value of `true` (or an empty object `{}`)
 * means "any signed-in user"; otherwise it is a condition such as
 * { user_condition: { role: 'admin' } }, { created_by_id: '{{user.id}}' },
 * { 'data.field': ... } or { $or: [ ... ] }.
 *
 * S13: some entities have no rls block at all (open by platform default), and
 *      QuoteReport — the per-job cost / margin / commission sheet — is
 *      readable and writable by every signed-in user, including subcontractors.
 * S13: a rule branch `{ "data.quote_id": { "$exists": true } }` inside an $or
 *      matches every row that has a quote_id, i.e. effectively everyone, which
 *      silently voids the other branches.
 * S2:  RolePIN (stores the role PIN "hash") is read: true / update: true, so
 *      any user can read every role's PIN or reset failed_attempts/locked_until.
 * D23: Quote update rules grant the `subcontractor` role update on every quote.
 *
 * Convention: it.fails = confirmed defect, assertion states the CORRECT
 * behaviour. When fixed, change it.fails to it.
 */
import { describe, it, expect } from 'vitest';
import { listJsonc, parseJsonc } from './lib/securitySource.js';

const entities = listJsonc('entities');
const byName = Object.fromEntries(entities.map((e) => [e.json.name || e.name, e.json]));

const isOpen = (v) => v === true || (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);

/** Collect every role named by a user_condition anywhere inside a rule. */
function rolesIn(rule) {
  const roles = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.user_condition && typeof n.user_condition.role === 'string') roles.push(n.user_condition.role);
    Object.values(n).forEach(walk);
  };
  walk(rule);
  return roles;
}

/** Is a rule admin-only? Every branch must be a user_condition on role admin. */
function isAdminOnly(rule) {
  if (!rule || isOpen(rule)) return false;
  if (rule.$or) return rule.$or.every(isAdminOnly);
  const keys = Object.keys(rule);
  return keys.length === 1 && keys[0] === 'user_condition' && rule.user_condition.role === 'admin' && Object.keys(rule.user_condition).length === 1;
}

/** Find `$exists` clauses on quote_id anywhere in an rls block. Returns ['op: path'] */
function existsOnQuoteId(rls) {
  const hits = [];
  const walk = (n, trail) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach((x, i) => walk(x, `${trail}[${i}]`));
    for (const [k, v] of Object.entries(n)) {
      if (/quote_id$/.test(k) && v && typeof v === 'object' && '$exists' in v) hits.push(`${trail}.${k}`);
      walk(v, `${trail}.${k}`);
    }
  };
  for (const op of Object.keys(rls || {})) walk(rls[op], op);
  return hits;
}

describe('JSONC parsing of entity files', () => {
  it('parser handles comments and trailing commas without touching strings', () => {
    const j = parseJsonc('{\n // c\n "a": "http://x/*not*/", /* block */ "b": [1,2,],\n}');
    expect(j).toEqual({ a: 'http://x/*not*/', b: [1, 2] });
  });

  it('every entity file parses and has a name', () => {
    expect(entities.length).toBeGreaterThan(100);
    expect(entities.filter((e) => !e.json.name).map((e) => e.name)).toEqual([]);
  });
});

describe('S13 entity rls coverage', () => {
  const missing = entities.filter((e) => !e.json.rls).map((e) => e.json.name || e.name);

  it('characterization: entities with no rls block today', () => {
    expect(missing).toEqual(['MaterialLineItem', 'ServiceLineItem', 'User']);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S13: every entity declares an rls block', () => {
    expect(missing, `Entities with no rls block: ${missing.join(', ')}`).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S13: QuoteReport (job cost / margin sheet) is not readable or writable by every user', () => {
    const rls = byName.QuoteReport.rls;
    const open = ['create', 'read', 'update', 'delete'].filter((op) => isOpen(rls[op]));
    expect(open, `QuoteReport ops open to any signed-in user: ${open.join(', ')}`).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S13: no rule uses a $exists clause on quote_id (matches every row)', () => {
    const offenders = entities.flatMap((e) => existsOnQuoteId(e.json.rls).map((p) => `${e.json.name}: ${p}`));
    expect(offenders, `$exists-on-quote_id clauses:\n${offenders.join('\n')}`).toEqual([]);
  });

  it('characterization: entities whose create rule is open to any signed-in user', () => {
    const openCreate = entities.filter((e) => e.json.rls && isOpen(e.json.rls.create)).map((e) => e.json.name);
    // Pinned 2026-11-21. Not all of these are wrong (logs, comments), but each
    // one is a table any user — including subcontractors — can insert into.
    expect(openCreate).toEqual([
      'AICallAssignmentAudit', 'AICallLog', 'AfsConfiguratorDraft', 'CallingAvailabilityBlock', 'ContractorInvoice',
      'Customer', 'CustomerCardVault', 'CustomerSignatureLog', 'EmailLog', 'EmailSignature', 'Escalation',
      'GeocodeCache', 'HDIntegrationLog', 'HDLeadIntakeLog', 'HDSurveyQuestion', 'JobChecklist', 'JobIssue',
      'JobMessage', 'Lead', 'LeadActivity', 'Material', 'MaterialLineItemLog', 'MaterialOrder', 'MaterialPriceCache',
      'Notification', 'PINLockout', 'POAuditLog', 'PersonalMaterial', 'Quote', 'QuoteActivityLog', 'QuoteAttachment',
      'QuoteComment', 'QuoteComparisonLog', 'QuoteReport', 'QuoteSection', 'QuoteTemplate', 'QuoteVersion',
      'QuoteView', 'Receipt', 'RoughMaterialItem', 'RoughMaterialList', 'SavedView', 'ScheduleTask', 'ScopeAuditLog',
      'ScopeLineItem', 'ScopeReview', 'SecurityAuditLog', 'ServiceCatalogAuditLog', 'ServiceCatalogSuggestion',
      'ServiceDescriptionPreference', 'SignedContractUploadLog', 'SupportTicket', 'VendorCredential', 'Warranty',
      'WorkLog',
    ]);
  });
});

describe('S2 RolePIN rules', () => {
  const rls = byName.RolePIN.rls;

  it('RolePIN create and delete are admin-only (good)', () => {
    expect(isAdminOnly(rls.create)).toBe(true);
    expect(isAdminOnly(rls.delete)).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S2: RolePIN read is admin-only (PIN hashes are not readable by every user)', () => {
    expect(isAdminOnly(rls.read), `RolePIN.read = ${JSON.stringify(rls.read)}`).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S2: RolePIN update is admin-only (users cannot reset lockout / overwrite PIN)', () => {
    expect(isAdminOnly(rls.update), `RolePIN.update = ${JSON.stringify(rls.update)}`).toBe(true);
  });
});

describe('D23 Quote rules', () => {
  const rls = byName.Quote.rls;

  it('subcontractor appears in Quote read today (characterization)', () => {
    expect(rolesIn(rls.read)).toContain('subcontractor');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D23: Quote update does not grant the subcontractor role', () => {
    expect(rolesIn(rls.update)).not.toContain('subcontractor');
  });

  it('Quote delete does not grant subcontractor', () => {
    expect(rolesIn(rls.delete)).not.toContain('subcontractor');
  });
});
