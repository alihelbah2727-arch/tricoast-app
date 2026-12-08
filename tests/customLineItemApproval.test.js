import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  parseLineItemEvent,
  diffTrackedFields,
  decideApprovalAlert,
  canBypassCustomApproval,
} from '../base44/shared/customLineItemApproval.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');

// A custom line item as the entity event carries it.
const item = (over = {}) => ({
  id: 'item-1',
  quote_id: 'quote-1',
  is_custom: true,
  approval_status: 'Pending',
  line_item_name: 'Installation of large stone slab walls interior shower',
  unit_price: 2900,
  quantity: 1,
  ...over,
});

describe('parseLineItemEvent — trigger payload shapes', () => {
  // REGRESSION: a migrated entity-trigger automation delivers the event as
  // { event: { type }, data, old_data }. Reading only `event_type` made every
  // alert run exit as a no-op, so no approver was ever notified.
  it('reads the event type from the legacy { event: { type } } payload', () => {
    const parsed = parseLineItemEvent({
      event: { type: 'create', entity_name: 'ServiceLineItem', entity_id: 'item-1' },
      data: item(),
      old_data: null,
    });
    expect(parsed.eventType).toBe('create');
    expect(parsed.data.is_custom).toBe(true);
  });

  it('reads an explicitly passed trigger ({ event_type, data, old_data })', () => {
    const parsed = parseLineItemEvent({
      event_type: 'update',
      data: item({ approval_status: 'Approved' }),
      old_data: item(),
    });
    expect(parsed.eventType).toBe('update');
    expect(parsed.oldData.approval_status).toBe('Pending');
  });

  it('reads a bare trigger object (no wrapper)', () => {
    const parsed = parseLineItemEvent({ type: 'delete', data: item() });
    expect(parsed.eventType).toBe('delete');
    expect(parsed.data.id).toBe('item-1');
  });

  it('returns no event type when none is present, so the handler stays a no-op', () => {
    expect(parseLineItemEvent({}).eventType).toBeNull();
    expect(parseLineItemEvent({ data: item() }).eventType).toBeNull();
  });
});

describe('diffTrackedFields', () => {
  it('reports tracked fields that changed', () => {
    expect(diffTrackedFields(item({ unit_price: 3100 }), item())).toEqual(['unit_price']);
  });

  it('ignores untracked fields and missing history', () => {
    expect(diffTrackedFields(item({ approval_status: 'Approved' }), item())).toEqual([]);
    expect(diffTrackedFields(item(), null)).toEqual([]);
  });
});

describe('decideApprovalAlert — approval alert routing', () => {
  const rep = { salesRepEmail: 'pritika.prasad@tricoastrenos.com', actorEmail: 'joe@tricoastrenos.com' };

  // REGRESSION: this is exactly Trish Forderer's "Paint 2 bedrooms" item, which was
  // submitted as Pending and produced no admin alert.
  it('alerts approvers when a custom item is submitted as Pending', () => {
    const decision = decideApprovalAlert({
      eventType: 'create', data: item({ approval_status: 'Pending' }), oldData: null, ...rep,
    });
    expect(decision.kind).toBe('approvers');
  });

  it('alerts approvers when a decided item is sent back for approval', () => {
    const decision = decideApprovalAlert({
      eventType: 'update',
      data: item({ approval_status: 'Pending' }),
      oldData: item({ approval_status: 'Approved' }),
      ...rep,
    });
    expect(decision.kind).toBe('approvers');
  });

  it('tells the consultant when their item is approved', () => {
    const decision = decideApprovalAlert({
      eventType: 'update',
      data: item({ approval_status: 'Approved' }),
      oldData: item({ approval_status: 'Pending' }),
      ...rep,
    });
    expect(decision.kind).toBe('consultant_decision');
    expect(decision.newStatus).toBe('Approved');
  });

  it('tells the consultant when their item is rejected', () => {
    const decision = decideApprovalAlert({
      eventType: 'update',
      data: item({ approval_status: 'Rejected' }),
      oldData: item({ approval_status: 'Pending' }),
      ...rep,
    });
    expect(decision.kind).toBe('consultant_decision');
    expect(decision.newStatus).toBe('Rejected');
  });

  it('does not re-alert on the delete half of a save-and-recreate save', () => {
    const decision = decideApprovalAlert({
      eventType: 'delete', data: item({ approval_status: 'Approved' }), oldData: null, ...rep,
    });
    expect(decision.kind).toBe('none');
    expect(decision.reason).toBe('delete_event');
  });

  it('does not alert for a non-custom line', () => {
    const decision = decideApprovalAlert({
      eventType: 'create', data: item({ is_custom: false }), oldData: null, ...rep,
    });
    expect(decision.kind).toBe('none');
    expect(decision.reason).toBe('not_custom');
  });

  it('does not alert when an admin inserts an already-approved custom item', () => {
    const decision = decideApprovalAlert({
      eventType: 'create', data: item({ approval_status: 'Approved' }), oldData: null, ...rep,
    });
    expect(decision.kind).toBe('none');
    expect(decision.reason).toBe('not_pending_on_create');
  });

  it('tells the consultant when an admin edits a decided item without changing its status', () => {
    const decision = decideApprovalAlert({
      eventType: 'update',
      data: item({ approval_status: 'Approved', unit_price: 3800 }),
      oldData: item({ approval_status: 'Approved', unit_price: 2900 }),
      ...rep,
    });
    expect(decision.kind).toBe('consultant_edit');
    expect(decision.changedFields).toContain('unit_price');
  });

  it('never alerts a consultant about their own edit', () => {
    const decision = decideApprovalAlert({
      eventType: 'update',
      data: item({ approval_status: 'Pending', unit_price: 3000 }),
      oldData: item({ approval_status: 'Pending' }),
      actorEmail: rep.salesRepEmail,
      salesRepEmail: rep.salesRepEmail,
    });
    expect(decision.kind).toBe('none');
    expect(decision.reason).toBe('self_edit');
  });

  it('does not alert when a save touches no tracked field', () => {
    const decision = decideApprovalAlert({
      eventType: 'update', data: item({ sort_order: 9 }), oldData: item({ sort_order: 1 }), ...rep,
    });
    expect(decision.kind).toBe('none');
    expect(decision.reason).toBe('no_tracked_change');
  });

  it('does not alert a decision when the quote has no consultant', () => {
    const decision = decideApprovalAlert({
      eventType: 'update',
      data: item({ approval_status: 'Approved' }),
      oldData: item({ approval_status: 'Pending' }),
      actorEmail: 'joe@tricoastrenos.com',
      salesRepEmail: null,
    });
    expect(decision.kind).toBe('none');
    expect(decision.reason).toBe('no_consultant');
  });

  it('does not alert a consultant about their own edit', () => {
    const decision = decideApprovalAlert({
      eventType: 'update',
      data: item({ approval_status: 'Pending', unit_price: 3100 }),
      oldData: item({ approval_status: 'Pending', unit_price: 2900 }),
      actorEmail: 'pritika.prasad@tricoastrenos.com',
      salesRepEmail: 'pritika.prasad@tricoastrenos.com',
    });
    expect(decision.kind).toBe('none');
    expect(decision.reason).toBe('self_edit');
  });
});

