import { describe, it, expect } from 'vitest';
import {
  afsServiceBaseName,
  isLegacyAfsServiceWording,
  resolveAfsServiceDescription,
  planAfsServiceWordingFixes,
} from '../base44/shared/afsServiceWording.ts';

// Regression: AFS change lines used to store the internal change label
// ("Added service — X") in their description, so the contract printed that label
// instead of the service wording. These cover the wording recovery that repairs
// the change orders saved before the fix.

describe('afsServiceBaseName', () => {
  it('strips the internal change label from each kind of service row', () => {
    expect(afsServiceBaseName({ line_item_name: 'Added service — Install toilet' })).toBe('Install toilet');
    expect(afsServiceBaseName({ line_item_name: 'Service adjustment — Install toilet' })).toBe('Install toilet');
    expect(afsServiceBaseName({ line_item_name: 'Removed service — Install toilet' })).toBe('Install toilet');
  });

  it('leaves a name without a label alone', () => {
    expect(afsServiceBaseName({ line_item_name: 'Install toilet' })).toBe('Install toilet');
    expect(afsServiceBaseName({})).toBe('');
  });
});

describe('isLegacyAfsServiceWording', () => {
  it('treats the stored change label as legacy', () => {
    expect(isLegacyAfsServiceWording({ line_item_name: 'Added service — Install toilet', description: 'Added service — Install toilet' })).toBe(true);
    expect(isLegacyAfsServiceWording({ line_item_name: 'Removed service — Install toilet', description: 'Removed service — Install toilet' })).toBe(true);
    expect(isLegacyAfsServiceWording({ line_item_name: 'Added service — Install toilet', description: '' })).toBe(true);
    expect(isLegacyAfsServiceWording({ line_item_name: 'Added service — Install toilet' })).toBe(true);
  });

  it('treats a real description as wording that is already correct', () => {
    expect(isLegacyAfsServiceWording({
      line_item_name: 'Added service — Install toilet',
      description: 'Install toilet after floor install in each bathroom',
    })).toBe(false);
  });
});

describe('resolveAfsServiceDescription', () => {
  const parentLines = [
    { line_item_name: 'Install toilet', description: 'Install toilet after floor install in each bathroom' },
  ];
  const catalog = [
    { line_item: 'Install toilet', description: 'Install toilet', renovation_type: '3PC Bathroom', region: 'Ontario' },
  ];

  it('uses the parent contract wording for a removed service', () => {
    expect(resolveAfsServiceDescription({
      line: { line_item_name: 'Removed service — Install toilet', description: 'Removed service — Install toilet' },
      parentLines,
      catalog,
    })).toBe('Install toilet after floor install in each bathroom');
  });

  it('uses the catalog wording for an added service', () => {
    expect(resolveAfsServiceDescription({
      line: { line_item_name: 'Added service — Install toilet', description: 'Added service — Install toilet' },
      parentLines,
      catalog: [{ line_item: 'Install toilet', description: 'Supply and install a new toilet', renovation_type: '3PC Bathroom', region: 'Ontario' }],
    })).toBe('Supply and install a new toilet');
  });

  it('falls back to the parent wording when the catalog has none', () => {
    expect(resolveAfsServiceDescription({
      line: { line_item_name: 'Added service — Install toilet', description: 'Added service — Install toilet' },
      parentLines,
      catalog: [],
    })).toBe('Install toilet after floor install in each bathroom');
  });

  it('prefers the catalog entry for the job region and renovation type', () => {
    expect(resolveAfsServiceDescription({
      line: { line_item_name: 'Added service — Install toilet', description: 'Added service — Install toilet' },
      catalog: [
        { line_item: 'Install toilet', description: 'Alberta wording', renovation_type: '4 Piece Bathroom', region: 'Alberta' },
        { line_item: 'Install toilet', description: 'Ontario bathroom wording', renovation_type: '3PC Bathroom', region: 'Ontario' },
      ],
      renovationType: '3PC Bathroom',
      region: 'Ontario',
    })).toBe('Ontario bathroom wording');
  });

  it('returns nothing when no wording can be recovered', () => {
    expect(resolveAfsServiceDescription({
      line: { line_item_name: 'Added service — Something custom', description: 'Added service — Something custom' },
      parentLines: [],
      catalog: [],
    })).toBe('');
  });
});

describe('planAfsServiceWordingFixes', () => {
  const addonLine = {
    id: 'l1',
    quote_id: 'afs-1',
    category: 'AFS Service Adjustment',
    line_item_name: 'Removed service — Install toilet',
    description: 'Removed service — Install toilet',
  };
  const lookups = {
    parentLinesByQuoteId: { 'afs-1': [{ line_item_name: 'Install toilet', description: 'Install toilet after floor install' }] },
    catalogByName: {},
    contextByQuoteId: { 'afs-1': { renovationType: '3PC Bathroom', region: 'Ontario' } },
  };

  it('rewrites a legacy row with the recovered wording', () => {
    const fixes = planAfsServiceWordingFixes({ lines: [addonLine], ...lookups });
    expect(fixes).toEqual([{
      id: 'l1',
      quote_id: 'afs-1',
      line_item_name: 'Removed service — Install toilet',
      from: 'Removed service — Install toilet',
      to: 'Install toilet after floor install',
    }]);
  });

  it('leaves rows that already carry wording alone', () => {
    const fixes = planAfsServiceWordingFixes({
      lines: [{ ...addonLine, description: 'Install toilet after floor install' }],
      ...lookups,
    });
    expect(fixes).toEqual([]);
  });

  it('leaves custom lines and non-service rows alone', () => {
    expect(planAfsServiceWordingFixes({
      lines: [{ ...addonLine, is_custom: true }],
      ...lookups,
    })).toEqual([]);
    expect(planAfsServiceWordingFixes({
      lines: [{ ...addonLine, category: 'AFS Adjustment', service_type: 'AFS Adjustment' }],
      ...lookups,
    })).toEqual([]);
  });

  it('leaves a row alone when no wording can be recovered', () => {
    const fixes = planAfsServiceWordingFixes({
      lines: [addonLine],
      parentLinesByQuoteId: {},
      catalogByName: {},
      contextByQuoteId: {},
    });
    expect(fixes).toEqual([]);
  });
});