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

        // Use LLM with internet search to find and extract Home Depot Canada product details
        const extractionResult = await base44.integrations.Core.InvokeLLM({
            prompt: `Search specifically on homedepot.ca (Home Depot Canada) for this product: "${productName}". Find the official Home Depot Canada product page and extract the following information. Return ONLY a valid JSON object with these exact fields:
{
    "product_name": "full product name",
    "sku": "SKU number or model number if found, otherwise null",
    "description": "brief product description (2-3 sentences)",
    "price": "price if found (in CAD), otherwise null",
    "image_url": "direct URL to main product image (must be a valid http/https URL starting with https://)",
    "product_url": "URL to the Home Depot Canada product page (homedepot.ca)"
}

Search for the product on homedepot.ca and extract accurate information. If you cannot find a field, use null. Return ONLY the JSON, no other text.`,
            add_context_from_internet: true,
            response_json_schema: {
                type: "object",
                properties: {
                    product_name: { type: "string" },
                    sku: { type: "string" },
                    description: { type: "string" },
                    price: { type: "string" },
                    image_url: { type: "string" },
                    product_url: { type: "string" }
                },
                required: ["product_name"]
            }
        });

        if (!extractionResult.product_url) {
            return Response.json({ error: 'No Home Depot product found' }, { status: 404 });
        }

        return Response.json({
            success: true,
            product: extractionResult
        });
    } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
    }
});