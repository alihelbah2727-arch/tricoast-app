import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const DEFAULT_STANDARDS = {
  offering_description: 'Home Depot authorized contractor, licensed trades, HST included, 2-year workmanship warranty, permits pulled and managed, structured payment milestones.',
  comparison_categories: [
    { label: 'Total Cost', our_value: 'Transparent pricing with HST included' },
    { label: 'Payment Terms', our_value: 'Structured milestone payments' },
    { label: 'Permit Handling', our_value: 'All permits pulled and managed by Tri Coast' },
    { label: 'Timeline', our_value: 'Defined project schedule provided upfront' },
    { label: 'Warranty', our_value: '2-year workmanship warranty' },
    { label: 'Licensed Trades', our_value: 'Fully licensed plumbers, electricians, and HVAC techs' },
  ],
  key_advantages: [
    "Home Depot authorized — backed by Canada's largest home improvement retailer",
    'All permits handled — we pull and manage all required building permits',
    '2-year workmanship warranty on all completed work',
    'Licensed and insured trades for every discipline (plumbing, electrical, HVAC)',
    'Dedicated project manager and structured payment milestones',
  ],
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // Allow public access for customer quote comparison
    const base44Service = base44.asServiceRole;

    const { file_url, file_base64, file_name, renovation_type, priority_categories } = await req.json();

    let resolvedFileUrl = file_url;

    // If base64 data sent, upload it as a real file using service role
    if (!resolvedFileUrl && file_base64) {
      const matches = file_base64.match(/^data:([A-Za-z0-9+/\-]+);base64,(.+)$/s);
      if (!matches) {
        return Response.json({ error: 'Invalid base64 file data' }, { status: 400 });
      }
      const mimeType = matches[1];
      const base64Data = matches[2].trim();
      const binaryStr = atob(base64Data);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
      const blob = new Blob([bytes], { type: mimeType });
      const safeName = file_name || `upload.${mimeType.split('/')[1] || 'pdf'}`;
      const uploadResult = await base44Service.integrations.Core.UploadFile({ file: new File([blob], safeName, { type: mimeType }) });
      resolvedFileUrl = uploadResult.file_url;
    }

    if (!resolvedFileUrl) {
      return Response.json({ error: 'file_url or file_base64 is required' }, { status: 400 });
    }

    // Load standards from AppSettings, fall back to defaults
    let standards = DEFAULT_STANDARDS;
    try {
      const settingsRecords = await base44Service.entities.AppSettings.filter({ key: 'tricoast_standards' });
      if (settingsRecords.length > 0) {
        standards = JSON.parse(settingsRecords[0].value);
      }
    } catch (e) {
      console.error('Failed to load standards from AppSettings, using defaults:', e.message);
    }

    // If priority categories provided, sort them first, then append the rest
    let orderedCategories = standards.comparison_categories;
    if (priority_categories && priority_categories.length > 0) {
      const prioritySet = new Set(priority_categories);
      const priority = orderedCategories.filter(c => prioritySet.has(c.label));
      const rest = orderedCategories.filter(c => !prioritySet.has(c.label));
      orderedCategories = [...priority, ...rest];
    }

    const categoriesText = orderedCategories
      .map(c => `- ${c.label}: ${c.our_value}`)
      .join('\n');

    const renoContext = renovation_type
      ? `\nThis quote is for a **${renovation_type}** project. Focus especially on the categories most relevant to this renovation type: ${(priority_categories || []).join(', ') || 'all categories'}.`
      : '';

    const prompt = `You are an expert renovation contractor analyst. You have been given an uploaded competing quote document.

Your task is to:
1. Extract key details from the competing quote (payment terms, permit handling, project timeline, cost breakdown, warranty info).
2. Compare it against Tri Coast Renovations' typical offering: ${standards.offering_description}
3. Provide an honest, customer-friendly analysis.${renoContext}

Tri Coast's standard offerings by category (listed in priority order for this project type):
${categoriesText}

Return a JSON object with:
- "summary": A 2-3 sentence overall summary for the customer
- "comparison": Array of comparison rows, each with:
  - "label": Category name matching one of the above categories
  - "competitor": What the competing quote says (extract from document, or "Not specified" if unclear)
  - "us": What Tri Coast offers for this category (use the values above)
  - "verdict": One of "better" (Tri Coast is better), "worse" (competitor is better), or "neutral" (similar)
- "our_advantages": Array of bullet-point strings highlighting Tri Coast's key advantages (use these: ${JSON.stringify(standards.key_advantages)})
- "gap_analysis": Array of 1-3 critical gap objects, each with:
  - "title": Short title of the gap (e.g. "Permits Not Included", "No Warranty Stated")
  - "risk": The specific risk or hidden cost this gap poses to the customer (1-2 sentences, customer-friendly)
  - "severity": One of "high", "medium", or "low"
  Only include gaps where the competitor's quote is MISSING something important or where there is a meaningful risk. If no significant gaps exist, return an empty array.

Be honest — if the competitor offers something genuinely better, say so with verdict "worse".
If the document is not a renovation quote, return { "summary": "The uploaded file does not appear to be a renovation quote. Please upload a valid competitor quote.", "comparison": [], "our_advantages": [], "gap_analysis": [] }`;

    const result = await base44Service.integrations.Core.InvokeLLM({
      prompt,
      file_urls: [resolvedFileUrl],
      response_json_schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          comparison: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                competitor: { type: 'string' },
                us: { type: 'string' },
                verdict: { type: 'string' },
              },
            },
          },
          our_advantages: { type: 'array', items: { type: 'string' } },
          gap_analysis: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                risk: { type: 'string' },
                severity: { type: 'string' },
              },
            },
          },
        },
      },
    });

    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});