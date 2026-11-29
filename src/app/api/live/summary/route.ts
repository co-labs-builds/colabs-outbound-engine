import { NextResponse } from "next/server";
import { fetchExperimentContacts } from "@/lib/server/hubspot";
import { buildCampaigns } from "@/lib/server/live";
import { liveGuard, readStat } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const blocked = liveGuard();
  if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
  try {
    const contacts = await fetchExperimentContacts();
    return NextResponse.json({ campaigns: buildCampaigns(contacts), contactCount: contacts.length, dedupeCaught: readStat("dedupe_caught"), fetchedAt: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
