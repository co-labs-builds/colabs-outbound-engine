/**
 * GET /api/playbook/brief?employees=140   (or ?employee_band=51–200, or ?segment=<value> when
 * fit.segmentBy is set to another dimension, e.g. ?segment=Healthcare)
 * The rules for one prospect's segment, as structured fields and as a
 * ready-to-paste prompt block for any LLM step (n8n, Clay AI column, sequencer).
 */
import { NextResponse } from "next/server";
import { employeeBand, parseNumberish } from "@/lib/features";
import { briefFor } from "@/lib/playbook";
import { ingestAuthorized } from "@/lib/server/auth";
import { currentPlaybook } from "@/lib/server/playbook";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if ((req.headers.has("x-ensemble-key") || q.has("key")) && !ingestAuthorized(req)) return NextResponse.json({ error: "Wrong ingest key" }, { status: 401 });
  const band = q.get("employee_band") || (q.has("employees") ? employeeBand(parseNumberish(q.get("employees"))) : "");
  try {
    const pb = await currentPlaybook();
    if (!pb) return NextResponse.json({ brief: null, note: "No outbound data yet. The playbook builds itself once sends and replies arrive." });
    return NextResponse.json({ brief: briefFor(pb, { employee_band: band || undefined }, q.get("segment") || undefined) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
