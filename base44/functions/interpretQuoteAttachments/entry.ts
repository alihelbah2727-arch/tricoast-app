import { createClientFromRequest } from "npm:@base44/sdk@0.8.31";

interface Attachment {
  id: string;
  attachment_type?: string;
  trade?: string;
  room_type?: string;
  stage?: string;
  file_name?: string;
  file_url?: string;
  file_type?: string;
}

// Returns vision-based interpretations of the photos/drawings attached to a quote,
// so the Rough Materials Advisor can incorporate them into its material calculations.
// The agent itself cannot see image bytes from a URL string in an entity read, so this
// function uses InvokeLLM (vision) to describe each image in text the agent can use.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({} as any));
    const { quote_id } = body;
    if (!quote_id) {
      return Response.json({ error: "quote_id is required" }, { status: 400 });
    }

    // Pull only visual attachments — Drawings, Photos, and rendered Visualizer images.
    const attachments: Attachment[] = await base44.entities.QuoteAttachment.filter({
      quote_id,
    });

    const isVisual = (a: Attachment) =>
      a.attachment_type === "Drawing" ||
      a.attachment_type === "Photo" ||
      (a.attachment_type === "Visualizer" && (a.file_type || "").startsWith("image/")) ||
      (a.file_type || "").startsWith("image/") ||
      (a.file_type || "").toLowerCase() === "application/pdf";

    const visual = attachments.filter(isVisual);
    if (!visual.length) {
      return Response.json({
        success: true,
        quote_id,
        count: 0,
        interpretations: [],
        message: "No photos or drawings are attached to this quote.",
      });
    }

    // Concurrency-limited vision interpretation (max 5 in flight).
    const CONCURRENCY = 5;
    const interpretOne = async (a: Attachment) => {
      const url = a.file_url;
      if (!url) {
        return {
          attachment_type: a.attachment_type,
          trade: a.trade,
          room_type: a.room_type,
          stage: a.stage,
          file_name: a.file_name,
          file_url: null,
          interpretation: "No file URL available.",
        };
      }
      const label = [
        a.attachment_type,
        a.room_type ? `${a.room_type}` : null,
        a.stage ? `${a.stage}` : null,
        a.trade ? `${a.trade}` : null,
      ]
        .filter(Boolean)
        .join(" / ");

      const prompt =
        `You are assisting a renovation rough-materials estimator. ` +
        `This image${a.file_type?.toLowerCase() === "application/pdf" ? "/PDF" : ""} is a ${label || "site photo or drawing"} attached to a renovation quote. ` +
        `Describe what you can see that is relevant to estimating ROUGH materials (plumbing, electrical, HVAC, framing, waterproofing, drywall, subfloor, demolition scope). ` +
        `Specifically extract: room type and layout, approximate dimensions or scale if visible, existing fixtures being removed or kept, wall/floor areas exposed, any visible measurements, and the stage of construction. ` +
        `If the image is a sketch/drawing, summarize the layout and labeled dimensions. ` +
        `Keep it concise (3-6 sentences). If nothing relevant is visible, say so plainly.`;

      try {
        const res = await base44.asServiceRole.integrations.Core.InvokeLLM({
          prompt,
          file_urls: [url],
        });
        const text = (res as any)?.data ?? res;
        const interpretation =
          typeof text === "string" ? text : JSON.stringify(text);
        return {
          attachment_type: a.attachment_type,
          trade: a.trade,
          room_type: a.room_type,
          stage: a.stage,
          file_name: a.file_name,
          file_url: url,
          interpretation,
        };
      } catch (e) {
        return {
          attachment_type: a.attachment_type,
          trade: a.trade,
          room_type: a.room_type,
          stage: a.stage,
          file_name: a.file_name,
          file_url: url,
          interpretation: `Unable to interpret attachment: ${(e as Error).message}`,
        };
      }
    };

    const queue = [...visual];
    const workers = Array.from(
      { length: Math.min(CONCURRENCY, queue.length) },
      async () => {
        const out = [];
        while (queue.length) {
          const item = queue.shift();
          if (!item) break;
          out.push(await interpretOne(item));
        }
        return out;
      }
    );
    const interpretations = (await Promise.all(workers)).flat();

    return Response.json({
      success: true,
      quote_id,
      count: interpretations.length,
      interpretations,
    });
  } catch (e) {
    return Response.json(
      { error: "Failed to interpret quote attachments", details: (e as Error).message },
      { status: 500 }
    );
  }
});