import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const user = await base44.auth.me();

        // Only admin and po_orderer roles can generate rough materials PO
        if (user?.role !== 'admin' && user?.role !== 'po_orderer') {
            return Response.json({ error: 'Forbidden: Admin or PO Orderer access required' }, { status: 403 });
        }

        const { quote_id } = await req.json();
        if (!quote_id) {
            return Response.json({ error: 'quote_id is required' }, { status: 400 });
        }

        // Fetch the quote
        const quote = await base44.entities.Quote.get(quote_id);
        if (!quote) {
            return Response.json({ error: 'Quote not found' }, { status: 404 });
        }

        // Fetch service line items for this quote
        const serviceLines = await base44.entities.ServiceLineItem.filter({ quote_id });

        // Fetch material line items for this quote
        const materialLines = await base44.entities.MaterialLineItem.filter({ quote_id });

        // Generate rough materials based on service lines (plumbing, electrical, HVAC, labour)
        const roughMaterials = [];
        
        for (const line of serviceLines) {
            // Extract rough materials from trade descriptions
            if (line.trade === 'Plumbing' && line.description) {
                roughMaterials.push({
                    description: line.line_item_name,
                    sku: '',
                    store_qty: 0,
                    shop_qty: 1,
                    colour: '',
                    unit: 'pcs',
                    unit_price: line.scope_labour_prices?.Plumbing || 0,
                    notes: line.description,
                    trade: 'Plumbing'
                });
            }
            if (line.trade === 'Electrical' && line.description) {
                roughMaterials.push({
                    description: line.line_item_name,
                    sku: '',
                    store_qty: 0,
                    shop_qty: 1,
                    colour: '',
                    unit: 'pcs',
                    unit_price: line.scope_labour_prices?.Electrical || 0,
                    notes: line.description,
                    trade: 'Electrical'
                });
            }
            if (line.trade === 'HVAC' && line.description) {
                roughMaterials.push({
                    description: line.line_item_name,
                    sku: '',
                    store_qty: 0,
                    shop_qty: 1,
                    colour: '',
                    unit: 'pcs',
                    unit_price: line.scope_labour_prices?.HVAC || 0,
                    notes: line.description,
                    trade: 'HVAC'
                });
            }
            if (line.trade === 'Labour' && line.description) {
                roughMaterials.push({
                    description: line.line_item_name,
                    sku: '',
                    store_qty: 0,
                    shop_qty: 1,
                    colour: '',
                    unit: 'pcs',
                    unit_price: line.scope_labour_prices?.Labour || 0,
                    notes: line.description,
                    trade: 'Labour'
                });
            }
        }

        // Create RoughMaterialList record
        const roughList = await base44.entities.RoughMaterialList.create({
            quote_id: quote.id,
            quote_number: quote.quote_number,
            customer_name: quote.customer_name,
            created_by: user.email,
            date_created: new Date().toISOString().split('T')[0],
            status: 'draft',
            item_count: roughMaterials.length
        });

        // Create RoughMaterialItem records
        for (let i = 0; i < roughMaterials.length; i++) {
            const material = roughMaterials[i];
            await base44.entities.RoughMaterialItem.create({
                list_id: roughList.id,
                description: material.description,
                sku: material.sku,
                store_qty: material.store_qty,
                shop_qty: material.shop_qty,
                colour: material.colour,
                unit: material.unit,
                unit_price: material.unit_price,
                notes: material.notes,
                sort_order: i
            });
        }

        return Response.json({
            success: true,
            rough_material_list_id: roughList.id,
            item_count: roughMaterials.length,
            message: `Generated rough materials PO with ${roughMaterials.length} items for ${quote.quote_number}`
        });
    } catch (error) {
        console.error('Error generating rough materials PO:', error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});