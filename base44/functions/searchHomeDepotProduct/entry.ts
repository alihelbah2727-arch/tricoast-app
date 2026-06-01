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

        // Use LLM with internet search to find Home Depot product
        const result = await base44.integrations.Core.InvokeLLM({
            prompt: `Search the internet for this Home Depot product: "${productName}". Find the official Home Depot Canada (homedepot.ca) product page and extract: product name, SKU/model number, price, description, and main product image URL. Return ONLY valid JSON: {"product_name": "...", "sku": "...", "price": "...", "description": "...", "image_url": "...", "product_url": "..."}. Use null for missing fields.`,
            add_context_from_internet: true,
            response_json_schema: {
                type: "object",
                properties: {
                    product_name: { type: "string" },
                    sku: { type: "string" },
                    price: { type: "string" },
                    description: { type: "string" },
                    image_url: { type: "string" },
                    product_url: { type: "string" }
                },
                required: ["product_name"]
            }
        });

        if (!result || !result.product_name) {
            return Response.json({ error: 'No product found' }, { status: 404 });
        }

        return Response.json({
            success: true,
            product: result
        });
    } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
    }
});