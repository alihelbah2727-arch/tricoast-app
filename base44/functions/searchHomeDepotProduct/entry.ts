import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import * as cheerio from 'npm:cheerio@1.0.0-rc.12';
import { normalizeProvince } from '../../shared/provinceRegion.ts';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const MAX_RESULTS = 8;

function parsePrice(text) {
  if (text == null) return null;
  const m = String(text).match(/(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})/);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, ''));
  return isNaN(n) ? null : n;
}

/** Read an in-stock / out-of-stock signal from any text about the product. */
function parseAvailability(text) {
  const t = String(text || '').toLowerCase();
  if (!t) return 'unknown';
  const c = t.replace(/[\s_-]+/g, '');
  if (/outofstock|soldout|notavailable|unavailable|nolongeravailable|notsold|discontinued|backordered/.test(c)) return 'out_of_stock';
  if (/instock|addtocart|pickuptoday|shiptohome|lowstock|only\d+left|\d+available|specialorder|availableforpickup|availablefordelivery|arrivestoday/.test(c)) return 'in_stock';
  return 'unknown';
}

/** The SKU on homedepot.ca is the trailing product id of the product URL. */
function skuFromUrl(url) {
  const m = String(url || '').match(/\/(\d{6,})(?:[/?#]|$)/);
  return m ? m[1] : '';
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
        availability: parseAvailability(card.text()),
        product_url: href.startsWith('http') ? href : `https://www.homedepot.ca${href}`,
      });
    });
    return results;
  } catch (e) {
    console.log(`Home Depot direct search failed (${e.message}); using web search.`);
    return [];
  }
}

/** Web-search lookup for Home Depot Canada products, scoped to the consultant's region. */
async function webSearch(base44, query: string, region = '') {
  const regionNote = region
    ? `The consultant works in ${region}, Canada — only return products that are sold and available for pickup or delivery in ${region} stores, ` +
      `and report stock status as it stands for a ${region} store. `
    : '';
  const prompt =
    `Search the Home Depot Canada website (homedepot.ca) for products matching: "${query}". ` +
    regionNote +
    `Return up to ${MAX_RESULTS} real products sold on homedepot.ca that match the search, most relevant first. ` +
    `For each product give the exact product name as shown on homedepot.ca, its SKU / model number, ` +
    `its current selling price in Canadian dollars (number only, no currency symbol, before tax), ` +
    `a one-sentence description, and the full homedepot.ca product URL. ` +
    `Also report the product's current stock status on homedepot.ca as exactly one of ` +
    `"In stock", "Out of stock" or "Unknown" — use "Unknown" only when the page does not show it. ` +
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
              stock_status: { type: 'string', enum: ['In stock', 'Out of stock', 'Unknown'] },
              product_url: { type: 'string' },
            },
            required: ['name', 'stock_status'],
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
    .map((p) => {
      // Only keep Canadian store links; the SKU is the trailing product id on a
      // homedepot.ca URL, so derive it whenever the lookup omits one.
      const url = /homedepot\.ca/i.test(p.product_url || '') ? p.product_url : '';
      const sku = p.sku ? String(p.sku).trim() : skuFromUrl(url || p.product_url || '');
      return {
        name: p.name.trim(),
        sku,
        unit_price: typeof p.unit_price === 'number' ? p.unit_price : parsePrice(p.unit_price),
        description: p.description || '',
        availability: parseAvailability(p.stock_status),
        product_url: url,
      };
    });
}

/** Ask the product pages themselves when a returned product's stock state came
 *  back empty. Runs only when at least one result is unknown. */
async function fillUnknownStock(base44, results: any[], region = '') {
  const unknown = results.filter((r) => r.availability === 'unknown' && r.product_url);
  if (!unknown.length) return results;
  try {
    const regionNote = region
      ? `Judge availability for a store in ${region}, Canada — pickup in ${region} or delivery to ${region} counts as in stock. `
      : '';
    const prompt =
      `Check the current stock status on each of these Home Depot Canada product pages and report it per URL as exactly ` +
      `one of "In stock", "Out of stock" or "Unknown". ` + regionNote +
      `Judge only from the live product page: "In stock" when it can be ` +
      `added to cart, picked up or shipped; "Out of stock" when the page says out of stock, sold out or not available.\n` +
      unknown.map((r, i) => `${i + 1}. ${r.name} — ${r.product_url}`).join('\n');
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
              properties: { url: { type: 'string' }, stock_status: { type: 'string' } },
              required: ['url', 'stock_status'],
            },
          },
        },
        required: ['products'],
      },
    });
    const data = res?.data ?? res;
    const answers = Array.isArray(data?.products) ? data.products : [];
    const byUrl = new Map();
    answers.forEach((a) => { if (a?.url) byUrl.set(String(a.url).trim(), parseAvailability(a.stock_status)); });
    return results.map((r) => {
      if (r.availability !== 'unknown') return r;
      const found = byUrl.get(String(r.product_url).trim());
      return found && found !== 'unknown' ? { ...r, availability: found } : r;
    });
  } catch (e) {
    console.log(`Stock refinement failed: ${e.message}`);
    return results;
  }
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const query = String(body.query || body.productName || '').trim();
    if (!query) return Response.json({ error: 'query is required' }, { status: 400 });

    // The consultant's own profile region decides which Home Depot region the
    // search checks. A region sent by the client is only a fallback for a profile
    // that has none, so a caller can never search on someone else's region.
    const region = normalizeProvince(user.region) || normalizeProvince(body.region);

    let results = await scrapeSearch(query);
    let source = 'homedepot.ca';
    if (!results.length) {
      results = await webSearch(base44, query, region);
      source = 'web';
    }

    results = await fillUnknownStock(base44, results, region);

    return Response.json({ success: true, source, query, region, results, product: results[0] || null });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}