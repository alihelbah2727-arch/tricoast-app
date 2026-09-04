import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import * as cheerio from 'npm:cheerio@1.0.0-rc.12';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Finds the current Home Depot Canada unit price for a generated SKU.
// First attempts a direct homedepot.ca scrape; if the site blocks the request
// (Akamai 403), falls back to an LLM web search that reads homedepot.ca listings.
function parsePrice(text) {
  if (text == null) return null;
  const t = String(text);
  const m = t.replace(/[^0-9.,]/g, '').match(/(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+\.\d+|\d+)/);
  if (!m) return null;
  const num = parseFloat(m[1].replace(/,/g, ''));
  return isNaN(num) ? null : num;
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': UA,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-CA,en;q=0.9',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'none',
      'Sec-Fetch-User': '?1',
      'Upgrade-Insecure-Requests': '1',
      'Referer': 'https://www.homedepot.ca/',
    },
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  return res.text();
}

async function tryScrape(query) {
  const searchHtml = await fetchHtml(`https://www.homedepot.ca/s/${encodeURIComponent(query)}`);
  const $ = cheerio.load(searchHtml);
  let productLink = $('a[data-content-id="product"]').first();
  if (!productLink.length) productLink = $('a[href*="/product/"]').first();
  if (!productLink.length || !productLink.attr('href')) return null;

  const productUrl = 'https://www.homedepot.ca' + productLink.attr('href');
  const productHtml = await fetchHtml(productUrl);
  const $$ = cheerio.load(productHtml);

  const product_name = $$('h1[data-testid="product-title"]').first().text().trim() || $$('h1').first().text().trim();
  let priceText = $$('[data-testid="product-price"]').first().text().trim()
    || $$('.price').first().text().trim()
    || $$('[itemprop="price"]').attr('content')
    || '';
  if (!priceText) {
    $$('script[type="application/ld+json"]').each((i, el) => {
      if (priceText) return;
      try {
        const json = JSON.parse($$(el).contents().text());
        const arr = Array.isArray(json) ? json : [json];
        for (const obj of arr) {
          const p = obj?.offers?.price || obj?.offers?.[0]?.price || obj?.price;
          if (p) { priceText = String(p); return; }
        }
      } catch { /* ignore */ }
    });
  }
  const unit_price = parsePrice(priceText);
  if (!product_name && unit_price == null) return null;
  return { sku: query, product_name, price: priceText || null, unit_price, product_url: productUrl };
}

async function tryLLMSearch(base44, query) {
  const prompt =
    `Find the current price (in Canadian dollars, before tax) of the Home Depot Canada (homedepot.ca) product matching this SKU or product description: "${query}". ` +
    `Search homedepot.ca. Return the unit price, product name, and the homedepot.ca product URL. ` +
    `If you cannot find a matching product on homedepot.ca, set found=false and leave unit_price null.`;
  const res = await base44.asServiceRole.integrations.Core.InvokeLLM({
    prompt,
    add_context_from_internet: true,
    model: 'gemini_3_flash',
    response_json_schema: {
      type: 'object',
      properties: {
        found: { type: 'boolean' },
        product_name: { type: 'string' },
        unit_price: { type: 'number' },
        product_url: { type: 'string' },
      },
      required: ['found'],
    },
  });
  const data = res?.data ?? res;
  console.log('LLM price lookup:', data?.product_name, data?.unit_price);
  const found = !!data?.found;
  const unit_price = typeof data?.unit_price === 'number' ? data.unit_price : parsePrice(data?.unit_price);
  return {
    sku: query,
    product_name: data?.product_name || null,
    price: unit_price != null ? `$${unit_price.toFixed(2)}` : null,
    unit_price: found ? (unit_price ?? null) : null,
    product_url: data?.product_url || null,
  };
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { sku, productName } = await req.json();
    const query = (sku || productName || '').trim();
    if (!query) return Response.json({ error: 'sku or productName is required' }, { status: 400 });

    // 1. Try a direct scrape of homedepot.ca
    let result = null;
    let method = null;
    try {
      result = await tryScrape(query);
      method = 'scrape';
    } catch (e) {
      console.log(`Direct scrape failed (${e.message}); falling back to LLM web search.`);
    }

    // 2. Fallback to LLM web search if scraping was blocked
    if (!result) {
      result = await tryLLMSearch(base44, query);
      method = 'web_search';
    }

    return Response.json({
      success: true,
      method,
      sku: result.sku || query,
      product_name: result.product_name || null,
      price: result.price || null,
      unit_price: result.unit_price ?? null,
      product_url: result.product_url || null,
      not_found: !result.product_name && result.unit_price == null,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}