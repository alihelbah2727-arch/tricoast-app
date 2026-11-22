/**
 * Modules covered: src/lib/jobArchived.js, src/lib/schedulerDistrictOwnership.js,
 * src/lib/jobTerritory.js, src/lib/jobAttachments.js, src/lib/attachmentUtils.js
 * Findings: NEW-G5-2 (territory guessed from street names).
 *
 * Plain English: a job is archived when it is "Sold Paid in Full" (plus,
 * per screen, a manual Scheduling archive or Payment 3), and add-ons follow
 * their parent. Sold jobs are routed to the scheduler who owns the job's
 * district (or its store's district). The Purchasing Hub guesses a job's
 * territory by looking for city names anywhere in the address; because it
 * also matches street names ("Maple Ave", "Victoria St", "Hamilton Rd") a
 * Calgary or London job can be filed under GTA, Victoria or Hamilton.
 * PO attachments are merged from two MaterialOrder look-ups without
 * duplicates. The Sold gate requires at least one photo or drawing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const filterMock = vi.fn();
vi.mock('@/api/base44Client', () => ({
  base44: { entities: { MaterialOrder: { filter: (...a) => filterMock(...a) } } },
}));

import { computeArchivedSet, partitionByArchived, filterActiveQuotes, filterArchivedQuotes } from '@/lib/jobArchived';
import { getActiveSoldQuotes, buildDistrictByStore, buildSchedulerByDistrict, groupJobsBySchedulerDistrict } from '@/lib/schedulerDistrictOwnership';
import { getJobTerritory } from '@/lib/jobTerritory';
import { isImageFile, fetchPoAttachments } from '@/lib/jobAttachments';
import {
  isDrawingOrPhoto, hasDrawingOrPhoto, canMarkSoldWithImages, canSendContractWithImages, missingMaterialSku,
  documentationIncompleteReason, evaluateDocumentationStatus, SOLD_REQUIRES_IMAGE_MESSAGE, CONTRACT_REQUIRES_IMAGE_MESSAGE,
} from '@/lib/attachmentUtils';

describe('computeArchivedSet', () => {
  const quotes = [
    { id: 'p1', status: 'Sold Paid in Full' },
    { id: 'a1', parent_quote_id: 'p1', status: 'Sold' },
    { id: 'a2', parent_quote_id: 'a1', status: 'Sold' }, // add-on of an add-on
    { id: 'p2', status: 'Sold', manually_archived: true },
    { id: 'a3', parent_quote_id: 'p2' },
    { id: 'p3', status: 'Sold' },
  ];
  const reports = [{ quote_id: 'p3', payment_3_verified: true }, { quote_id: 'p2', payment_3_verified: false }];

  it('default: paid-in-full plus chained add-ons only', () => {
    expect([...computeArchivedSet(quotes, reports)].sort()).toEqual(['a1', 'a2', 'p1']);
  });
  it('includeManual adds the Scheduling-Hub archive and its add-ons', () => {
    expect([...computeArchivedSet(quotes, reports, { includeManual: true })].sort()).toEqual(['a1', 'a2', 'a3', 'p1', 'p2']);
  });
  it('includePayment3 adds jobs with Payment 3 verified', () => {
    expect(computeArchivedSet(quotes, reports, { includePayment3: true }).has('p3')).toBe(true);
    expect(computeArchivedSet(quotes, [], { includePayment3: true }).has('p3')).toBe(false);
  });
  it('includeSold:false never archives a paid-in-full quote', () => {
    expect(computeArchivedSet(quotes, reports, { includeSold: false }).size).toBe(0);
  });
  it('defaults with no arguments', () => {
    expect(computeArchivedSet().size).toBe(0);
  });
  it('partition / filter helpers', () => {
    const set = new Set(['p1']);
    const { active, archived } = partitionByArchived(quotes, set);
    expect(archived.map(q => q.id)).toEqual(['p1']);
    expect(active).toHaveLength(5);
    expect(filterActiveQuotes(quotes, set)).toHaveLength(5);
    expect(filterArchivedQuotes(quotes, set).map(q => q.id)).toEqual(['p1']);
    expect(partitionByArchived()).toEqual({ active: [], archived: [] });
    expect(filterActiveQuotes()).toEqual([]);
    expect(filterArchivedQuotes()).toEqual([]);
  });
});

describe('schedulerDistrictOwnership', () => {
  const users = [
    { email: 'Sched.A@Example.test', full_name: 'Sched A', role: 'Scheduling', assigned_districts: [' D1 ', 'd2'] },
    { email: 'b@example.test', role: 'scheduling', data: { assigned_districts: ['D2', 'D3'] } },
    { email: 'rep@example.test', role: 'user', assigned_districts: ['D4'] },
    { email: 'c@example.test', role: 'scheduling' },
  ];
  it('first scheduler listed owns a shared district; non-schedulers ignored', () => {
    expect(buildSchedulerByDistrict(users)).toEqual({
      d1: { email: 'sched.a@example.test', name: 'Sched A' },
      d2: { email: 'sched.a@example.test', name: 'Sched A' },
      d3: { email: 'b@example.test', name: 'b@example.test' },
    });
  });
  it('buildDistrictByStore normalises district and skips incomplete rows', () => {
    expect(buildDistrictByStore([{ store_number: 7001, district: ' D3 ' }, { store_number: 7002 }, { district: 'D9' }]))
      .toEqual({ 7001: 'd3' });
    expect(buildDistrictByStore()).toEqual({});
  });
  it('groups by district, then store district, else backlog; largest group first', () => {
    const quotes = [
      { id: 1, district: 'D1' }, { id: 2, district: 'd2' }, { id: 3, store_number: 7001 },
      { id: 4, store_number: 9999 }, { id: 5, district: 'D4' }, { id: 6 },
    ];
    const r = groupJobsBySchedulerDistrict(quotes, users, { 7001: 'd3' });
    expect(r.groups).toEqual([
      { key: 'sched.a@example.test', name: 'Sched A', jobs: [quotes[0], quotes[1]] },
      { key: 'b@example.test', name: 'b@example.test', jobs: [quotes[2]] },
    ]);
    expect(r.backlog.map(q => q.id)).toEqual([4, 5, 6]);
    expect(groupJobsBySchedulerDistrict()).toEqual({ groups: [], backlog: [] });
  });
  it('getActiveSoldQuotes drops inactive, deleted, paid-in-full and manually archived jobs', () => {
    const sold = [
      { id: 'a', status: 'Sold' }, { id: 'b', status: 'Sold', is_active: false }, { id: 'c', status: 'Sold', is_deleted: true },
      { id: 'd', status: 'Sold Paid in Full' }, { id: 'e', status: 'Sold', manually_archived: true },
    ];
    expect(getActiveSoldQuotes(sold, []).map(q => q.id)).toEqual(['a']);
    expect(getActiveSoldQuotes()).toEqual([]);
  });
});

describe('getJobTerritory', () => {
  it.each([
    [{ customer_address: '12 King St W, Toronto, ON' }, 'GTA'],
    [{ customer_address: '5 Main St, Richmond Hill, ON' }, 'GTA'],
    [{ customer_address: '5 No. 3 Rd, Richmond, BC' }, 'Vancouver'],
    [{ customer_address: '1 Rue, Kanata ON' }, 'Ottawa'],
    [{ customer_address: '9 Ave, St. Catharines' }, 'Niagara'],
    [{ customer_address: '1 St, West Kelowna, BC' }, 'Kelowna'],
    [{ customer_address: '1 Main, Sherwood Park AB' }, 'Edmonton'],
    [{ customer_address: '', store_name: 'Calgary Crowfoot' }, 'Calgary'],
    [{ customer_address: '1 Rd, Sudbury', region: 'Ontario' }, 'Other Ontario'],
    [{ customer_address: '1 Rd, Prince George', region: 'British Columbia' }, 'Other BC'],
    [{ customer_address: '1 Rd, Lethbridge', region: 'Alberta' }, 'Other Alberta'],
    [{ customer_address: '1 Rd, Halifax', region: 'Nova Scotia' }, 'Nova Scotia'],
    [{}, 'unassigned'],
  ])('%j -> %s', (q, t) => {
    expect(getJobTerritory(q)).toBe(t);
  });
  it('matches whole words only ("Londonderry" is not London)', () => {
    expect(getJobTerritory({ customer_address: '1 Rd, Londonderry', region: 'Ontario' })).toBe('Other Ontario');
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G5-2: a Calgary job on "Maple Ave" is filed under Calgary', () => {
    // jobTerritory.js:72-78 scans the whole address; "Maple" (a GTA community)
    // matches the street name before the city is ever checked.
    expect(getJobTerritory({ customer_address: '12 Maple Ave SW, Calgary, AB', region: 'Alberta' })).toBe('Calgary');
  });
  it('pins today: street names win over the city', () => {
    expect(getJobTerritory({ customer_address: '12 Maple Ave SW, Calgary, AB' })).toBe('GTA');
    expect(getJobTerritory({ customer_address: '100 Hamilton Rd, London, ON' })).toBe('Hamilton');
    expect(getJobTerritory({ customer_address: '45 Victoria Ave, Calgary, AB' })).toBe('Victoria');
  });
});

describe('jobAttachments', () => {
  beforeEach(() => { filterMock.mockReset(); });

  it('isImageFile by MIME type or extension', () => {
    expect(isImageFile({ file_type: 'image/png' })).toBe(true);
    expect(isImageFile({ file_name: 'site.HEIC' })).toBe(true);
    expect(isImageFile({ file_name: 'order.pdf', file_type: 'application/pdf' })).toBe(false);
    expect(isImageFile(null)).toBe(false);
  });

  it('merges both look-ups, drops duplicate POs and files, guesses file types', async () => {
    filterMock.mockImplementation(async (q) => {
      if (q.quote_id) return [
        { id: 'po1', order_number: 'Q-100', hd_order_attachments: [
          { url: 'https://f/a.pdf', name: 'a.pdf', section: 'Order' },
          { url: 'https://f/a.pdf', name: 'a.pdf', section: 'Order' },
          { url: '', name: 'empty' },
          { url: 'https://f/b', name: 'photo.JPG' },
        ] },
      ];
      return [
        { id: 'po1', order_number: 'Q-100', hd_order_attachments: [{ url: 'https://f/zzz', name: 'dup-po-ignored.pdf' }] },
        { id: 'po2', hd_order_attachments: [
          { url: 'https://f/c.png' }, { url: 'https://f/d', name: 'x.webp' }, { url: 'https://f/e', name: 'p.heic' },
          { url: 'https://f/f', name: 'w.docx' }, { url: 'https://f/g', name: 'w.doc' }, { url: 'https://f/h', name: 'notes.txt' },
        ] },
        null,
      ];
    });
    const out = await fetchPoAttachments('q1', 'Q-100');
    expect(filterMock).toHaveBeenCalledWith({ quote_id: 'q1' });
    expect(filterMock).toHaveBeenCalledWith({ order_number: 'Q-100' });
    expect(out.map(a => [a.file_name, a.file_type, a.po_number])).toEqual([
      ['a.pdf', 'application/pdf', 'Q-100'],
      ['photo.JPG', 'image/jpeg', 'Q-100'],
      ['https://f/c.png', 'image/png', ''],
      ['x.webp', 'image/webp', ''],
      ['p.heic', 'image/heic', ''],
      ['w.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ''],
      ['w.doc', 'application/msword', ''],
      ['notes.txt', '', ''],
    ]);
    expect(out[0]).toMatchObject({ id: 'po:po1:https://f/a.pdf|a.pdf|Order', quote_id: 'q1', attachment_type: 'Home Depot Orders', hd_section: 'Order', source: 'purchase_order' });
  });

  it('skips the look-ups it has no key for', async () => {
    filterMock.mockResolvedValue(null);
    expect(await fetchPoAttachments(null, null)).toEqual([]);
    expect(filterMock).not.toHaveBeenCalled();
    expect(await fetchPoAttachments('q1', null)).toEqual([]);
    expect(filterMock).toHaveBeenCalledTimes(1);
  });
});

describe('attachmentUtils — documentation gates', () => {
  it('isDrawingOrPhoto: label, MIME or extension', () => {
    expect(isDrawingOrPhoto({ attachment_type: 'Drawing' })).toBe(true);
    expect(isDrawingOrPhoto({ attachment_type: 'Photo' })).toBe(true);
    expect(isDrawingOrPhoto({ attachment_type: 'Other', file_type: 'image/jpeg' })).toBe(true);
    expect(isDrawingOrPhoto({ attachment_type: 'Other', file_name: 'scan.tif' })).toBe(true);
    expect(isDrawingOrPhoto({ attachment_type: 'Other', file_name: 'contract.pdf', file_type: 'application/pdf' })).toBe(false);
    expect(isDrawingOrPhoto(null)).toBe(false);
  });
  it('hasDrawingOrPhoto handles non-arrays', () => {
    expect(hasDrawingOrPhoto('x')).toBe(false);
    expect(hasDrawingOrPhoto()).toBe(false);
  });
  it('Sold gate: needs an image unless it is an add-on; send gate always open', () => {
    expect(canMarkSoldWithImages([], {})).toBe(false);
    expect(canMarkSoldWithImages([], { parent_quote_id: 'p' })).toBe(true);
    expect(canMarkSoldWithImages([{ attachment_type: 'Photo' }])).toBe(true);
    expect(canSendContractWithImages([], {})).toBe(true);
    expect(SOLD_REQUIRES_IMAGE_MESSAGE).toMatch(/before marking it as Sold/);
    expect(CONTRACT_REQUIRES_IMAGE_MESSAGE).toMatch(/before sending the contract/);
  });
  it('missingMaterialSku ignores unnamed rows', () => {
    expect(missingMaterialSku([{ material: '' }, { material: '  ' }])).toBe(false);
    expect(missingMaterialSku([{ material: 'Tile', sku: '123' }])).toBe(false);
    expect(missingMaterialSku([{ material: 'Tile', sku: '123' }, { material: 'Grout', sku: ' ' }])).toBe(true);
    expect(missingMaterialSku(null)).toBe(false);
    expect(missingMaterialSku([null])).toBe(false);
  });
  it('documentationIncompleteReason lists both reasons; add-ons exempt', () => {
    expect(documentationIncompleteReason([], [{ material: 'Tile' }])).toEqual(['missing Drawing/Photo attachment', 'material line item missing SKU']);
    expect(documentationIncompleteReason([], [], { isChild: true })).toEqual([]);
    expect(documentationIncompleteReason([], [], { parent_quote_id: 'p' })).toEqual([]);
  });
  it('evaluateDocumentationStatus: pending unless sold; complete or flagged when sold', () => {
    expect(evaluateDocumentationStatus({ status: 'Draft', prevNotes: 'n' })).toEqual({ documentation_status: 'pending', documentation_notes: 'n' });
    expect(evaluateDocumentationStatus({ status: 'Sold', parent_quote_id: 'p' })).toEqual({ documentation_status: 'pending', documentation_notes: '' });
    expect(evaluateDocumentationStatus({ status: 'Sold', attachments: [{ attachment_type: 'Photo' }], materials: [] }))
      .toEqual({ documentation_status: 'complete', documentation_notes: '' });
    expect(evaluateDocumentationStatus({ status: 'Sold Paid in Full', attachments: [], materials: [{ material: 'Tile' }] })).toEqual({
      documentation_status: 'flagged',
      documentation_notes: 'Documentation incomplete: missing Drawing/Photo attachment; material line item missing SKU.',
    });
    expect(evaluateDocumentationStatus()).toEqual({ documentation_status: 'pending', documentation_notes: '' });
  });
});
