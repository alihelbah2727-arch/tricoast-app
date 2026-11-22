// Shared Home Depot Canada unit-price lookup used by lookupHomeDepotUnitPrice
// and saveRoughMaterials (server-side price backfill).
// Direct homedepot.ca scraping is blocked by Akamai (403); we attempt it first
// for speed, then fall back to an LLM web search that reads homedepot.ca.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

export function parsePrice(text) {
  if (text == null) return null;
  const t = String(text);
  // Match against the ORIGINAL text, not a stripped copy: stripping every
  // non-numeric char first merges the two ends of a price range
  // ("$10.00 - $20.00" -> "10.0020.00" -> 10.002) so the parser returns the
  // wrong number. Matching in place stops the first number at the separator.
  const m = t.match(/(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+\.\d+|\d+)/);
  if (!m) return null;
  const num = parseFloat(m[1].replace(/,/g, ''));
  return isNaN(num) ? null : num;
}

export function coercePrice(value) {
  if (typeof value === 'number' && isFinite(value)) return value;
  if (value == null || value === '') return null;
  const n = parsePrice(value);
  return n;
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

const PRICE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function normalizeCacheKey(query) {
  return String(query || '').trim().toUpperCase();
}

export async function lookupPrice(base44, query, { timeoutMs = 45000, useCache = true } = {}) {
  if (!query) return { sku: '', product_name: null, price: null, unit_price: null, product_url: null, not_found: true };

  const key = normalizeCacheKey(query);

  // Cache read — skip the slow live lookup when we have a fresh cached price.
  if (useCache) {
    try {
      const cached = await base44.asServiceRole.entities.MaterialPriceCache.filter({ sku: key });
      const entry = cached && cached[0];
      if (entry && Number(entry.unit_price) > 0 && entry.fetched_at) {
        const age = Date.now() - new Date(entry.fetched_at).getTime();
        if (age < PRICE_CACHE_TTL_MS) {
          return {
            sku: key,
            product_name: entry.product_name || null,
            price: `$${Number(entry.unit_price).toFixed(2)}`,
            unit_price: Number(entry.unit_price),
            product_url: entry.product_url || null,
            not_found: false,
            cached: true,
          };
        }
      }
    } catch { /* cache miss is non-fatal */ }
  }

  const runWithTimeout = async () => {
    // 1. Try a direct scrape (fast, usually blocked).
    try {
      // Inline minimal scrape (cheerio not available in shared without import).
      const cheerio = await import('npm:cheerio@1.0.0-rc.12');
      const searchHtml = await fetchHtml(`https://www.homedepot.ca/s/${encodeURIComponent(query)}`);
      const $ = cheerio.load(searchHtml);
      let productLink = $('a[data-content-id="product"]').first();
      if (!productLink.length) productLink = $('a[href*="/product/"]').first();
      if (productLink.length && productLink.attr('href')) {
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
        if (product_name || unit_price != null) {
          return { sku: query, product_name, price: priceText || null, unit_price, product_url: productUrl, not_found: !product_name && unit_price == null };
        }
      }
    } catch (e) {
      console.log(`Direct scrape failed (${e.message}); falling back to LLM web search.`);
    }

    // 2. Fallback to LLM web search. Try the fast model first; if it fails to
    //    find a price, retry once with the more capable web-search model.
    const runLLM = async (model) => {
      const prompt =
        `Search the Home Depot Canada website (homedepot.ca) for a product matching this SKU or product description: "${query}". ` +
        `What is its current selling price in Canadian dollars (before tax)? ` +
        `Return the unit price as a number (e.g. 35.44), the exact product name, and the homedepot.ca product URL. ` +
        `If no matching product is found on homedepot.ca, set found=false and leave unit_price null. ` +
        `Do not return prices from Home Depot US (homedepot.com) or other retailers.`;
      const res = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt,
        add_context_from_internet: true,
        model,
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
      console.log(`LLM price lookup [${model}]:`, data?.product_name, data?.unit_price);
      const found = !!data?.found;
      const unit_price = typeof data?.unit_price === 'number' ? data.unit_price : parsePrice(data?.unit_price);
      return {
        sku: query,
        product_name: data?.product_name || null,
        price: found && unit_price != null ? `$${unit_price.toFixed(2)}` : null,
        unit_price: found ? (unit_price ?? null) : null,
        product_url: data?.product_url || null,
        not_found: !found,
      };
    };

    let out = await runLLM('gemini_3_flash');
    if (out.not_found || out.unit_price == null) {
      console.log('Flash lookup did not find a price; retrying with gemini_3_1_pro.');
      const retry = await runLLM('gemini_3_1_pro');
      if (!retry.not_found && retry.unit_price != null) out = retry;
    }
    return out;
  };

  // Guard against a single lookup hanging forever.
  const result = await Promise.race([
    runWithTimeout(),
    new Promise((resolve) => setTimeout(() => resolve({ sku: query, product_name: null, price: null, unit_price: null, product_url: null, not_found: true }), timeoutMs)),
  ]);

  // Cache write — store successful lookups so re-runs and similar jobs skip the slow part.
  if (useCache && result && Number(result.unit_price) > 0) {
    try {
      const existing = await base44.asServiceRole.entities.MaterialPriceCache.filter({ sku: key });
      const payload = {
        sku: key,
        product_name: result.product_name || '',
        unit_price: Number(result.unit_price),
        product_url: result.product_url || '',
        fetched_at: new Date().toISOString(),
      };
      if (existing && existing[0]) {
        await base44.asServiceRole.entities.MaterialPriceCache.update(existing[0].id, payload);
      } else {
        await base44.asServiceRole.entities.MaterialPriceCache.create(payload);
      }
    } catch { /* cache write is best-effort */ }
  }

  return result;
}