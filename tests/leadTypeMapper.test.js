import { describe, it, expect } from 'vitest';
import { deriveLeadTypes } from '../base44/shared/leadTypeMapper.ts';

/**
 * The Outlook lead parser maps a Home Depot "Service" string to the canonical
 * lead_type / renovation_type used by Lead Intake and lead-type routing. A
 * wrong mapping routes the lead to the wrong rep or leaves lead_type blank, so
 * every supported category is pinned here.
 */

describe('deriveLeadTypes', () => {
  it('returns nulls for empty / null input', () => {
    expect(deriveLeadTypes(null)).toEqual({ lead_type: null, renovation_type: null });
    expect(deriveLeadTypes('')).toEqual({ lead_type: null, renovation_type: null });
    expect(deriveLeadTypes('   ')).toEqual({ lead_type: null, renovation_type: null });
  });

  it('maps Tub to Shower to its own lead_type', () => {
    expect(deriveLeadTypes('Tub to Shower Conversion')).toEqual({ lead_type: 'Tub to Shower Conversion', renovation_type: 'Tub to Shower Conversion' });
    expect(deriveLeadTypes('tub-to-shower install')).toEqual({ lead_type: 'Tub to Shower Conversion', renovation_type: 'Tub to Shower Conversion' });
  });

  it('maps Renos for Realtors to its dedicated lead_type with no renovation_type', () => {
    expect(deriveLeadTypes('Renos for Realtors')).toEqual({ lead_type: 'Renos for Realtors', renovation_type: null });
    expect(deriveLeadTypes('realtor referral')).toEqual({ lead_type: 'Renos for Realtors', renovation_type: null });
  });

  it('maps tile / floor-install to Tiles', () => {
    expect(deriveLeadTypes('Tile Installation')).toEqual({ lead_type: 'Tiles', renovation_type: 'Tile Install' });
    expect(deriveLeadTypes('floor install service')).toEqual({ lead_type: 'Tiles', renovation_type: 'Tile Install' });
  });

  it('maps kitchen to Full Kitchen Renovation', () => {
    expect(deriveLeadTypes('Kitchen Renovation Services')).toEqual({ lead_type: 'Kitchen', renovation_type: 'Full Kitchen Renovation' });
  });

  it('maps basement to Basement Bath New Build', () => {
    expect(deriveLeadTypes('Basement Bathroom')).toEqual({ lead_type: 'Basement', renovation_type: 'Basement Bath New Build' });
  });

  it('maps bathroom/bath to Bathroom lead_type', () => {
    expect(deriveLeadTypes('Bathroom Renovation Services')).toEqual({ lead_type: 'Bathroom', renovation_type: '3PC Bathroom' });
    expect(deriveLeadTypes('4 piece bath')).toEqual({ lead_type: 'Bathroom', renovation_type: '3PC Bathroom' });
  });

  it('maps measure / measuring to Measure with no renovation_type', () => {
    expect(deriveLeadTypes('Measure appointment')).toEqual({ lead_type: 'Measure', renovation_type: null });
    expect(deriveLeadTypes('measuring service')).toEqual({ lead_type: 'Measure', renovation_type: null });
  });

  it('maps accessibility / mobility / aging-in-place to Accessible Homes', () => {
    expect(deriveLeadTypes('Accessible Homes renovation')).toEqual({ lead_type: 'Accessible Homes', renovation_type: 'Home Renos' });
    expect(deriveLeadTypes('mobility upgrade')).toEqual({ lead_type: 'Accessible Homes', renovation_type: 'Home Renos' });
    expect(deriveLeadTypes('aging in place')).toEqual({ lead_type: 'Accessible Homes', renovation_type: 'Home Renos' });
  });

  it('maps supply & install / purchase order to INSTALL', () => {
    expect(deriveLeadTypes('Supply & Install')).toEqual({ lead_type: 'INSTALL', renovation_type: 'Home Renos' });
    expect(deriveLeadTypes('Purchase Order')).toEqual({ lead_type: 'INSTALL', renovation_type: 'Home Renos' });
  });

  it('lets a specific category (kitchen) win over the generic supply & install rule', () => {
    // "kitchen" is checked before "supply & install", so a kitchen supply &
    // install job is a Kitchen lead, not a generic INSTALL — routing depends
    // on the most specific match winning.
    expect(deriveLeadTypes('supply and install kitchen')).toEqual({ lead_type: 'Kitchen', renovation_type: 'Full Kitchen Renovation' });
  });

  it('returns nulls for an unrecognized generic service name (held out of routing)', () => {
    expect(deriveLeadTypes('General Consultation')).toEqual({ lead_type: null, renovation_type: null });
    expect(deriveLeadTypes('Home Renos')).toEqual({ lead_type: null, renovation_type: null });
  });

  it('matching is case-insensitive', () => {
    expect(deriveLeadTypes('KITCHEN')).toEqual({ lead_type: 'Kitchen', renovation_type: 'Full Kitchen Renovation' });
    expect(deriveLeadTypes('BATHROOM RENO')).toEqual({ lead_type: 'Bathroom', renovation_type: '3PC Bathroom' });
  });
});