import { NextResponse } from "next/server";
import { testHubSpot } from "@/lib/server/hubspot";
import { testOpenAI } from "@/lib/server/openai";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { service } = (await req.json().catch(() => ({}))) as { service?: string };
  try {
    if (service === "hubspot") return NextResponse.json(await testHubSpot());
    if (service === "openai") return NextResponse.json(await testOpenAI());
    return NextResponse.json({ error: "Unknown service" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
