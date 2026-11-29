/**
 * GET /api/live/dataset?days=180
 * The single timeline (every touch from every connected tool), joined and
 * derived: Insights dataset, leaderboard campaigns and the reply-triage feed.
 */
import { NextResponse } from "next/server";
import { selfDomains } from "@/lib/server/selfDomains";
import { listAssets, readAccounts, readTouches } from "@/lib/server/db";
import { campaignsFromDataset, replyViewsFromDataset } from "@/lib/server/liveViews";
import { liveGuard } from "@/lib/server/store";
import { buildFromTouches } from "@/lib/timeline";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const blocked = liveGuard();
  if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
  const days = Math.min(730, Math.max(7, Number(new URL(req.url).searchParams.get("days")) || 180));
  try {
    const [touches, accounts, assets] = await Promise.all([readTouches(new Date(Date.now() - days * 864e5).toISOString()), readAccounts(), listAssets()]);
    const d = buildFromTouches(touches, accounts, { assets, selfDomains: selfDomains() });
    return NextResponse.json({
      dataset: { accounts: d.accounts, sends: d.sends, replies: d.replies, calls: d.calls },
      campaigns: campaignsFromDataset(d, touches),
      replies: replyViewsFromDataset(d, touches),
      meta: { ...d.meta, days, fetchedAt: new Date().toISOString() },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
