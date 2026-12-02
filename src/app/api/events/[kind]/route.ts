/**
 * Generic capture — POST /api/events/<type>   (x-ensemble-key header or ?key=)
 *   <type> is any touch type (email_sent, email_opened, li_connect_accepted,
 *   meeting_held, call_transcript…) or a legacy alias: send, reply, meeting.
 *   Body: one object or an array. Only an identifier (email, linkedin_url or phone) and,
 *   for messages, the text are required; everything else is derived on read.
 *
 * Read — GET /api/events/touches | sends | replies | calls | accounts | all  (?format=csv&days=)
 */
import { NextResponse } from "next/server";
import { listAssets, readAccounts, readTouches, saveTouches, toCsv } from "@/lib/server/db";
import { ingestAuthorized } from "@/lib/server/auth";
import { liveGuard } from "@/lib/server/store";
import { selfDomains } from "@/lib/server/selfDomains";
import { buildFromTouches } from "@/lib/timeline";
import { TOUCH_TYPES, makeTouch, type TouchType } from "@/lib/touches";

export const dynamic = "force-dynamic";

const ALIAS: Record<string, TouchType> = { send: "email_sent", reply: "email_replied", meeting: "meeting_booked" };
const META_KEYS = ["sender", "variant", "icp", "angle", "framework", "cta_type", "attachment_type", "attachment_pain", "asset_id", "classification", "segments", "send_id", "user_agent"];

function str(b: Record<string, unknown>, ...keys: string[]) {
  for (const k of keys) if (b[k] !== undefined && b[k] !== null && String(b[k]).trim()) return String(b[k]).trim();
  return "";
}

function toTouchInput(type: TouchType, b: Record<string, unknown>, source = "webhook") {
  const meta: Record<string, unknown> = {};
  for (const k of META_KEYS) if (b[k] !== undefined) meta[k] = b[k];
  const ref = str(b, "in_reply_to", "ref", "parent_message_id");
  if (ref) meta.ref = ref;
  const isSend = type === "email_sent" || type === "li_message_sent" || type === "wa_message_sent";
  if (!isSend && b.send_id) meta.ref = String(b.send_id);
  return makeTouch({
    type,
    source: str(b, "source") || source,
    email: str(b, "email", "contact_email", "lead_email"),
    linkedin_url: str(b, "linkedin_url", "linkedin", "profile_url"),
    phone: str(b, "phone", "phone_number", "mobile", "whatsapp"),
    domain: str(b, "domain", "company_domain", "website"),
    name: str(b, "name") || [str(b, "first_name"), str(b, "last_name")].filter(Boolean).join(" "),
    title: str(b, "title", "job_title"),
    company: str(b, "company", "company_name"),
    campaign_id: str(b, "campaign_id", "experiment_id"),
    campaign_name: str(b, "campaign_name", "campaign"),
    step: b.step === undefined ? null : Number(b.step),
    subject: str(b, "subject"),
    text: str(b, "body", "text", "message", "transcript"),
    url: str(b, "url"),
    occurred_at: str(b, "occurred_at", "sent_at", "replied_at", "booked_at", "timestamp", "created_at"),
    external_id: str(b, "message_id", "external_id", "booking_uid", "recording_id", isSend ? "send_id" : "_"),
    meta,
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const { kind } = await ctx.params;
  if (!ingestAuthorized(req)) return NextResponse.json({ error: "Missing or wrong x-ensemble-key (header or ?key=)" }, { status: 401 });
  const type = (ALIAS[kind] ?? kind) as TouchType;
  if (!(type in TOUCH_TYPES)) return NextResponse.json({ error: `Unknown type. Use one of: ${Object.keys(TOUCH_TYPES).join(", ")}` }, { status: 404 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | Record<string, unknown>[] | null;
  if (!body) return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  const items = Array.isArray(body) ? body : [body];
  const touches = items.map((b) => toTouchInput(type, b));
  const hasId = (t: (typeof touches)[number]) => Boolean(t.email || t.linkedin_slug || t.phone || t.domain);
  const missingId = touches.filter((t) => !hasId(t)).length;
  if (missingId === touches.length) return NextResponse.json({ error: "Each event needs email, linkedin_url, phone or domain" }, { status: 400 });
  try {
    const inserted = await saveTouches(touches.filter(hasId));
    return NextResponse.json({ ok: true, received: touches.length, inserted, duplicates: touches.length - missingId - inserted, skipped_no_identifier: missingId, ids: touches.map((t) => t.id) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}

export async function GET(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const blocked = liveGuard();
  if (blocked) return NextResponse.json({ error: blocked }, { status: 403 });
  const { kind } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const days = Number(q.get("days")) || 3650;
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const [touches, accounts, assets] = await Promise.all([readTouches(since), readAccounts(), listAssets()]);
  const csv = q.get("format") === "csv";
  let table: unknown;
  if (kind === "touches") table = touches.map(({ meta, ...t }) => ({ ...t, meta: JSON.stringify(meta).slice(0, 2000) }));
  else {
    const d = buildFromTouches(touches, accounts, { assets, selfDomains: selfDomains() });
    if (kind === "all") return NextResponse.json(d);
    table = kind === "sends" ? d.sends : kind === "replies" ? d.replies : kind === "calls" ? d.calls : kind === "accounts" ? d.accounts : null;
  }
  if (!table) return NextResponse.json({ error: "Use touches, sends, replies, calls, accounts or all" }, { status: 404 });
  if (csv) return new NextResponse(toCsv(table as Record<string, unknown>[]), { headers: { "content-type": "text/csv", "content-disposition": `attachment; filename="ensemble-${kind}.csv"` } });
  return NextResponse.json(table);
}

