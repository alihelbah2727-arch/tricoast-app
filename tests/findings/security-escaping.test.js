/**
 * Security findings S4 / S20 — HTML injection in contract builders.
 *
 * The contract HTML (rendered in the app, turned into the signed PDF, emailed
 * to customers) is built by string templates in src/lib/contractUtils.js
 * (frontend) and base44/shared/contractBuilders.ts + quebecContract.ts
 * (backend). Values such as quote.customer_name and quote.customer_signature
 * are interpolated raw. customer_signature is supplied by the customer on the
 * public signing page; it is placed inside <img src='...'> so a value like
 *   x' onerror='alert(1)
 * closes the attribute and adds an event handler, and a name such as
 *   <script>alert(1)</script>
 * lands in the page as a live script tag.
 *
 * These tests feed synthetic hostile values into every exported builder and
 * assert the output contains no executable injection. it.fails where the
 * builder is vulnerable today. When fixed, change it.fails to it.
 */
import { describe, it, expect } from 'vitest';
import * as fe from '@/lib/contractUtils.js';
import * as be from '../../base44/shared/contractBuilders.ts';
import { buildQuebecContractHTML } from '../../base44/shared/quebecContract.ts';

const SCRIPT = '<script>alert(1)</script>';
const ATTR_BREAK_SQ = "x' onerror='alert(1)";
const ATTR_BREAK_DQ = 'x" onerror="alert(1)';
const TAG_BREAK = `"><script>alert(2)</script>`;

const hostileQuote = (region, over = {}) => ({
  id: 'q-synthetic',
  quote_number: 'TC-0001',
  region,
  status: 'Sold',
  customer_name: `Test ${SCRIPT} Person`,
  customer_printed_name: `Printed ${SCRIPT}`,
  customer_email: 'synthetic@example.test',
  customer_phone: '555-0100',
  customer_address: `1 Test St ${TAG_BREAK}`,
  customer_signature: `${ATTR_BREAK_SQ}${ATTR_BREAK_DQ}${TAG_BREAK}`,
  customer_signature_date: '2026-01-01',
  rep_signature: '',
  subtotal: 1000,
  tax_amount: 130,
  total: 1130,
  service_total: 1000,
  ...over,
});
const services = [{ id: 's1', line_item_name: 'Synthetic demolition', description: 'Remove synthetic fixtures', quantity: 1, unit_price: 1000, total: 1000, trade: 'General' }];
const materials = [{ id: 'm1', material: 'Synthetic tile', quantity: 1, unit_price: 0, total: 0 }];

/**
 * Find injection in produced HTML:
 *  - any literal <script> tag carrying our payload
 *  - any tag whose parsed attribute list contains an on* event handler
 * Attribute parsing follows the HTML tokenizer closely enough for this:
 * name, optional =, then '...' / "..." / unquoted value.
 */
