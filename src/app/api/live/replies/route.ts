import { NextResponse } from "next/server";
import { batchReadContacts, fetchInboundEmails } from "@/lib/server/hubspot";
import { buildReplies } from "@/lib/server/live";
import { liveGuard } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const blocked = liveGuard();
  if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
  const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get("days") ?? 30)));
  try {
    const emails = await fetchInboundEmails(new Date(Date.now() - days * 86400000).toISOString());
    const ids = [...new Set(emails.map((e) => e.contactId).filter((x): x is string => Boolean(x)))];
    const contacts = (await batchReadContacts(ids)).filter((c) => c.properties.ensemble_experiment_id);
    return NextResponse.json({ replies: buildReplies(emails, contacts), scanned: emails.length, days });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
