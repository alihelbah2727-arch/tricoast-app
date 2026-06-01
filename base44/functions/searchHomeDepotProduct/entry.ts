import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import * as cheerio from 'npm:cheerio@1.0.0-rc.12';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const user = await base44.auth.me();
        if (!user) {
            return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { productName } = await req.json();
        if (!productName) {
            return Response.json({ error: 'Product name is required' }, { status: 400 });
        }

        // Search Home Depot Canada website
        const searchUrl = `https://www.homedepot.ca/s/${encodeURIComponent(productName)}`;
        
        const searchResponse = await fetch(searchUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            }
        });

        if (!searchResponse.ok) {
            return Response.json({ error: 'Failed to search Home Depot' }, { status: 500 });
        }

        const searchHtml = await searchResponse.text();
        const $ = cheerio.load(searchHtml);

        // Find first product result
        const productLink = $('a[data-content-id="product"]').first();
        if (!productLink.length) {
            return Response.json({ error: 'No products found' }, { status: 404 });
        }

        const productUrl = 'https://www.homedepot.ca' + productLink.attr('href');
        
        // Fetch product detail page
        const productResponse = await fetch(productUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            }
        });

        if (!productResponse.ok) {
            return Response.json({ error: 'Failed to load product page' }, { status: 500 });
        }

        const productHtml = await productResponse.text();
        const $$ = cheerio.load(productHtml);

        // Extract product details
        const product_name = $$('h1[data-testid="product-title"]').first().text().trim() || 
                            $$('h1').first().text().trim();
        
        const price = $$('[data-testid="product-price"]').first().text().trim() ||
                     $$('.price').first().text().trim();
        
        const image_url = $$('img[data-testid="product-primary-image"]').attr('src') ||
                         $$('img.product-image').attr('src') ||
                         $$('img[alt*="product"]').first().attr('src');
        
        const description = $$('div[data-testid="product-description"]').first().text().trim() ||
                           $$('.product-description').first().text().trim() ||
                           $$('meta[name="description"]').attr('content');
        
        const sku = $$('span[itemprop="productID"]').text().trim() ||
                   $$('.model-number').text().replace(/Model|SKU|#/gi, '').trim();

        if (!product_name) {
            return Response.json({ error: 'Could not extract product details' }, { status: 404 });
        }

        return Response.json({
            success: true,
            product: {
                product_name,
                sku: sku || null,
                description: description || null,
                price: price || null,
                image_url: image_url || null,
                product_url: productUrl
            }
        });
    } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
    }
});