function findInjection(html) {
  const problems = [];
  if (/<script>alert\(\d\)<\/script>/i.test(html)) problems.push('live <script>alert(..)</script> tag');
  const tagRe = /<([a-zA-Z][\w-]*)(\s[^]*?)?>/g;
  let m;
  while ((m = tagRe.exec(html))) {
    // re-tokenize from the tag start so quoted '>' inside attributes are respected
    const start = m.index + 1 + m[1].length;
    let i = start;
    const attrs = [];
    while (i < html.length && html[i] !== '>') {
      while (/\s|\//.test(html[i] ?? '')) i++;
      if (html[i] === '>' || i >= html.length) break;
      let name = '';
      while (i < html.length && !/[\s=>]/.test(html[i])) name += html[i++];
      if (html[i] === '=') {
        i++;
        const q = html[i];
        if (q === '"' || q === "'") {
          const end = html.indexOf(q, i + 1);
          i = end === -1 ? html.length : end + 1;
        } else {
          while (i < html.length && !/[\s>]/.test(html[i])) i++;
        }
      }
      if (name) attrs.push(name.toLowerCase());
    }
    const evil = attrs.filter((a) => /^on[a-z]+$/.test(a));
    if (evil.length) problems.push(`<${m[1]}> has event-handler attribute(s): ${evil.join(', ')}`);
    tagRe.lastIndex = Math.max(tagRe.lastIndex, i + 1);
  }
  return problems;
}

const BUILDERS = [
  ['frontend buildContractHTML (Ontario/default)', (o) => fe.buildContractHTML(hostileQuote('Toronto', o), services, materials)],
  ['frontend buildBCContractHTML', (o) => fe.buildBCContractHTML(hostileQuote('Vancouver - Mainland', o), services, materials)],
  ['frontend buildAlbertaContractHTML', (o) => fe.buildAlbertaContractHTML(hostileQuote('Calgary', o), services, materials)],
  ['frontend buildPrivateContractHTML', (o) => fe.buildPrivateContractHTML(hostileQuote('Toronto', o), services, materials)],
  ['frontend buildAddOnContractHTML', (o) => fe.buildAddOnContractHTML(hostileQuote('Toronto', o), services, materials)],
  ['backend buildContractHTML (Ontario/default)', (o) => be.buildContractHTML(hostileQuote('Toronto', o), services, materials)],
  ['backend buildBCContractHTML', (o) => be.buildBCContractHTML(hostileQuote('Vancouver - Mainland', o), services, materials)],
  ['backend buildAlbertaContractHTML', (o) => be.buildAlbertaContractHTML(hostileQuote('Calgary', o), services, materials)],
  ['backend buildPrivateContractHTML', (o) => be.buildPrivateContractHTML(hostileQuote('Toronto', o), services, materials)],
  ['backend buildAddOnContractHTML', (o) => be.buildAddOnContractHTML(hostileQuote('Toronto', o), services, materials)],
  ['backend buildQuebecContractHTML', (o) => buildQuebecContractHTML(hostileQuote('Montreal', o), services, materials)],
  ['backend buildContractHTMLForQuote (dispatcher)', (o) => be.buildContractHTMLForQuote(hostileQuote('Toronto', o), services, materials)],
];

describe('S4/S20 contract builders: harness sanity', () => {
  it('the injection detector flags known-bad and passes known-good HTML', () => {
    expect(findInjection(`<img src='${ATTR_BREAK_SQ}'>`)).not.toEqual([]);
    expect(findInjection(`<div>${SCRIPT}</div>`)).not.toEqual([]);
    expect(findInjection(`<img src='x&#39; onerror=&#39;alert(1)' alt="a > b">`)).toEqual([]);
    expect(findInjection('<div>&lt;script&gt;alert(1)&lt;/script&gt;</div>')).toEqual([]);
  });

  it('there is a test row for every exported contract builder', () => {
    const exported = [
      ...Object.keys(fe).filter((k) => /^build.*HTML/.test(k)).map((k) => `frontend ${k}`),
      ...Object.keys(be).filter((k) => /^build.*HTML/.test(k)).map((k) => `backend ${k}`),
      'backend buildQuebecContractHTML',
    ];
    const covered = BUILDERS.map(([label]) => label.split(' (')[0]);
    expect(exported.filter((e) => !covered.includes(e))).toEqual([]);
  });

  it.each(BUILDERS)('%s renders with the synthetic quote and includes the hostile values', (_label, build) => {
    const html = build();
    expect(typeof html).toBe('string');
    expect(html.length).toBeGreaterThan(500);
    expect(html).toContain('Test ');
  });
});

// One hostile field at a time, so each failure names the vector.
const benign = { customer_name: 'Plain Person', customer_printed_name: 'Plain Person', customer_address: '1 Test St', customer_signature: 'data:image/png;base64,AAAA' };

describe('S4/S20 contract builders: no executable injection from quote fields', () => {
  it.each(BUILDERS)('%s: benign quote produces no findings (detector has no false positives here)', (_label, build) => {
    expect(findInjection(build(benign)).join('; ')).toBe('');
  });

  // quebecContract.ts already runs customer fields through esc() — good practice confirmed.
  const NAME_ALREADY_ESCAPED = ['backend buildQuebecContractHTML'];
  for (const [label, build] of BUILDERS) {
    const nameSafe = NAME_ALREADY_ESCAPED.includes(label);
    // When fixed, change it.fails to it
    (nameSafe ? it : it.fails)(`${nameSafe ? '' : 'KNOWN BUG S4: '}${label} escapes customer_name (no live <script>)`, () => {
      expect(findInjection(build({ ...benign, customer_name: `Test ${SCRIPT} Person` })).join('; ')).toBe('');
    });
    // When fixed, change it.fails to it
    it.fails(`KNOWN BUG S20: ${label} escapes customer_signature (no attribute breakout / onerror)`, () => {
      expect(findInjection(build({ ...benign, customer_signature: `${ATTR_BREAK_SQ}${ATTR_BREAK_DQ}` })).join('; ')).toBe('');
    });
  }
});
