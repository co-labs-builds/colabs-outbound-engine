/**
 * Tool webhooks — POST /api/hooks/<tool>?key=<ingest key>
 *   emailbison · heyreach · lemlist · calcom · fathom · fireflies · unipile
 * Always answers 2xx for events it chooses to ignore (some tools disable a
 * webhook after a 4xx), and 401 only for a wrong key or signature.
 */
import { NextResponse } from "next/server";
import { calcom, composioTrigger, emailbison, fathom, fireflies, heyreach, lemlist, unipile, verifyCalcom, verifyFathom, verifyFireflies, type AdapterResult } from "@/lib/server/adapters";
import { ingestAuthorized } from "@/lib/server/auth";
import { verifyComposio } from "@/lib/server/composio";
import { saveTouches } from "@/lib/server/db";
import { selfDomains } from "@/lib/server/selfDomains";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TOOLS = ["emailbison", "heyreach", "lemlist", "calcom", "fathom", "fireflies", "unipile", "composio"] as const;

export async function POST(req: Request, ctx: { params: Promise<{ tool: string }> }) {
  const { tool } = await ctx.params;
  if (!TOOLS.includes(tool as (typeof TOOLS)[number])) return NextResponse.json({ error: `Unknown tool. Use ${TOOLS.join(", ")}` }, { status: 404 });
  if (!ingestAuthorized(req)) return NextResponse.json({ error: "Missing or wrong key" }, { status: 401 });
  const raw = await req.text();
  const signed = tool === "composio" ? verifyComposio(raw, req) : tool === "calcom" ? verifyCalcom(raw, req) : tool === "fathom" ? verifyFathom(raw, req) : tool === "fireflies" ? verifyFireflies(raw, req) : true;
  if (!signed) return NextResponse.json({ error: "Signature check failed" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, error: "Body must be JSON" }, { status: 400 });
  }
  delete body.secret; // Lemlist echoes its secret in the body; never store it
  try {
    const self = selfDomains();
    const r: AdapterResult =
      tool === "emailbison" ? emailbison(body) :
      tool === "heyreach" ? heyreach(body) :
      tool === "lemlist" ? lemlist(body) :
      tool === "calcom" ? await calcom(body, self) :
      tool === "fathom" ? fathom(body, self) :
      tool === "unipile" ? unipile(body) :
      tool === "composio" ? await composioTrigger(body, self) :
      await fireflies(body, self);
    const usable = r.touches.filter((t) => t.email || t.linkedin_slug || t.phone || t.meta.li_provider_id || t.domain);
    const inserted = await saveTouches(usable);
    return NextResponse.json({ ok: true, tool, types: usable.map((t) => t.type), inserted, duplicates: usable.length - inserted, ignored: r.ignored });
  } catch (e) {
    // 500 so the tool retries (transient DB / fetch failure).
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
