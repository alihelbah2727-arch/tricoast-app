/**
 * Findings covered: M4 (contract template router), M9 (browser vs server copies
 * of the contract builders).
 *
 * Plain English: the contract a customer signs is chosen by region. The router
 * only treats the literal regions "Calgary" and "Edmonton" as Alberta, so a
 * quote whose region is "Alberta" or "Red Deer" (both offered in the region
 * dropdown) gets the Ontario-style Home Depot contract with an "HST" tax line
 * instead of the Alberta prepaid-contractor contract with GST. There are two
 * copies of the builders: src/lib/contractUtils.js (+ tileInstallContract,
 * quebecContract) used by the browser, and base44/shared/contractBuilders.ts
 * used by the server for the signed-contract email. The server copy says it is
 * "intentionally identical", but its router has no Tile Install branch (tile
 * jobs get the 40/40/20 Tri Coast contract instead of the Cera Stone 100%
 * contract) and its non-AFS add-on contract prints the tax-included total on
 * the first line where the browser prints the line price. Agreement between
 * the two copies is unambiguous (KNOWN BUG); which payment schedule a tile job
 * should have is an owner decision (CURRENT BEHAVIOUR).
 */
import { describe, it, expect, test } from 'vitest';
import { buildContractHtmlForQuote } from '@/lib/buildContractHtmlForQuote';
import { isBC as isBCBrowser, buildContractHTML as buildStdBrowser } from '@/lib/contractUtils';
import { isQuebec as isQuebecBrowser } from '@/lib/quebecContract';
import { isTileInstall } from '@/lib/tileInstallContract';
import {
  buildContractHTMLForQuote as buildServer,
  isBC as isBCServer,
  buildAlbertaContractHTML as buildAlbertaServer,
  buildBCContractHTML as buildBCServer,
} from '../../base44/shared/contractBuilders.ts';
import { isQuebec as isQuebecServer, buildQuebecContractHTML as buildQuebecServer } from '../../base44/shared/quebecContract.ts';
import { buildContractHtml as buildSoldDocContract } from '../../base44/shared/soldQuoteDocuments.ts';
import { buildAlbertaContractHTML as buildAlbertaBrowser, buildBCContractHTML as buildBCBrowser } from '@/lib/contractUtils';
import { buildQuebecContractHTML as buildQuebecBrowser } from '@/lib/quebecContract';
import { CANADIAN_REGIONS } from '@/lib/quoteBuilderConstants';
import {
  testQuote, testService, testMaterial, htmlTitle, scrapeStandardContract,
  scrapeAlbertaPayments, scrapeQuebecPayments, parseMoney,
} from './fixtures.js';

const ALBERTA_TITLE = 'Alberta — Home Services Proposal and Agreement';
const STANDARD_TITLE = 'Home Services Proposal and Agreement';
const BC_TITLE = 'British Columbia — Installation Services Proposal and Agreement';
const QUEBEC_TITLE = "Proposition et entente d'installation";
const TILE_TITLE = 'Tile Installation — Proposal and Agreement';

const browserTitle = (q) => htmlTitle(buildContractHtmlForQuote(q, [testService()], [testMaterial()]).html);
const serverTitle = (q) => htmlTitle(buildServer(q, [testService()], [testMaterial()]));

const scrapeBC = (html) => {
  const cell = (label) => {
    const m = html.match(new RegExp(label.replace(/[()]/g, '\\$&') + '</td><td>([^<]+)</td>'));
    return m ? parseMoney(m[1]) : null;
  };
  return {
    payments: [cell('INITIAL PAYMENT (AT SIGNING)'), cell('PAYMENT AT JOB START'), cell('PAYMENT UPON COMPLETION')],
    gst: cell('<td class="lbl">GST'),
  };
};

