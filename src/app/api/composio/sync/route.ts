/**
 * POST /api/composio/sync?days=14   (session cookie, or ?key=<ingest key> for a scheduler)
 * Pulls the tools Composio can't push (Lemlist, HeyReach, Cal.com) and stores
 * the results as touches. Safe to run repeatedly: every touch has a stable id.
 */
import { NextResponse } from "next/server";
import { selfDomains } from "@/lib/server/selfDomains";
import { calBooking, heyreachConversation, lemlistActivity, type AdapterResult } from "@/lib/server/adapters";
import { ingestAuthorized } from "@/lib/server/auth";
import { COVERAGE, connectedAccounts, executeTool, findArray } from "@/lib/server/composio";
import { saveTouches } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const url = new URL(req.url);
  // Through the middleware either the session cookie passed, or a key was supplied; check the key if one was.
  if (url.searchParams.has("key") && !ingestAuthorized(req)) return NextResponse.json({ error: "Wrong key" }, { status: 401 });
  const days = Math.min(90, Math.max(1, Number(url.searchParams.get("days")) || 14));
  const since = new Date(Date.now() - days * 864e5);
  const self = selfDomains();
  const results: { toolkit: string; ok: boolean; fetched: number; inserted: number; detail?: string }[] = [];
  let accounts: Awaited<ReturnType<typeof connectedAccounts>>;
  try {
    accounts = (await connectedAccounts()).filter((a) => a.status === "ACTIVE");
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Composio unavailable" }, { status: 400 });
  }

  for (const c of COVERAGE) {
    if (c.mode !== "pull") continue;
    const acct = accounts.find((a) => a.toolkit === c.toolkit);
    if (!acct) {
      results.push({ toolkit: c.name, ok: false, fetched: 0, inserted: 0, detail: "not connected" });
      continue;
    }
    try {
      const rows: Record<string, unknown>[] = [];
      let mapped: AdapterResult[] = [];
      if (c.toolkit === "lemlist") {
        for (let offset = 0; offset < 2000; offset += 100) {
          const page = findArray(await executeTool(c.tool, acct.id, { version: "v2", minDate: since.toISOString(), limit: 100, offset }));
          rows.push(...page);
          if (page.length < 100) break;
        }
        mapped = rows.map(lemlistActivity);
      } else if (c.toolkit === "heyreach") {
        rows.push(...findArray(await executeTool(c.tool, acct.id, { offset: 0, limit: 100 })));
        mapped = rows.map(heyreachConversation);
      } else if (c.toolkit === "cal") {
        rows.push(...findArray(await executeTool(c.tool, acct.id, { afterStart: since.toISOString(), take: 250 })));
        mapped = rows.map((b) => calBooking(b, self));
      }
      const touches = mapped.flatMap((m) => m.touches).filter((t) => Date.parse(t.occurred_at) >= since.getTime() && (t.email || t.linkedin_slug));
      const inserted = await saveTouches(touches);
      results.push({ toolkit: c.name, ok: true, fetched: rows.length, inserted });
    } catch (e) {
      results.push({ toolkit: c.name, ok: false, fetched: 0, inserted: 0, detail: e instanceof Error ? e.message : "failed" });
    }
  }
  return NextResponse.json({ ok: true, days, results });
}
