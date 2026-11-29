import { NextResponse } from "next/server";
import { batchUpdateContacts } from "@/lib/server/hubspot";
import { liveGuard } from "@/lib/server/store";

export const dynamic = "force-dynamic";

const ALLOWED = /^ensemble_[a-z_]+$/;

/** Writes classified intent back to HubSpot. Only ensemble_* properties are accepted. */
export async function POST(req: Request) {
  const blocked = liveGuard();
  if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { items?: { id: string; properties: Record<string, string> }[]; dryRun?: boolean };
  const items = (body.items ?? [])
    .filter((i) => /^\d+$/.test(String(i.id)))
    .map((i) => ({ id: String(i.id), properties: Object.fromEntries(Object.entries(i.properties ?? {}).filter(([k]) => ALLOWED.test(k)).map(([k, v]) => [k, String(v)])) }));
  if (!items.length) return NextResponse.json({ error: "No valid items" }, { status: 400 });
  if (body.dryRun !== false) return NextResponse.json({ dryRun: true, wouldUpdate: items.length, items });
  try {
    return NextResponse.json({ dryRun: false, updated: await batchUpdateContacts(items) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