describe('M4 Alberta routing', () => {
  it('Calgary and Edmonton route to the Alberta contract in both copies (passing check)', () => {
    ['Calgary', 'Edmonton'].forEach((region) => {
      expect(browserTitle(testQuote({ region, tax_rate: 5 }))).toBe(ALBERTA_TITLE);
      expect(serverTitle(testQuote({ region, tax_rate: 5 }))).toBe(ALBERTA_TITLE);
    });
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M4: region "Alberta" routes to the Alberta contract (browser)', () => {
    expect(browserTitle(testQuote({ region: 'Alberta', tax_rate: 5 }))).toBe(ALBERTA_TITLE);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M4: region "Red Deer" routes to the Alberta contract (browser)', () => {
    expect(browserTitle(testQuote({ region: 'Red Deer', tax_rate: 5 }))).toBe(ALBERTA_TITLE);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M4: region "Alberta" / "Red Deer" route to the Alberta contract (server)', () => {
    expect(serverTitle(testQuote({ region: 'Alberta', tax_rate: 5 }))).toBe(ALBERTA_TITLE);
    expect(serverTitle(testQuote({ region: 'Red Deer', tax_rate: 5 }))).toBe(ALBERTA_TITLE);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M4: an Alberta-region contract never prints an "HST" tax line', () => {
    ['Alberta', 'Red Deer'].forEach((region) => {
      const html = buildContractHtmlForQuote(testQuote({ region, tax_rate: 5, tax_amount: 500, total: 10500 }), [testService()], [testMaterial()]).html;
      expect(scrapeStandardContract(html).taxLabel).not.toBe('HST');
    });
  });

  it('pins what Alberta / Red Deer get today: the standard contract with an HST line', () => {
    ['Alberta', 'Red Deer'].forEach((region) => {
      const q = testQuote({ region, tax_rate: 5, tax_amount: 500, total: 10500 });
      const html = buildContractHtmlForQuote(q, [testService()], [testMaterial()]).html;
      expect(htmlTitle(html)).toBe(STANDARD_TITLE);
      expect(scrapeStandardContract(html)).toMatchObject({ taxLabel: 'HST', subtotal: 10000, tax: 500, total: 10500 });
      expect(serverTitle(q)).toBe(STANDARD_TITLE);
    });
  });
});

describe('M4 routing for the other regions (passing checks)', () => {
  it('every BC sub-region routes to the BC contract in both copies', () => {
    ['British Columbia', 'Vancouver - Mainland', 'Victoria', 'Kelowna'].forEach((region) => {
      expect(browserTitle(testQuote({ region }))).toBe(BC_TITLE);
      expect(serverTitle(testQuote({ region }))).toBe(BC_TITLE);
    });
  });

  it('every Quebec spelling routes to the French Quebec contract in both copies', () => {
    ['Quebec', 'Montreal', 'Quebec City', 'Québec', 'QC'].forEach((region) => {
      expect(browserTitle(testQuote({ region }))).toBe(QUEBEC_TITLE);
      expect(serverTitle(testQuote({ region }))).toBe(QUEBEC_TITLE);
    });
  });

  it('Ontario, GTA and Ottawa route to the standard contract', () => {
    ['Ontario', 'GTA', 'Ottawa'].forEach((region) => expect(browserTitle(testQuote({ region }))).toBe(STANDARD_TITLE));
  });

  it('region predicates agree between copies for every dropdown region', () => {
    CANADIAN_REGIONS.forEach((r) => {
      expect(isBCServer(r), r).toBe(isBCBrowser(r));
      expect(isQuebecServer(r), r).toBe(isQuebecBrowser(r));
    });
    expect(isBCBrowser(null)).toBe(false);
    expect(isQuebecBrowser('')).toBe(false);
  });

  it('private and add-on quotes take precedence over region in both copies', () => {
    expect(browserTitle(testQuote({ region: 'Calgary', is_private: true }))).toBe('Renovation Contract — TriCoast Renovations');
    expect(serverTitle(testQuote({ region: 'Calgary', is_private: true }))).toBe('Renovation Contract — TriCoast Renovations');
    expect(browserTitle(testQuote({ region: 'Quebec', parent_quote_id: 'parent-1' }))).toBe('Authorization for Change of Installation');
    expect(serverTitle(testQuote({ region: 'Quebec', parent_quote_id: 'parent-1' }))).toBe('Authorization for Change of Installation');
  });

  it('browser label distinguishes change orders from contracts', () => {
    expect(buildContractHtmlForQuote(testQuote(), [], []).label).toBe('Contract – TC-TEST-1');
    expect(buildContractHtmlForQuote(testQuote({ parent_quote_id: 'p' }), [], []).label).toBe('Change Order – TC-TEST-1');
  });
});

