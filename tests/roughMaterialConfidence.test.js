import { describe, it, expect } from 'vitest';
import {
  deriveConfidence,
  itemConfidence,
  validateRoughMaterialsList,
} from '../base44/shared/roughMaterialConfidence.ts';

/**
 * The Rough Materials Advisor grades each line and runs a pre-save rule
 * checklist. A bad grade sends incomplete lists to purchasing; a wrong rule
 * verdict hides a missing system. These pin the grading ladder and the
 * bathroom system-mix + fastener + grout rules.
 */

const row = (o) => ({ sku: 'ABC123', unit_price: 12.5, store_qty: 2, shop_qty: 0, ...o });

describe('deriveConfidence — grading ladder', () => {
  it('grades HIGH when SKU + price + quantity are all present', () => {
    const r = deriveConfidence(row({}));
    expect(r.confidence).toBe('high');
    expect(r.reason).toBe('');
  });

  it('grades LOW when the SKU is missing (product not identified)', () => {
    const r = deriveConfidence(row({ sku: '' }));
    expect(r.confidence).toBe('low');
    expect(r.reason).toContain('missing SKU');
  });

  it('grades LOW when notes signal a guess / inference', () => {
    const r = deriveConfidence(row({ notes: 'INFERRED from photo' }));
    expect(r.confidence).toBe('low');
    expect(r.reason).toContain('inferred/guessed');
  });

  it('grades MEDIUM when SKU is present but the price is missing', () => {
    const r = deriveConfidence(row({ unit_price: 0 }));
    expect(r.confidence).toBe('medium');
    expect(r.reason).toContain('missing price');
  });

  it('grades MEDIUM when SKU + price are present but quantity is missing', () => {
    const r = deriveConfidence(row({ store_qty: 0, shop_qty: 0 }));
    expect(r.confidence).toBe('medium');
    expect(r.reason).toContain('quantity not set');
  });

  it('itemConfidence re-derives from the row data', () => {
    expect(itemConfidence(row({}))).toBe('high');
    expect(itemConfidence(row({ sku: '' }))).toBe('low');
  });
});

describe('validateRoughMaterialsList — bathroom rules', () => {
  const reno = '3PC Bathroom';

  it('FAILS when all three bathroom systems are missing', () => {
    const materials = [row({ description: 'Paint' })];
    const { rules, overall } = validateRoughMaterialsList(materials, reno);
    const sys = rules.find(r => r.id === 'bathroom_systems');
    expect(sys.status).toBe('fail');
    expect(overall).toBe('fail');
  });

  it('PASSES when plumbing + electrical + waterproofing/tile are all present', () => {
    const materials = [
      row({ description: 'PEX pipe + valve' }),
      row({ description: 'GFCI outlet + wire' }),
      row({ description: 'Kerdi membrane + thinset mortar + tile' }),
    ];
    const { rules, overall } = validateRoughMaterialsList(materials, reno);
    const sys = rules.find(r => r.id === 'bathroom_systems');
    expect(sys.status).toBe('pass');
    expect(overall).toBe('pass');
  });

  it('WARNS when exactly one system is missing', () => {
    const materials = [
      row({ description: 'PEX pipe + valve' }),
      row({ description: 'GFCI outlet + wire' }),
    ];
    const { rules } = validateRoughMaterialsList(materials, reno);
    const sys = rules.find(r => r.id === 'bathroom_systems');
    expect(sys.status).toBe('warn');
    expect(sys.detail).toContain('waterproofing/tile');
  });

  it('FAILS when cement board is present without compatible fasteners', () => {
    const materials = [row({ description: 'DensShield cement board' })];
    const { rules } = validateRoughMaterialsList(materials, reno);
    const f = rules.find(r => r.id === 'densshield_fasteners');
    expect(f.status).toBe('fail');
  });

  it('PASSES when cement board + screws are present', () => {
    const materials = [
      row({ description: 'DensShield cement board' }),
      row({ description: 'cement board screws' }),
    ];
    const { rules } = validateRoughMaterialsList(materials, reno);
    expect(rules.find(r => r.id === 'densshield_fasteners').status).toBe('pass');
  });

  it('FAILS when grout is present without any tile', () => {
    const materials = [row({ description: 'sanded grout' })];
    const { rules } = validateRoughMaterialsList(materials, reno);
    const g = rules.find(r => r.id === 'grout_vs_surface');
    expect(g.status).toBe('fail');
  });

  it('WARNS when sanded grout is paired with tile (joint-width check)', () => {
    const materials = [
      row({ description: 'porcelain tile' }),
      row({ description: 'sanded grout' }),
    ];
    const { rules } = validateRoughMaterialsList(materials, reno);
    const g = rules.find(r => r.id === 'grout_vs_surface');
    expect(g.status).toBe('warn');
    expect(g.detail).toContain('joint width');
  });

  it('reports a confidence tally across the list', () => {
    const materials = [
      row({ description: 'tile', sku: '', unit_price: 0 }),     // low (no sku)
      row({ description: 'grout', unit_price: 0 }),               // medium (no price)
      row({ description: 'thinset' }),                           // high
    ];
    const r = validateRoughMaterialsList(materials, reno);
    expect(r.lowConfidenceCount).toBe(1);
    expect(r.mediumConfidenceCount).toBe(1);
    expect(r.highConfidenceCount).toBe(1);
  });

  it('skips the bathroom system rule entirely for a non-bathroom renovation', () => {
    const materials = [row({ description: 'paint' })];
    const { rules } = validateRoughMaterialsList(materials, 'Full Kitchen Renovation');
    expect(rules.find(r => r.id === 'bathroom_systems')).toBeUndefined();
  });
});