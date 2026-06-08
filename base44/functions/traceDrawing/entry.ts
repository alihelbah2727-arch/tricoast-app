import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { image_url, canvas_width, canvas_height } = await req.json();

    if (!image_url) {
      return Response.json({ error: 'image_url is required' }, { status: 400 });
    }

    const prompt = `You are a floor plan analysis expert. Analyze this hand-drawn or printed floor plan / room sketch image and extract all wall segments as a list of line coordinates.

The output canvas is ${canvas_width || 800} pixels wide and ${canvas_height || 480} pixels tall.

Rules:
- Identify every wall, partition, or structural line in the drawing.
- Return coordinates normalized to fit within the canvas dimensions, preserving the proportions of the original drawing.
- Each segment must have start and end points.
- Group connected segments into rooms where possible. Use roomIndex (0-based integer) to group segments that form the same enclosed space.
- Snap collinear and near-coincident endpoints (within ~5px) to the same coordinate.
- Ignore furniture, labels, arrows, dimensions text — only structural wall lines.
- Aim for 90-degree corners where the drawing clearly shows right angles.
- Return ONLY valid JSON, no markdown, no explanation.

Return this exact JSON structure:
{
  "segments": [
    { "roomIndex": 0, "start": { "x": 100, "y": 80 }, "end": { "x": 400, "y": 80 } },
    { "roomIndex": 0, "start": { "x": 400, "y": 80 }, "end": { "x": 400, "y": 320 } }
  ]
}`;

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      file_urls: [image_url],
      model: 'claude_sonnet_4_6',
      response_json_schema: {
        type: 'object',
        properties: {
          segments: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                roomIndex: { type: 'number' },
                start: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'] },
                end:   { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'] },
              },
              required: ['roomIndex', 'start', 'end'],
            },
          },
        },
        required: ['segments'],
      },
    });

    return Response.json({ segments: result.segments || [] });
  } catch (error) {
    console.error('traceDrawing error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});