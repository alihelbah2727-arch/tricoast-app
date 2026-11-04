import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import * as cheerio from 'npm:cheerio@1.0.0-rc.12';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const MAX_RESULTS = 8;

function parsePrice(text) {
  if (text == null) return null;
  const m = String(text).match(/(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})/);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, ''));
  return isNaN(n) ? null : n;
}

/** Read the live homedepot.ca search results page. Akamai often blocks this, so
 *  an empty array simply means "fall back to the web-search lookup". */
async function scrapeSearch(query: string) {
  try {
    const res = await fetch(`https://www.homedepot.ca/s/${encodeURIComponent(query)}`, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-CA,en;q=0.9' },
      signal: AbortSignal.timeout(15000),
      redirect: 'follow',
    });
    if (!res.ok) return [];
    const $ = cheerio.load(await res.text());
    const results = [];
    const seen = new Set();
    $('a[href*="/product/"]').each((_i, el) => {
      if (results.length >= MAX_RESULTS) return;
      const href = $(el).attr('href') || '';
      if (!href || seen.has(href)) return;
      const card = $(el).closest('div, li, article');
      const name = ($(el).attr('aria-label') || $(el).text() || '').replace(/\s+/g, ' ').trim();
      if (!name || name.length < 4) return;
      seen.add(href);
      const skuMatch = href.match(/\/(\d{6,})\b/);
      results.push({
        name,
        sku: skuMatch ? skuMatch[1] : '',
        unit_price: parsePrice(card.text()),
        product_url: href.startsWith('http') ? href : `https://www.homedepot.ca${href}`,
      });
    });
    return results;
  } catch (e) {
    console.log(`Home Depot direct search failed (${e.message}); using web search.`);
    return [];
  }
}

/** Web-search lookup for Home Depot Canada products. */
async function webSearch(base44, query: string, store: string) {
  const storeRule = store
    ? `Only include products that Home Depot Canada lists as available at this specific store: ${store}. ` +
      `Each product must be in stock or available to order / pick up at that store — if Home Depot does not list it for that store, leave it out. `
    : '';
  const prompt =
    `Search the Home Depot Canada website (homedepot.ca) for products matching: "${query}". ` +
    storeRule +
    `Return up to ${MAX_RESULTS} real products sold on homedepot.ca that match the search, most relevant first. ` +
    `For each product give the exact product name as shown on homedepot.ca, its SKU / model number, ` +
    `its current selling price in Canadian dollars (number only, no currency symbol, before tax), ` +
    `a one-sentence description, and the full homedepot.ca product URL. ` +
    `Only return products from homedepot.ca — never Home Depot US (homedepot.com) or other retailers. ` +
    `If nothing matches, return an empty products list.`;
  const res = await base44.integrations.Core.InvokeLLM({
    prompt,
    add_context_from_internet: true,
    response_json_schema: {
      type: 'object',
      properties: {
        products: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              sku: { type: 'string' },
              unit_price: { type: 'number' },
              description: { type: 'string' },
              product_url: { type: 'string' },
            },
            required: ['name'],
          },
        },
      },
      required: ['products'],
    },
  });
  const data = res?.data ?? res;
  const products = Array.isArray(data?.products) ? data.products : [];
  return products
    .filter((p) => p && typeof p.name === 'string' && p.name.trim())
    .slice(0, MAX_RESULTS)
    .map((p) => ({
      name: p.name.trim(),
      sku: p.sku ? String(p.sku).trim() : '',
      unit_price: typeof p.unit_price === 'number' ? p.unit_price : parsePrice(p.unit_price),
      description: p.description || '',
      product_url: p.product_url || '',
    }));
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const query = String(body.query || body.productName || '').trim();
    if (!query) return Response.json({ error: 'query is required' }, { status: 400 });

    const store = String(body.store || '').trim();
    // A store-scoped search can only come from the store-aware lookup: the
    // generic page scrape returns products with no store availability at all.
    let results = store ? [] : await scrapeSearch(query);
    let source = store ? 'web' : 'homedepot.ca';
    if (!results.length) {
      results = await webSearch(base44, query, store);
      source = 'web';
    }

    return Response.json({ success: true, source, query, store, results, product: results[0] || null });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}