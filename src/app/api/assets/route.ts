/**
 * Tracked assets. Campaign emails can't carry attachments (EmailBison) and no
 * tool tracks attachment opens, so every case study / Loom / one-pager goes out
 * as a tracked link: /a/<id>?e={{email}}. Opening it logs which piece, for whom,
 * and the objection it answers, then redirects to the real file.
 */
import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { listAssets, saveAsset } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await listAssets());
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { url?: string; label?: string; pain?: string; id?: string };
  let url: URL;
  try {
    url = new URL(String(b.url ?? ""));
  } catch {
    return NextResponse.json({ error: "url must be a full https:// link to the file or page" }, { status: 400 });
  }
  if (url.protocol !== "https:") return NextResponse.json({ error: "url must be https" }, { status: 400 });
  if (!b.label?.trim()) return NextResponse.json({ error: "label is required (e.g. 'Series B case study')" }, { status: 400 });
  const id = /^[a-z0-9]{6,16}$/i.test(b.id ?? "") ? b.id! : randomBytes(6).toString("base64url").replace(/[-_]/g, "x").slice(0, 8);
  const asset = { id, url: url.toString(), label: b.label.trim().slice(0, 80), pain: (b.pain ?? "").trim().slice(0, 80), created_at: new Date().toISOString() };
  try {
    await saveAsset(asset);
    return NextResponse.json(asset);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
