// Synthetic fixtures + HTML scrapers shared by the tests/findings/*.test.js files.
// Synthetic data only — no real customers.

export const testQuote = (over = {}) => ({
  id: 'q-test-1',
  quote_number: 'TC-TEST-1',
  customer_name: 'Test Customer',
  customer_address: '1 Test Street',
  customer_email: 'test.customer@example.com',
  sales_rep_name: 'Test Rep',
  region: 'Ontario',
  renovation_type: '3PC Bathroom',
  subtotal: 10000,
  tax_rate: 13,
  tax_amount: 1300,
  total: 11300,
  ...over,
});

export const testService = (over = {}) => ({
  line_item_name: 'Test Demolition',
  service_type: 'Demolition',
  category: 'Demolition',
  unit_price: 10000,
  total_price: 10000,
  quantity: 1,
  is_optional: false,
  ...over,
});

export const testMaterial = (over = {}) => ({
  material: 'Test Tile',
  sku: 'TEST-SKU-1',
  unit_price: 0,
  material_allowance: 0,
  quantity: 1,
  is_optional: false,
  ...over,
});

// "$4,000.02" / "4,000.02" / "4 000,02 $" -> 4000.02
export const parseMoney = (s) => {
  if (s == null) return null;
  const str = String(s).replace(/ | /g, ' ').trim();
  if (/,\d{2}\s*\$?$/.test(str)) return Number(str.replace(/[^\d,-]/g, '').replace(',', '.'));
  return Number(str.replace(/[^\d.-]/g, ''));
};

export const htmlTitle = (html) => (html.match(/<title>([^<]*)<\/title>/) || [])[1];

// Standard (Ontario / HD) contract: SUB TOTAL, tax line, TOTAL, and the 40/40/20 row.
export function scrapeStandardContract(html) {
  const head = html.match(/SUB TOTAL ([^<]+)<br>([^ ]+) ([^<]+)<\/span><br><br><strong style="font-size:16px;">TOTAL ([^<]+)<\/strong>/);
  const pay = html.match(/Payment #3 – 20%<\/th><th class='right'>TOTAL PAYABLE<\/th><\/tr>\s*<tr><td>([^<]+)<\/td><td>([^<]+)<\/td><td>([^<]+)<\/td><td>([^<]+)<\/td>/);
  return {
    subtotal: head ? parseMoney(head[1]) : null,
    taxLabel: head ? head[2] : null,
    tax: head ? parseMoney(head[3]) : null,
    total: head ? parseMoney(head[4]) : null,
    payments: pay ? [parseMoney(pay[1]), parseMoney(pay[2]), parseMoney(pay[3])] : null,
    totalPayable: pay ? parseMoney(pay[4]) : null,
  };
}

// Alberta contract: the three "Paid upon ..." boxes.
export function scrapeAlbertaPayments(html) {
  const pick = (label) => {
    const m = html.match(new RegExp(label + '</div>\\s*<div style="font-size:12px;font-weight:600;">([^<]+)</div>'));
    return m ? parseMoney(m[1]) : null;
  };
  return [pick('Paid upon signing'), pick('Paid upon delivery'), pick('Paid upon completion')];
}

// Quebec contract: the three payment cells.
export function scrapeQuebecPayments(html) {
  const pick = (label) => {
    const m = html.match(new RegExp(label + '</div><strong>([^<]+)</strong>'));
    return m ? parseMoney(m[1]) : null;
  };
  return [pick('Paiement du dépôt'), pick("Paiement durant l'installation"), pick('Paiement à la fin des travaux')];
}

export const round2 = (n) => Math.round(n * 100) / 100;
