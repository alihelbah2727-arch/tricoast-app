import { describe, it, expect } from 'vitest';
import {
  sortCatalogByConstructionOrder,
  sortSectionsByConstructionOrder,
} from '../src/lib/catalogMatching.js';

/**
 * The Quote Builder catalog must read in the job's build sequence, not
 * alphabetically: demolition, then framing, plumbing, electrical, HVAC, and the
 * finishes — with the catalog service number ordering rows inside a section.
 */

const row = (title, service_number, line_item = service_number) => ({
  title,
  service_number,
  line_item,
  labour: 100,
});

describe('sortCatalogByConstructionOrder', () => {
  it('orders sections by the construction sequence, not alphabetically', () => {
    const rows = [
      row('Painting', '40.10.01'),
      row('Plumbing', '30.10.01'),
      row('Demolition (3PC)', '10.10.20'),
      row('Electrical', '32.10.01'),
      row('HVAC', '34.10.01'),
    ];
    expect(sortCatalogByConstructionOrder(rows).map((r) => r.title)).toEqual([
      'Demolition (3PC)',
      'Plumbing',
      'Electrical',
      'HVAC',
      'Painting',
    ]);
  });

  it('orders by service number inside a section', () => {
    const rows = [
      row('Plumbing', '30.10.11'),
      row('Plumbing', '30.10.2'),
      row('Plumbing', '30.10.01'),
    ];
    expect(sortCatalogByConstructionOrder(rows).map((r) => r.service_number)).toEqual([
      '30.10.01',
      '30.10.2',
      '30.10.11',
    ]);
  });

  it('matches a section title that carries a stray space', () => {
    const rows = [
      row('Kitchen Installation ', '50.10.01'),
      row('Disposal ', '36.10.01'),
      row('Painting', '40.10.01'),
    ];
    expect(sortCatalogByConstructionOrder(rows).map((r) => r.line_item)).toEqual([
      '40.10.01',
      '36.10.01',
      '50.10.01',
    ]);
  });

  it('keeps unknown sections after the known ones', () => {
    const rows = [row('Brand New Section', '99.10.01'), row('Demolition', '10.10.01')];
    expect(sortCatalogByConstructionOrder(rows).map((r) => r.title)).toEqual([
      'Demolition',
      'Brand New Section',
    ]);
  });

  it('does not mutate the input list', () => {
    const rows = [row('Painting', '40.10.01'), row('Demolition', '10.10.01')];
    sortCatalogByConstructionOrder(rows);
    expect(rows[0].title).toBe('Painting');
  });
});

describe('sortSectionsByConstructionOrder', () => {
  it('orders the service filter options by the build sequence', () => {
    expect(
      sortSectionsByConstructionOrder(['Kitchen Installation', 'Plumbing', 'Demolition ']),
    ).toEqual(['Demolition ', 'Plumbing', 'Kitchen Installation']);
  });
});