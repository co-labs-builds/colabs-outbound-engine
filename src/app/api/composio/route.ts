/**
 * GET  /api/composio                     status: key, connected accounts, coverage
 * POST /api/composio {action:"connect", toolkit}  → hosted connect link
 * POST /api/composio {action:"setup"}    → event delivery + triggers for push toolkits
 */
import { NextResponse } from "next/server";
import { COVERAGE, ComposioError, connectLink, connectedAccounts, ensureWebhookSubscription, upsertTrigger } from "@/lib/server/composio";
import { getOrCreateIngestKey, getSecret, mask } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const key = getSecret("COMPOSIO_API_KEY");
  if (!key) return NextResponse.json({ connected: false, coverage: COVERAGE, accounts: [] });
  try {
    const accounts = await connectedAccounts();
    return NextResponse.json({ connected: true, masked: mask(key), webhookSecret: Boolean(getSecret("COMPOSIO_WEBHOOK_SECRET")), coverage: COVERAGE, accounts });
  } catch (e) {
    return NextResponse.json({ connected: true, masked: mask(key), coverage: COVERAGE, accounts: [], error: e instanceof Error ? e.message : "Failed" });
  }
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { action?: string; toolkit?: string };
  const origin = new URL(req.url).origin;
  try {
    if (b.action === "connect") {
      const tk = COVERAGE.find((c) => c.toolkit === b.toolkit && c.mode !== "direct");
      if (!tk) return NextResponse.json({ error: "That tool isn't available in Composio" }, { status: 400 });
      return NextResponse.json({ url: await connectLink(tk.toolkit, `${origin}/#connect`) });
    }
    if (b.action === "setup") {
      if (/localhost|127\.0\.0\.1/.test(origin)) {
        return NextResponse.json({ error: "Composio can't reach localhost. Deploy the app (or use a tunnel) before setting up event delivery." }, { status: 400 });
      }
      const sub = await ensureWebhookSubscription(`${origin}/api/hooks/composio?key=${getOrCreateIngestKey()}`);
      const accounts = (await connectedAccounts()).filter((a) => a.status === "ACTIVE");
      const triggers: { toolkit: string; ok: boolean; detail: string }[] = [];
      for (const c of COVERAGE) {
        if (c.mode !== "push") continue;
        const acct = accounts.find((a) => a.toolkit === c.toolkit);
        if (!acct) {
          triggers.push({ toolkit: c.name, ok: false, detail: "not connected" });
          continue;
        }
        try {
          const t = await upsertTrigger(c.trigger, acct.id);
          triggers.push({ toolkit: c.name, ok: true, detail: `${t.type ?? "trigger"} on${t.fallback ? ` (${t.fallback})` : ""}` });
        } catch (e) {
          triggers.push({ toolkit: c.name, ok: false, detail: e instanceof Error ? e.message : "failed" });
        }
      }
      return NextResponse.json({ ok: true, subscription: sub, triggers });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: e instanceof ComposioError ? e.status : 500 });
  }
}
