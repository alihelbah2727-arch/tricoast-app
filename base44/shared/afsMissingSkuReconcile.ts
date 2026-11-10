// Reconciles a job's "missing SKU" warnings with the SKUs supplied by an AFS
// add-on on the same job.
//
// Why this exists: the Weekly Materials Status Report and the documentation
// flag both treat a finished material line with no SKU as incomplete. When the
// rep corrects that with an AFS (adds the material, replaces it, or simply
// fills in the SKU), the parent line kept its empty SKU, so the same job kept
// coming back in the weekly email even though it had already been fixed. The
// fix here writes the AFS SKU onto the parent line, so every consumer of that
// data (weekly report, documentation gate, purchasing) sees a complete line.
//
// Only unambiguous matches are written. If the same parent material could take
// two different AFS SKUs, nothing is written and that warning stays — flagging
// the wrong material is worse than a stale alert.

export type MaterialRow = {
  id?: string;
  material?: string;
  sku?: string;
  source?: string;
  orig_material?: string;
  quantity?: number;
  unit_price?: number;
};

export type SkuResolution = {
  id: string;
  material: string;
  sku: string;
  via: "material" | "replacement";
};

const norm = (v: any) => String(v || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// A finished line counts as missing its SKU only when it actually names a
// material — empty placeholder rows must not keep a job flagged.
export function isMissingSku(row: MaterialRow | null | undefined): boolean {
  return !!norm(row?.material) && !String(row?.sku || "").trim();
}

// Live parent rows only: AFS Archive rows are bookkeeping copies stored on the
// add-on quote, never part of the job's own material list.
export function liveParentRows(rows: MaterialRow[] = []): MaterialRow[] {
  return (rows || []).filter((r) => r && r.source !== "AFS Archive");
}

// Pure planner — no writes, so it can be unit tested and used for a dry run.
// `afsRows` are the add-on's archived material lines (which carry the SKUs the
// AFS actually sold).
export function planSkuReconciliation(
  parentRows: MaterialRow[] = [],
  afsRows: MaterialRow[] = [],
): { resolutions: SkuResolution[]; ambiguous: { material: string; skus: string[] }[] } {
  const resolutions: SkuResolution[] = [];
  const ambiguous: { material: string; skus: string[] }[] = [];

  const missing = (parentRows || []).filter(isMissingSku);
  const afs = (afsRows || []).filter((r) => String(r?.sku || "").trim() !== "");

  const byName = new Map<string, MaterialRow[]>();
  for (const row of missing) {
    const key = norm(row.material);
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key)!.push(row);
  }

  for (const [key, rows] of byName) {
    // An AFS line can supply this parent material either under its own name
    // (same material, SKU filled in) or as the `orig_material` of a replacement
    // (the AFS explicitly names this parent line as the one it replaced).
    const sameName = afs.filter((r) => norm(r.material) === key);
    const asOriginal = afs.filter((r) => norm(r.orig_material) === key);
    const candidates = sameName.length ? sameName : asOriginal;

    const skus = [...new Set(candidates.map((r) => String(r.sku).trim()))];
    if (skus.length === 0) continue;
    if (skus.length > 1) {
      // Two different AFS SKUs claim the same parent material — refuse to guess.
      ambiguous.push({ material: rows[0].material || "", skus });
      continue;
    }

    const via = sameName.length ? "material" : "replacement";
    for (const row of rows) {
      resolutions.push({ id: String(row.id || ""), material: row.material || "", sku: skus[0], via });
    }
  }

  return { resolutions, ambiguous };
}

// Documentation flag notes carry a semicolon-separated reason list, e.g.
// "Documentation incomplete: missing Drawing/Photo attachment; material line
// item missing SKU." Rebuild it with the SKU reason dropped once the job's
// materials are all SKU-complete, so the flag clears without clearing a
// drawing/photo problem that still stands.
export function stripSkuReason(status: string | undefined, notes: string | undefined) {
  const SKU_REASON = "material line item missing SKU";
  if (status !== "flagged") return null;
  const text = String(notes || "");
  if (!text.includes(SKU_REASON)) return null;
  const match = text.match(/Documentation incomplete:\s*(.*)\.$/);
  const reasons = match
    ? match[1].split(";").map((s) => s.trim()).filter(Boolean).filter((r) => r !== SKU_REASON)
    : [];
  if (reasons.length === 0) return { documentation_status: "complete", documentation_notes: "" };
  return {
    documentation_status: "flagged",
    documentation_notes: `Documentation incomplete: ${reasons.join("; ")}.`,
  };
}

// Applies the plan: writes the SKUs on the parent lines, keeps an audit trail on
// the job (MaterialLineItemLog), then re-evaluates the job's documentation flag.
// Every write is best-effort — the AFS save it runs inside must never fail
// because of a reconciliation.
export async function reconcileAfsMissingSku(
  base44: any,
  opts: { parentQuote: any; addonId: string; addonNumber?: string; dryRun?: boolean },
) {
  const { parentQuote, addonId, addonNumber = "", dryRun = false } = opts || ({} as any);
  if (!parentQuote?.id || !addonId) return { resolved: [], ambiguous: [], documentation: "unchanged" };

  const [parentRows, afsRows] = await Promise.all([
    base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: parentQuote.id }),
    base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: addonId }),
  ]);

  const missing = liveParentRows(parentRows || []).filter(isMissingSku);
  if (missing.length === 0) return { resolved: [], ambiguous: [], documentation: "unchanged" };

  const archived = (afsRows || []).filter((r: MaterialRow) => r.source === "AFS Archive");
  const { resolutions, ambiguous } = planSkuReconciliation(missing, archived);
  if (resolutions.length === 0 || dryRun) {
    return { resolved: resolutions.map((r) => ({ ...r, dry_run: dryRun })), ambiguous, documentation: "unchanged" };
  }

  const applied = resolutions.filter((r) => r.id);
  const afsLabel = addonNumber ? `AFS ${addonNumber}` : "AFS add-on";
  await base44.asServiceRole.entities.MaterialLineItem.bulkUpdate(
    applied.map((r) => ({
      id: r.id,
      sku: r.sku,
      reason:
        r.via === "replacement"
          ? `SKU ${r.sku} applied from ${afsLabel} (replacement for this material).`
          : `SKU ${r.sku} applied from ${afsLabel}.`,
    })),
  );

  // Audit trail: one log row per corrected line, tied to the parent job.
  try {
    await base44.asServiceRole.entities.MaterialLineItemLog.bulkCreate(
      applied.map((r) => ({
        quote_id: parentQuote.id,
        material_line_item_id: r.id,
        material_name: r.material,
        action: "updated",
        description: `SKU reconciled from ${afsLabel}: ${r.material} → ${r.sku}. Missing-SKU warning cleared.`,
        email_pending: false,
        email_sent: false,
      })),
    );
  } catch (e) {
    console.error("reconcileAfsMissingSku: log write failed:", (e as any)?.message || e);
  }

  // Documentation flag: only flip once no parent line is still missing a SKU.
  let documentation = "unchanged";
  const stillMissing = missing.filter((row) => !applied.some((r) => r.id === String(row.id)));
  if (stillMissing.length === 0) {
    const change = stripSkuReason(parentQuote.documentation_status, parentQuote.documentation_notes);
    if (change) {
      try {
        await base44.asServiceRole.entities.Quote.update(parentQuote.id, change);
        documentation = change.documentation_status;
      } catch (e) {
        console.error("reconcileAfsMissingSku: quote update failed:", (e as any)?.message || e);
      }
    }
  }

  return { resolved: applied, ambiguous, documentation };
}