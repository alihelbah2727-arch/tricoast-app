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
    // This function is called from the public quote view (unauthenticated).
    // We skip user auth and go straight to service role for all operations.
    const base44Service = createClientFromRequest(req).asServiceRole;

    const { file_url, file_base64, file_name, renovation_type, priority_categories, our_quote, quote_id, quote_number, customer_name } = await req.json();

    let resolvedFileUrl = file_url;

    // Upload base64 file if needed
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
      console.error('Failed to load AppSettings standards, using defaults:', e.message);
    }

    // ─── PASS 1: Raw number extraction ───────────────────────────────────────
    console.log('Pass 1: Extracting raw numbers from competitor quote...');
    const pass1Result = await base44Service.integrations.Core.InvokeLLM({
      prompt: `You are a document data-extraction specialist. Read the uploaded renovation quote document carefully.

Extract ONLY the following raw financial figures. Do not interpret or compare — just extract exactly what is written.

Return a JSON object with:
- "competitor_name": The name of the contractor or company that issued this quote (e.g. "ABC Renovations", "Smith Plumbing"). If not found, null.
- "total_cost": The total quoted price as a number (before or after tax — note which). If not found, null.
- "total_cost_includes_tax": true if the total includes tax, false if it excludes tax, null if unknown.
- "material_allowances": Array of objects, each with:
  - "item": name of the material or allowance line (e.g. "Tile", "Vanity", "Fixtures")
  - "amount": dollar amount as a number, or null if not specified
- "payment_schedule": Array of objects, each with:
  - "label": description of payment milestone (e.g. "Deposit", "On completion")
  - "percentage": percentage as a number (e.g. 30 for 30%), or null if not stated
  - "amount": dollar amount if stated instead of percentage, or null
- "permit_cost": Dollar amount stated for permits, or null if not mentioned
- "permits_included": true if permits are explicitly included in the price, false if excluded, null if not mentioned
- "warranty_stated": The warranty terms as written in the document, or null if not mentioned
- "extras_or_exclusions": Array of strings — any items explicitly listed as NOT included or as add-ons/extras

If the document is not a renovation quote, return { "not_a_quote": true }`,
      file_urls: [resolvedFileUrl],
      response_json_schema: {
        type: 'object',
        properties: {
          not_a_quote: { type: 'boolean' },
          competitor_name: { type: 'string' },
          total_cost: { type: 'number' },
          total_cost_includes_tax: { type: 'boolean' },
          material_allowances: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                item: { type: 'string' },
                amount: { type: 'number' },
              },
            },
          },
          payment_schedule: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                percentage: { type: 'number' },
                amount: { type: 'number' },
              },
            },
          },
          permit_cost: { type: 'number' },
          permits_included: { type: 'boolean' },
          warranty_stated: { type: 'string' },
          extras_or_exclusions: { type: 'array', items: { type: 'string' } },
        },
      },
    });

    if (pass1Result.not_a_quote) {
      return Response.json({
        raw_numbers: null,
        summary: 'The uploaded file does not appear to be a renovation quote. Please upload a valid competitor quote.',
        comparison: [],
        our_advantages: [],
        gap_analysis: [],
      });
    }

    console.log('Pass 1 complete:', JSON.stringify(pass1Result));

    // ─── PASS 2: Semantic comparison using extracted numbers ──────────────────
    console.log('Pass 2: Semantic comparison and hidden-cost analysis...');

    // Sort categories by priority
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
      ? `This analysis is for a **${renovation_type}** renovation.`
      : '';

    const ourQuoteContext = our_quote
      ? `\nTri Coast's actual quoted figures for this customer:
- Total: ${our_quote.total ? `$${our_quote.total.toFixed(2)} (includes HST)` : 'not provided'}
- Subtotal: ${our_quote.subtotal ? `$${our_quote.subtotal.toFixed(2)}` : 'not provided'}
- Material total: ${our_quote.material_total ? `$${our_quote.material_total.toFixed(2)}` : 'not provided'}
Use these figures when making direct cost comparisons.`
      : '';

    const extractedData = JSON.stringify(pass1Result, null, 2);

    const pass2Prompt = `You are an expert renovation contractor analyst helping a customer evaluate a competing quote vs Tri Coast Renovations.

${renoContext}${ourQuoteContext}

The following raw data was extracted from the competitor's quote document in a first pass:
${extractedData}

Now perform a deep semantic analysis. Your job is to:
1. Compare the competitor's extracted figures against Tri Coast Renovations' offering: ${standards.offering_description}
2. Identify WHERE the competitor may be "hiding" costs — e.g., permits excluded, lower material allowances, lump-sum payments with no milestone structure, missing warranty, unlicensed trades.
3. Normalize costs: if the competitor's total excludes tax, calculate what it would be WITH HST (13%) and flag that.

Tri Coast's standard offerings by category:
${categoriesText}

Return a JSON object with:
- "summary": A 2-3 sentence customer-friendly summary that references actual numbers where possible (e.g. "Their quote of $X doesn't include permits, which typically add $800–$1,500...").
- "normalized_competitor_total": The competitor total WITH tax applied if tax was excluded (number), or null if total was not found.
- "competitor_total_note": A short string explaining what adjustments were made (e.g. "Added 13% HST to stated pre-tax price of $18,500"), or null.
- "comparison": Array of rows, each with:
  - "label": Category name
  - "competitor": What the competitor quote says — reference actual extracted numbers/terms where possible
  - "us": What Tri Coast offers
  - "verdict": "better" (Tri Coast is better), "worse" (competitor is better), or "neutral"
- "hidden_costs": Array of objects identifying costs the competitor is likely hiding or omitting, each with:
  - "item": What the hidden/omitted cost is (e.g. "Building Permits", "HST", "Material Upgrades")
  - "estimated_range": Estimated cost range as a string (e.g. "$800 – $1,500") or null if unknown
  - "explanation": 1-sentence customer-friendly explanation of the risk
- "our_advantages": Array of bullet-point strings (use: ${JSON.stringify(standards.key_advantages)})
- "gap_analysis": Array of 1–3 critical gap objects, each with:
  - "title": Short title (e.g. "Permits Not Included")
  - "risk": 1-2 sentence customer-friendly risk description referencing actual numbers where possible
  - "severity": "high", "medium", or "low"
  Only include real, meaningful gaps. If none exist, return [].

Be honest — if the competitor is genuinely cheaper even after normalizing, say so.`;

    const pass2Result = await base44Service.integrations.Core.InvokeLLM({
      prompt: pass2Prompt,
      response_json_schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          normalized_competitor_total: { type: 'number' },
          competitor_total_note: { type: 'string' },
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
          hidden_costs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                item: { type: 'string' },
                estimated_range: { type: 'string' },
                explanation: { type: 'string' },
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

    console.log('Pass 2 complete.');

    // ─── Persist log record ───────────────────────────────────────────────────
    try {
      const compTotal = pass2Result.normalized_competitor_total || pass1Result.total_cost;
      const ourTotal = our_quote?.total || null;
      let verdict = 'unknown';
      if (compTotal != null && ourTotal != null) {
        const diff = ourTotal - compTotal;
        if (diff <= -500) verdict = 'we_are_cheaper';
        else if (diff >= 500) verdict = 'competitor_cheaper';
        else verdict = 'similar';
      }

      await base44Service.entities.QuoteComparisonLog.create({
        quote_id: quote_id || 'unknown',
        quote_number: quote_number || null,
        customer_name: customer_name || null,
        renovation_type: renovation_type || null,
        competitor_name: pass1Result.competitor_name || null,
        our_total: ourTotal,
        competitor_stated_total: pass1Result.total_cost || null,
        competitor_normalized_total: pass2Result.normalized_competitor_total || null,
        competitor_total_includes_tax: pass1Result.total_cost_includes_tax ?? null,
        permits_included: pass1Result.permits_included ?? null,
        warranty_stated: pass1Result.warranty_stated || null,
        gap_count: (pass2Result.gap_analysis || []).length,
        hidden_cost_count: (pass2Result.hidden_costs || []).length,
        overall_verdict: verdict,
        gap_titles: (pass2Result.gap_analysis || []).map(g => g.title).filter(Boolean),
        summary: pass2Result.summary || null,
      });
      console.log('QuoteComparisonLog saved.');
    } catch (logErr) {
      console.error('Failed to save QuoteComparisonLog:', logErr.message);
    }

    return Response.json({
      raw_numbers: pass1Result,
      ...pass2Result,
    });

  } catch (error) {
    console.error('analyzeCompetingQuote error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});