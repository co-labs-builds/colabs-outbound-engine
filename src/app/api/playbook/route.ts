/**
 * GET  /api/playbook            current playbook + version history
 * GET  /api/playbook?rebuild=1  rebuild from the timeline now
 * Dashboard uses the access cookie; n8n or a scheduler can use the ingest key.
 */
import { NextResponse } from "next/server";
import { ingestAuthorized } from "@/lib/server/auth";
import { listPlaybooks } from "@/lib/server/db";
import { currentPlaybook } from "@/lib/server/playbook";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const usesKey = (req: Request) => req.headers.has("x-ensemble-key") || new URL(req.url).searchParams.has("key");

export async function GET(req: Request) {
  if (usesKey(req) && !ingestAuthorized(req)) return NextResponse.json({ error: "Wrong ingest key" }, { status: 401 });
  try {
    const playbook = await currentPlaybook({ force: new URL(req.url).searchParams.get("rebuild") === "1" });
    const history = (await listPlaybooks(12).catch(() => [])).map((r) => ({ version: r.version, built_at: r.built_at, stats: r.data.stats, maturity: r.data.maturity.label, changes: r.changes }));
    return NextResponse.json({ playbook, history });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
