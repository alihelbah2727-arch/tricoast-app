import { describe, it, expect } from 'vitest';
import { showsServiceQuantity, serviceQtyPrefix } from '@/lib/serviceQuantity';
import { buildContractHTML, buildPrivateContractHTML, buildBCContractHTML, buildAlbertaContractHTML } from '@/lib/contractUtils';
import { buildQuebecContractHTML } from '@/lib/quebecContract';
import { buildTileInstallContractHTML } from '@/lib/tileInstallContract';

// Regression guard for: "when qty is entered for line items it doesn't reflect on
// the contract". A contract now prints the saved quantity in front of the service
// wording, except for Floor and Wall / Flooring and Wall services which are
// measured by area. Server twin: base44/shared/serviceQuantity.ts.

const quote = {
  customer_name: 'Test Customer',
  region: 'Ontario',
  subtotal: 190,
  tax_amount: 24.7,
  total: 214.7,
  tax_rate: 13,
  renovation_type: '3PC Bathroom',
  quote_date: '2026-12-01',
};

const services = [
  { line_item_name: 'Toilet Removal', service_type: 'Demolition', category: 'Demolition', quantity: 3, unit_price: 50, total_price: 150, description: 'Remove toilet' },
  { line_item_name: 'Wall Tile', service_type: 'Flooring and Wall Install', category: 'Flooring and Wall Install', quantity: 4, unit_price: 10, total_price: 40, description: 'Tile the wall' },
];

const contracts = () => [
  ['Ontario / Home Depot', buildContractHTML(quote, services, [])],
  ['Private', buildPrivateContractHTML(quote, services, [])],
  ['BC', buildBCContractHTML(quote, services, [])],
  ['Alberta', buildAlbertaContractHTML({ ...quote, region: 'Calgary' }, services, [])],
  ['Quebec', buildQuebecContractHTML({ ...quote, region: 'Quebec' }, services, [])],
  ['Tile Install', buildTileInstallContractHTML({ ...quote, renovation_type: 'Tile Install' }, services, [])],
];

describe('service quantity helper', () => {
  it('shows the quantity of a countable service', () => {
    expect(showsServiceQuantity({ service_type: 'Demolition' })).toBe(true);
    expect(serviceQtyPrefix({ service_type: 'Demolition', quantity: 3 })).toBe('3 × ');
  });

  it('hides the quantity of Floor and Wall / Flooring and Wall services', () => {
    for (const service_type of ['Floor and Wall', 'Flooring and Wall', 'Floor & Wall', 'Floor/Wall Install']) {
      expect(showsServiceQuantity({ service_type })).toBe(false);
      expect(serviceQtyPrefix({ service_type, quantity: 4 })).toBe('');
    }
  });

  it('ignores a missing or non-positive quantity', () => {
    expect(serviceQtyPrefix({ service_type: 'Demolition' })).toBe('');
    expect(serviceQtyPrefix({ service_type: 'Demolition', quantity: 0 })).toBe('');
  });
});

describe('service quantities on customer-facing contracts', () => {
  it('prints the saved quantity on every contract template', () => {
    for (const [name, html] of contracts()) {
      expect(html, `${name} contract`).toContain('3 × ');
    }
  });

  it('never prints a quantity on Floor and Wall / Flooring and Wall lines', () => {
    for (const [label, html] of contracts()) {
      expect(html.includes('4 × Tile the wall'), label).toBe(false);
      expect(html).toContain('Tile the wall');
    }
  });

  it('leaves a quantity of one unchanged', () => {
    const single = [{ line_item_name: 'Vanity Install', service_type: 'Labour', category: 'Labour', quantity: 1, unit_price: 100, total_price: 100, description: 'Install vanity' }];
    const html = buildContractHTML(quote, single, []);
    expect(html).toContain('Install vanity');
    expect(html).not.toContain('1 × Install vanity');
  });
});