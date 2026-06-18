import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    // Read template ID inside handler so it always reflects the current secret value
    // Accepts either a bare sheet ID or a full Google Sheets URL
    const rawTemplateId = Deno.env.get("ROUGH_MATERIAL_TEMPLATE_SHEET_ID") || "";
    const urlMatch = rawTemplateId.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    const TEMPLATE_SPREADSHEET_ID = urlMatch ? urlMatch[1] : rawTemplateId;
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      customer_name,
      quote_id,
      quote_number,
      created_by,
      date_created,
      materials // array of { row_index, description, sku, store_qty, shop_qty, colour, unit, unit_price, notes }
    } = body;

    if (!customer_name || !materials || !Array.isArray(materials)) {
      return Response.json({ error: 'Missing required fields: customer_name, materials' }, { status: 400 });
    }

    const { accessToken } = await base44.asServiceRole.connectors.getConnection("googlesheets");

    // Step 1: Copy the template to a new spreadsheet
    let newSpreadsheetId;
    let newSpreadsheetUrl;

    if (TEMPLATE_SPREADSHEET_ID) {
      // Copy from template
      const copyRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${TEMPLATE_SPREADSHEET_ID}/copy`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: `${customer_name} - Rough Materials List${quote_number ? ' - ' + quote_number : ''}`,
          }),
        }
      );

      if (!copyRes.ok) {
        const err = await copyRes.text();
        console.error('Failed to copy template:', err);
        return Response.json({ error: 'Failed to copy template spreadsheet', details: err }, { status: 500 });
      }

      const copyData = await copyRes.json();
      newSpreadsheetId = copyData.id;
      newSpreadsheetUrl = `https://docs.google.com/spreadsheets/d/${newSpreadsheetId}/edit`;
    } else {
      // No template ID set — create a fresh spreadsheet with the correct structure
      const createRes = await fetch(
        'https://sheets.googleapis.com/v4/spreadsheets',
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            properties: {
              title: `${customer_name} - Rough Materials List${quote_number ? ' - ' + quote_number : ''}`,
            },
            sheets: [
              { properties: { title: 'Rough Material List' } },
              { properties: { title: 'Home Depot PO' } },
              { properties: { title: 'Calculation Logic' } },
              { properties: { title: 'Assumptions & Flags' } },
              { properties: { title: 'Finish Inputs' } },
              { properties: { title: 'Summary' } },
            ],
          }),
        }
      );

      if (!createRes.ok) {
        const err = await createRes.text();
        console.error('Failed to create spreadsheet:', err);
        return Response.json({ error: 'Failed to create spreadsheet', details: err }, { status: 500 });
      }

      const createData = await createRes.json();
      newSpreadsheetId = createData.spreadsheetId;
      newSpreadsheetUrl = `https://docs.google.com/spreadsheets/d/${newSpreadsheetId}/edit`;

      // Write headers on Rough Material List tab
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${newSpreadsheetId}/values/Rough Material List!A1:H1?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            values: [['Item Description', 'SKU', 'Store Qty', 'Shop Qty', 'Colour', 'Unit', 'Unit Price', 'Notes']],
          }),
        }
      );
    }

    // Step 2: Write header fields (Customer Name, Created By, Date Created)
    const headerValues = [
      ['Customer Name:', customer_name || ''],
      ['Created by:', created_by || user.full_name || ''],
      ['Date Created:', date_created || new Date().toLocaleDateString('en-CA')],
    ];

    // Write header info to cells J1:K3 (to the right of the main table, non-destructive)
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${newSpreadsheetId}/values/Rough Material List!J1:K3?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values: headerValues }),
      }
    );

    // Step 3: Append material rows to Rough Material List tab
    // Find the first empty row after headers (row 2 onwards)
    const rows = materials.map(m => [
      m.description || '',
      m.sku || '',
      m.store_qty !== undefined ? m.store_qty : '',
      m.shop_qty !== undefined ? m.shop_qty : '',
      m.colour || '',
      m.unit || '',
      m.unit_price !== undefined ? m.unit_price : '',
      m.notes || '',
    ]);

    if (rows.length > 0) {
      const appendRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${newSpreadsheetId}/values/Rough Material List!A2:H${rows.length + 1}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ values: rows }),
        }
      );

      if (!appendRes.ok) {
        const err = await appendRes.text();
        console.error('Failed to write material rows:', err);
        return Response.json({ error: 'Failed to write material rows', details: err }, { status: 500 });
      }
    }

    // Step 4: If quote_id provided, save the sheet URL back to the quote record
    if (quote_id) {
      await base44.asServiceRole.entities.Quote.update(quote_id, {
        rough_material_sheet_url: newSpreadsheetUrl,
      });
    }

    console.log(`Rough material sheet created for ${customer_name}: ${newSpreadsheetUrl}`);

    return Response.json({
      success: true,
      spreadsheet_url: newSpreadsheetUrl,
      spreadsheet_id: newSpreadsheetId,
      customer_name,
      rows_written: rows.length,
      message: `✅ Rough material sheet created for ${customer_name} with ${rows.length} line items. View it here: ${newSpreadsheetUrl}`,
    });

  } catch (error) {
    console.error('updateRoughMaterialSheet error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});