describe('M9 browser and server copies produce the same contract', () => {
  it('same template and same figures for a standard Ontario quote (passing check)', () => {
    const q = testQuote();
    const b = scrapeStandardContract(buildContractHtmlForQuote(q, [testService()], [testMaterial()]).html);
    const s = scrapeStandardContract(buildServer(q, [testService()], [testMaterial()]));
    expect(b).toEqual(s);
    expect(b).toMatchObject({ subtotal: 10000, taxLabel: 'HST', tax: 1300, total: 11300, payments: [4520, 4520, 2260], totalPayable: 11300 });
  });

  it('Alberta payment boxes agree between copies', () => {
    const q = testQuote({ region: 'Calgary', tax_rate: 5, tax_amount: 500, total: 10500 });
    expect(scrapeAlbertaPayments(buildAlbertaBrowser(q, [testService()], [testMaterial()]))).toEqual([4200, 4200, 2100]);
    expect(scrapeAlbertaPayments(buildAlbertaServer(q, [testService()], [testMaterial()]))).toEqual([4200, 4200, 2100]);
  });

  it('BC payments and GST agree between copies', () => {
    const q = testQuote({ region: 'British Columbia', tax_rate: 12, tax_amount: 1200, total: 11200 });
    const b = scrapeBC(buildBCBrowser(q, [testService()], [testMaterial()]));
    const s = scrapeBC(buildBCServer(q, [testService()], [testMaterial()]));
    expect(b).toEqual(s);
    expect(b.payments).toEqual([4480, 4480, 2240]);
    expect(b.gst).toBe(500);
  });

  it('Quebec payments agree between copies', () => {
    const q = testQuote({ region: 'Quebec', tax_rate: 14.975, tax_amount: 1497.5, total: 11497.5 });
    const b = scrapeQuebecPayments(buildQuebecBrowser(q, [testService()], [testMaterial()]));
    const s = scrapeQuebecPayments(buildQuebecServer(q, [testService()], [testMaterial()]));
    expect(b).toEqual(s);
    expect(b).toEqual([4599, 4599, 2299.5]);
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M9: a Tile Install quote gets the same contract template from browser and server', () => {
    const q = testQuote({ renovation_type: 'Tile Install' });
    expect(serverTitle(q)).toBe(browserTitle(q));
  });

  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M9: a non-AFS add-on contract prints the same first-line amount in both copies', () => {
    const q = testQuote({ parent_quote_id: 'parent-1' });
    const firstAmount = (html) => {
      const m = html.match(/vertical-align:top;" colspan="2">Test Demolition<\/td>\s*<td[^>]*>([^<]+)<\/td>/);
      return m ? parseMoney(m[1]) : null;
    };
    const b = firstAmount(buildContractHtmlForQuote(q, [testService()], []).html);
    const s = firstAmount(buildServer(q, [testService()], []));
    expect(b).toBe(10000); // browser: the line price
    expect(s).toBe(b); // server today: 11300, the tax-included total
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: what payment schedule does a Tile Install job have (100% at signing vs 40/40/20)?', () => {
  it('browser contract: Cera Stone tile contract, 100% due upon signing', () => {
    const q = testQuote({ renovation_type: 'Tile Install' });
    expect(isTileInstall(q)).toBe(true);
    const html = buildContractHtmlForQuote(q, [testService()], [testMaterial()]).html;
    expect(htmlTitle(html)).toBe(TILE_TITLE);
    expect(html).toContain('Due upon Signing — Payment (100%)');
  });

  it('browser: Tile Install wins over private / add-on / region routing', () => {
    ['Calgary', 'British Columbia', 'Quebec'].forEach((region) => {
      expect(browserTitle(testQuote({ region, renovation_type: 'Tile Install' }))).toBe(TILE_TITLE);
    });
    expect(browserTitle(testQuote({ is_private: true, renovation_type: 'Tile Install' }))).toBe(TILE_TITLE);
  });

  it('server signed-contract email: standard contract, 40/40/20', () => {
    const q = testQuote({ renovation_type: 'Tile Install' });
    const html = buildServer(q, [testService()], [testMaterial()]);
    expect(htmlTitle(html)).toBe(STANDARD_TITLE);
    expect(scrapeStandardContract(html).payments).toEqual([4520, 4520, 2260]);
  });

  it('server SharePoint sold-documents contract: one payment for the full value', () => {
    const html = buildSoldDocContract(testQuote({ renovation_type: 'Tile Install' }), [testService()], [testMaterial()]);
    expect(html).toContain('$11,300.00');
    expect(html).not.toContain('$4,520.00');
  });

  it('server SharePoint sold-documents contract for a normal job: 40/40/20', () => {
    const html = buildSoldDocContract(testQuote(), [testService()], [testMaterial()]);
    expect(html).toContain('$4,520.00');
    expect(html).toContain('$2,260.00');
  });

  it('standard builder called directly ignores Tile Install (callers must route)', () => {
    const html = buildStdBrowser(testQuote({ renovation_type: 'Tile Install' }), [testService()], [testMaterial()]);
    expect(scrapeStandardContract(html).payments).toEqual([4520, 4520, 2260]);
  });
});

test.todo('M4 needs harness: src/components/quote/ContractPDF.jsx and src/pages/SignContract.jsx route templates inline (isAlberta = Calgary/Edmonton only)');
test.todo('M9 needs harness: base44/functions/autoPopulatePayments/entry.ts gives Tile Install a single payment while the server contract prints 40/40/20');
