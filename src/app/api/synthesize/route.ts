import { NextResponse } from "next/server";
import { getSecret } from "@/lib/server/store";
import { llmOpener } from "@/lib/server/synth";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ live: Boolean(getSecret("OPENAI_API_KEY")) });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.signals || !body?.prospect) return NextResponse.json({ error: "signals and prospect are required" }, { status: 400 });
  try {
    return NextResponse.json(await llmOpener(body));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 502 });
  }
}
