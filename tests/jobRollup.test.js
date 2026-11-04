import { describe, it, expect } from 'vitest';
import { buildJobFamilies, findJobFamily, changeExclusionReason, rollUpJobRows } from '../src/lib/jobRollup.js';

// A sold main job and its separate add-on contracts (each keeps its own record).
const mainJob = {
  id: 'job-1',
  quote_number: 'TC-100',
  status: 'Sold',
  customer_name: 'Acme',
  customer_email: 'acme@example.com',
  subtotal: 20000,
  total: 20000,
};

const signedAddOn = {
  id: 'addon-1',
  quote_number: 'TC-100-1',
  renovation_type: 'AFS Add-on',
  parent_quote_id: 'job-1',
  status: 'Sold',
  subtotal: 3000,
  total: 3000,
};

const draftAddOn = {
  id: 'addon-2',
  quote_number: 'TC-100-2',
  renovation_type: 'AFS Add-on',
  parent_quote_id: 'job-1',
  status: 'Pending',
  subtotal: 1500,
  total: 1500,
};

const cancelledAddOn = { ...draftAddOn, id: 'addon-3', quote_number: 'TC-100-3', status: 'Cancelled' };

const creditAddOn = { ...signedAddOn, id: 'addon-4', quote_number: 'TC-100-4', subtotal: -2000, total: -2000 };

describe('job rollup — one job, separate contracts', () => {
  it('folds a signed add-on into the main job instead of counting it as a second job', () => {
    const { families } = buildJobFamilies([mainJob, signedAddOn]);
    expect(families).toHaveLength(1);
    const family = families[0];
    expect(family.id).toBe('job-1');
    expect(family.originalValue).toBe(20000);
    expect(family.approvedChanges).toBe(3000);
    expect(family.revisedValue).toBe(23000);
    // Both contract records still exist and are listed under the job.
    expect(family.contractIds).toEqual(['job-1', 'addon-1']);
    expect(family.children.map((c) => c.id)).toEqual(['addon-1']);
  });

  it('keeps an unsigned add-on as a separate contract that never moves job value', () => {
    const family = findJobFamily([mainJob, signedAddOn, draftAddOn, cancelledAddOn], 'job-1');
    expect(family.revisedValue).toBe(23000);
    expect(family.addOnCount).toBe(3);
    expect(family.committedAddOns.map((c) => c.id)).toEqual(['addon-1']);
    expect(changeExclusionReason(draftAddOn)).toBe('not_signed');
    expect(changeExclusionReason(cancelledAddOn)).toBe('cancelled');
  });

  it('subtracts signed credits from the revised job value', () => {
    const family = findJobFamily([mainJob, signedAddOn, creditAddOn], 'job-1');
    expect(family.creditsAbs).toBe(2000);
    expect(family.revisedValue).toBe(21000);
  });

  it('counts an add-on whose main job is missing once, never twice', () => {
    const orphan = { ...signedAddOn, id: 'addon-9', parent_quote_id: 'deleted-job' };
    const { families, flagged } = buildJobFamilies([orphan]);
    expect(families).toHaveLength(1);
    expect(flagged[0].code).toBe('parent_missing');
  });

  it('is idempotent — rolling up already-rolled rows does not stack values', () => {
    const once = rollUpJobRows([mainJob, signedAddOn]);
    expect(once).toHaveLength(1);
    expect(once[0].total).toBe(23000);
    const twice = rollUpJobRows(once);
    expect(twice).toHaveLength(1);
    expect(twice[0].total).toBe(23000);
  });
});