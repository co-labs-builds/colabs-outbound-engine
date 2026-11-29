/**
 * GET /a/<id>?e=<email>&li=<linkedin url>&c=<campaign>&s=<send id>
 * Logs an asset_viewed touch (skipping link scanners), then redirects to the asset.
 */
import { NextResponse } from "next/server";
import { getAsset, saveTouches } from "@/lib/server/db";
import { makeTouch } from "@/lib/touches";

export const dynamic = "force-dynamic";

// Corporate mail filters and link previewers open every link before the human does.
const SCANNER = /bot|crawl|spider|preview|scan|proofpoint|mimecast|barracuda|safelinks|urldefense|python|curl|wget|go-http|java\/|headless|slack|linkedinbot|facebookexternalhit/i;

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const asset = await getAsset(id).catch(() => undefined);
  if (!asset) return new NextResponse("Link not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const ua = req.headers.get("user-agent") ?? "";
  const email = q.get("e") ?? "";
  const li = q.get("li") ?? "";
  if ((email || li) && !SCANNER.test(ua) && !email.includes("{{")) {
    try {
      await saveTouches([
        makeTouch({
          type: "asset_viewed",
          source: "tracked-link",
          email,
          linkedin_url: li,
          campaign_id: q.get("c") ?? "",
          meta: { asset_id: asset.id, asset_label: asset.label, asset_pain: asset.pain, send_id: q.get("s") ?? undefined, user_agent: ua.slice(0, 200) },
        }),
      ]);
    } catch {
      /* never block the prospect on a logging failure */
    }
  }
  return NextResponse.redirect(asset.url, 302);
}
