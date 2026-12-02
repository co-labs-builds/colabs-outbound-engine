/**
 * GET /api/playbook/mix?title=VP%20of%20Sales&employees=120&industry=Fintech&fit_locations=6
 * The lookalike ingredient mix for one prospect: what to use, what never to use, and the
 * group of similar past prospects it was learned from. Includes a ready-to-paste prompt block.
 * Auth: x-ensemble-key header or ?key= (or the access cookie in the app).
 */
import { NextResponse } from "next/server";
import { CONFIG, fitValue } from "@/lib/config";
import { employeeBand, normalizeFundingStage, normalizeIndustry, parseNumberish, revenueBand } from "@/lib/features";
import { buildMix } from "@/lib/mix";
import { ingestAuthorized } from "@/lib/server/auth";
import { currentRows } from "@/lib/server/playbook";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if ((req.headers.has("x-ensemble-key") || q.has("key")) && !ingestAuthorized(req)) return NextResponse.json({ error: "Wrong ingest key" }, { status: 401 });
  const employees = parseNumberish(q.get("employees"));
  const revenue = parseNumberish(q.get("revenue"));
  const custom = Object.fromEntries(CONFIG.fit.dimensions.map((d) => [d.key, fitValue(d, q.get(d.key) ?? q.get(`fit_${d.key}`))] as const).filter(([, v]) => v));
  const account = {
    employee_count: employees,
    employee_band: q.get("employee_band") || employeeBand(employees),
    annual_revenue_usd: revenue,
    revenue_band: q.get("revenue_band") || revenueBand(revenue),
    funding_stage: q.has("funding_stage") ? normalizeFundingStage(q.get("funding_stage")) : undefined,
    industry: q.has("industry") ? normalizeIndustry(q.get("industry"), "") : undefined,
    custom,
  };
  try {
    const rows = await currentRows();
    if (!rows.length) return NextResponse.json({ mix: null, note: "No outbound data yet. The mix builds itself once sends, replies and meetings arrive." });
    return NextResponse.json({ mix: buildMix(rows, { title: q.get("title") ?? "", persona: q.get("persona") ?? "", account }) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
