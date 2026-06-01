import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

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

        // Search for the product on Home Depot
        const searchQuery = `site:homedepot.com ${productName}`;
        const searchResults = await fetch(`https://www.googleapis.com/customsearch/v1?q=${encodeURIComponent(searchQuery)}&key=${Deno.env.get('GOOGLE_SEARCH_API_KEY')}&cx=${Deno.env.get('GOOGLE_SEARCH_CX')}`);
        const searchData = await searchResults.json();

        if (!searchData.items || searchData.items.length === 0) {
            return Response.json({ error: 'No Home Depot products found' }, { status: 404 });
        }

        // Get the first Home Depot product URL
        const productUrl = searchData.items[0].link;

        // Fetch the product page content
        const pageResponse = await fetch(`https://api.base44.com/v1/fetch-website?url=${encodeURIComponent(productUrl)}&formats=markdown`);
        const pageData = await pageResponse.json();

        // Use LLM to extract product details from the page
        const extractionResult = await base44.integrations.Core.InvokeLLM({
            prompt: `Extract the following information from this Home Depot product page content. Return ONLY a valid JSON object with these exact fields:
{
    "product_name": "full product name",
    "sku": "SKU number if found, otherwise null",
    "description": "brief product description (2-3 sentences)",
    "price": "price if found, otherwise null",
    "image_url": "direct URL to main product image if found, otherwise null"
}

Page content:
${pageData.markdown || pageData.html || ''}

If you cannot find a field, use null. Return ONLY the JSON, no other text.`,
            response_json_schema: {
                type: "object",
                properties: {
                    product_name: { type: "string" },
                    sku: { type: "string" },
                    description: { type: "string" },
                    price: { type: "string" },
                    image_url: { type: "string" }
                },
                required: ["product_name"]
            }
        });

        return Response.json({
            success: true,
            product: extractionResult,
            source_url: productUrl
        });
    } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
    }
});