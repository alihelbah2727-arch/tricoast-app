import { describe, it, expect } from 'vitest';
import {
  CANONICAL_LEAD_TYPES,
  deriveCanonicalLeadType,
  deriveLeadTypeFromRenovation,
  getAllowedLeadTypes,
  isLeadTypeAllowed,
  isLeadTypePaused,
} from '../base44/shared/leadTypeIntake.ts';

/**
 * Lead Type intake gates.
 *
 * Every intake path (parsed Outlook email, Home Depot JSON and XML) asks these
 * helpers whether a Lead Type may enter. They must agree, honour per-store
 * overrides, and never block intake when the control store cannot be read —
 * losing leads is worse than accepting one an admin had paused.
 */

const base44With = (controls) => ({
  asServiceRole: { entities: { LeadTypeIntakeControl: { list: async () => controls } } },
});
const failing = {
  asServiceRole: {
    entities: {
      LeadTypeIntakeControl: {
        list: async () => {
          throw new Error('entity read failed');
        },
      },
    },
  },
};

describe('mapping a lead to its canonical Lead Type', () => {
  it('maps each renovation type to exactly one Lead Type', () => {
    expect(deriveLeadTypeFromRenovation('3PC Bathroom')).toBe('Bathroom');
    expect(deriveLeadTypeFromRenovation('Powder Room')).toBe('Bathroom');
    expect(deriveLeadTypeFromRenovation('Tub to Shower Conversion')).toBe('Tub to Shower Conversion');
    expect(deriveLeadTypeFromRenovation('Basement Bath New Build')).toBe('Basement');
    expect(deriveLeadTypeFromRenovation('Full Kitchen Renovation')).toBe('Kitchen');
    expect(deriveLeadTypeFromRenovation('Tile Install')).toBe('Tiles');
    expect(deriveLeadTypeFromRenovation('Miscellaneous Fees')).toBe('Purchase Order');
  });

  it('returns null for an unknown or empty renovation type', () => {
    expect(deriveLeadTypeFromRenovation('Deck Build')).toBe(null);
    expect(deriveLeadTypeFromRenovation('')).toBe(null);
    expect(deriveLeadTypeFromRenovation(null)).toBe(null);
  });

  it('accepts a canonical Lead Type the payload carries directly', () => {
    expect(deriveCanonicalLeadType(null, 'Renos for Realtors')).toBe('Renos for Realtors');
    expect(deriveCanonicalLeadType(null, 'Measure')).toBe('Measure');
    expect(CANONICAL_LEAD_TYPES).toContain('Renos for Realtors');
  });

  it('prefers the renovation type when both are present', () => {
    expect(deriveCanonicalLeadType('3PC Bathroom', 'Kitchen')).toBe('Bathroom');
  });

  it('tolerates a renovation type arriving in the lead_type field', () => {
    expect(deriveCanonicalLeadType(null, 'Full Kitchen Renovation')).toBe('Kitchen');
    expect(deriveCanonicalLeadType('  Tile Install  ', null)).toBe('Tiles');
  });

  it('holds out a lead it cannot recognise', () => {
    expect(deriveCanonicalLeadType('Deck Build', 'Deck Build')).toBe(null);
    expect(deriveCanonicalLeadType(null, null)).toBe(null);
    expect(deriveCanonicalLeadType(undefined, '')).toBe(null);
  });
});

describe('the intake allow-list', () => {
  it('contains only the globally enabled Lead Types', async () => {
    const base44 = base44With([
      { lead_type: 'Bathroom', enabled: true },
      { lead_type: 'Kitchen', enabled: false },
    ]);
    const allowed = await getAllowedLeadTypes(base44);
    expect([...allowed]).toEqual(['Bathroom']);
  });

  it('lets a store override enable a globally paused type for that store only', async () => {
    const base44 = base44With([
      { lead_type: 'Bathroom', enabled: false },
      { lead_type: 'Bathroom', store_number: '1234', enabled: true },
    ]);
    expect([...(await getAllowedLeadTypes(base44, '1234'))]).toEqual(['Bathroom']);
    expect([...(await getAllowedLeadTypes(base44, '9999'))]).toEqual([]);
    expect([...(await getAllowedLeadTypes(base44))]).toEqual([]);
  });

  it('lets a store override pause a globally enabled type for that store only', async () => {
    const base44 = base44With([
      { lead_type: 'Kitchen', enabled: true },
      { lead_type: 'Kitchen', store_number: '1234', enabled: false },
    ]);
    expect([...(await getAllowedLeadTypes(base44, '1234'))]).toEqual([]);
    expect([...(await getAllowedLeadTypes(base44, '9999'))]).toEqual(['Kitchen']);
  });

  it('ignores controls with no Lead Type and reads through blank store numbers', async () => {
    const base44 = base44With([
      { lead_type: '', enabled: true },
      null,
      { lead_type: 'Tiles', store_number: '   ', enabled: true },
    ]);
    expect([...(await getAllowedLeadTypes(base44, ''))]).toEqual(['Tiles']);
  });
});

describe('gating a single lead type', () => {
  it('allows an enabled type and holds a paused one', async () => {
    const base44 = base44With([
      { lead_type: 'Bathroom', enabled: true },
      { lead_type: 'Kitchen', enabled: false },
    ]);
    expect(await isLeadTypeAllowed(base44, 'Bathroom')).toBe(true);
    expect(await isLeadTypeAllowed(base44, 'Kitchen')).toBe(false);
    expect(await isLeadTypeAllowed(base44, 'Bathroom', '1234')).toBe(true);
  });

  it('trims the incoming Lead Type', async () => {
    const base44 = base44With([{ lead_type: 'Tiles', enabled: true }]);
    expect(await isLeadTypeAllowed(base44, '  Tiles ')).toBe(true);
  });

  it('refuses when the lead has no Lead Type', async () => {
    const base44 = base44With([{ lead_type: 'Bathroom', enabled: true }]);
    expect(await isLeadTypeAllowed(base44, null)).toBe(false);
    expect(await isLeadTypeAllowed(base44, '')).toBe(false);
  });

  it('fails open when the controls cannot be read', async () => {
    expect(await isLeadTypeAllowed(failing, 'Bathroom')).toBe(true);
    expect(await getAllowedLeadTypes(failing)).toBe(null);
  });

  it('reports an explicitly paused type', async () => {
    const base44 = base44With([
      { lead_type: 'Kitchen', enabled: false },
      { lead_type: 'Bathroom', enabled: true },
    ]);
    expect(await isLeadTypePaused(base44, 'Kitchen')).toBe(true);
    expect(await isLeadTypePaused(base44, 'Bathroom')).toBe(false);
    expect(await isLeadTypePaused(base44, null)).toBe(false);
  });

  it('reports nothing paused when the controls cannot be read', async () => {
    expect(await isLeadTypePaused(failing, 'Kitchen')).toBe(false);
  });
});