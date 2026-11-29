import { NextResponse } from "next/server";
import { installProperties } from "@/lib/server/hubspot";
import { liveGuard } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function POST() {
  const blocked = liveGuard();
  if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
  try {
    return NextResponse.json({ results: await installProperties() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