describe('diffTrackedFields', () => {
  it('reports only the fields that changed', () => {
    expect(diffTrackedFields(item({ unit_price: 3100 }), item({ unit_price: 2900 })))
      .toEqual(['unit_price']);
  });

  it('ignores untracked fields', () => {
    expect(diffTrackedFields(item({ sort_order: 9, id: 'other' }), item())).toEqual([]);
  });

  it('returns nothing without an old record (create events)', () => {
    expect(diffTrackedFields(item(), null)).toEqual([]);
  });
});

describe('who may bypass custom-line approval', () => {
  it('lets an admin bypass', () => {
    expect(canBypassCustomApproval({ role: 'admin' })).toBe(true);
  });

  it('lets a user whose profile carries the flag bypass', () => {
    expect(canBypassCustomApproval({ role: 'user', canBypassFlag: true })).toBe(true);
  });

  // The regression: AFS change orders are edited mostly by these roles, so
  // treating them as bypassers auto-approved every custom item placed on an AFS
  // record and none of them ever reached Approvals.
  it.each(['sales_manager', 'finance', 'contract_admin', 'data_admin', 'user', 'scheduling', 'po_orderer'])(
    'does not let %s bypass by role alone',
    (role) => {
      expect(canBypassCustomApproval({ role })).toBe(false);
      expect(canBypassCustomApproval({ role, canBypassFlag: false })).toBe(false);
    },
  );

  it('the AFS save routes custom items through the shared rule', () => {
    const src = read('base44/functions/createAfsAddon/entry.ts');
    expect(src).toContain('canBypassCustomApproval(');
    // No role list may grant a bypass on the AFS path.
    expect(src).not.toMatch(/AFS_BYPASS_ROLES/);
    // A non-bypassing save still queues the custom line for approval.
    expect(src).toContain("canBypassApproval ? 'Approved' : 'Pending'");
  });
});

describe('approval alert wiring', () => {
  it('the handler parses the payload through the shared parser', () => {
    const src = read('base44/functions/onServiceLineItemChange/entry.ts');
    expect(src).toContain('parseLineItemEvent(body)');
    expect(src).toContain('decideApprovalAlert(');
    // The regression: the handler must not resolve the event type from
    // `event_type` alone, which the legacy trigger never sends.
    expect(src).not.toMatch(/const eventType[^=]*=\s*trigger\?\.event_type \|\| body\?\.event_type;/);
  });

  it('the entity-trigger workflow calls the handler for custom items', () => {
    const wf = JSON.parse(read('base44/workflows/Notify on Custom Line Item Approval Change.jsonc'));
    const step = wf.definition.do[0].run_function;
    expect(step.with.function_name).toBe('onServiceLineItemChange');
    expect(wf.trigger.config.entity_name).toBe('ServiceLineItem');
    expect(wf.trigger.config.events).toContain('create');
    expect(wf.trigger.config.events).toContain('update');
    expect(wf.trigger.condition).toContain('is_custom');
  });
});