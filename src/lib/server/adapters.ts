/**
 * Tool webhooks → touches. One adapter per tool. Each verifies the tool's own
 * signature when a secret is configured (on top of the ?key= ingest key).
 *
 * Field paths come from each vendor's docs; where a vendor didn't document a
 * shape, the adapter reads defensively and keeps the raw ids in meta.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { makeTouch, type Touch, type TouchInput, type TranscriptSegment } from "@/lib/touches";
import { cleanReply } from "./hubspot";
import { getSecret } from "./store";

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface AdapterResult {
  touches: Touch[];
  ignored?: string;
}

const html = (h: unknown) =>
  String(h ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .trim();

function safeEq(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/* ------------------------------------------------------------------ */
/* EmailBison                                                          */
/* ------------------------------------------------------------------ */

export function emailbison(body: J): AdapterResult {
  // The test/sample endpoints wrap the real payload one or two levels deep.
  let root: J = body;
  if (!root.event && root.data?.event) root = root.data;
  if (!root.event && root.data?.payload?.event) root = root.data.payload;
  const type = String(root.event?.type ?? "").toLowerCase();
  const d: J = root.data ?? {};
  const lead: J = d.lead ?? {};
  const se: J = d.scheduled_email ?? {};
  const reply: J = d.reply ?? {};
  const li = (lead.custom_variables ?? []).find((v: J) => /linkedin/i.test(String(v?.name)) && /linkedin\.com/i.test(String(v?.value)))?.value;
  const sendRef = se.raw_message_id || (se.id ? `eb-se-${se.id}` : "");
  const base: Partial<TouchInput> = {
    source: "emailbison",
    email: lead.email || reply.from_email_address,
    linkedin_url: li,
    name: [lead.first_name, lead.last_name].filter(Boolean).join(" "),
    title: lead.title,
    company: lead.company,
    campaign_id: d.campaign?.id ? `eb-${d.campaign.id}` : "",
    campaign_name: d.campaign?.name,
  };
  const step = se.sequence_step_order ?? null;
  const variant = d.campaign?.name ? `${d.campaign.name}${se.sequence_step_variant ? ` · ${se.sequence_step_variant}` : ""}` : undefined;

  switch (type) {
    case "email_sent":
      return {
        touches: [makeTouch({ ...base, type: "email_sent", occurred_at: se.sent_at, external_id: sendRef, step, subject: se.email_subject, text: html(se.email_body), meta: { variant, sequence_step_id: se.sequence_step_id, sender: d.sender_email?.email } })],
      };
    case "email_opened":
      return { touches: [makeTouch({ ...base, type: "email_opened", occurred_at: d.campaign_event?.created_at, external_id: d.campaign_event?.id ? `eb-ce-${d.campaign_event.id}` : "", meta: { ref: sendRef } })] };
    case "lead_replied":
    case "untracked_reply_received": {
      if (reply.automated_reply) return { touches: [], ignored: "automated reply" };
      const text = cleanReply(reply.text_body || html(reply.html_body), 4000);
      return {
        touches: [makeTouch({ ...base, type: "email_replied", occurred_at: reply.date_received, external_id: reply.raw_message_id || (reply.id ? `eb-r-${reply.id}` : ""), subject: reply.email_subject, text, meta: { ref: sendRef, interested: reply.interested } })],
      };
    }
    case "email_bounced":
      return { touches: [makeTouch({ ...base, type: "email_bounced", occurred_at: d.campaign_event?.created_at ?? reply.date_received, external_id: d.campaign_event?.id ? `eb-ce-${d.campaign_event.id}` : "", meta: { ref: sendRef } })] };
    case "lead_unsubscribed":
      return { touches: [makeTouch({ ...base, type: "email_unsubscribed", occurred_at: d.campaign_event?.created_at, external_id: d.campaign_event?.id ? `eb-ce-${d.campaign_event.id}` : "", meta: { ref: sendRef } })] };
    default:
      return { touches: [], ignored: type || "unknown event" };
  }
}

/* ------------------------------------------------------------------ */
/* Cal.com                                                             */
/* ------------------------------------------------------------------ */

export function verifyCalcom(raw: string, req: Request) {
  const secret = getSecret("CALCOM_WEBHOOK_SECRET");
  if (!secret) return true;
  const got = req.headers.get("x-cal-signature-256") ?? "";
  return safeEq(got, createHmac("sha256", secret).update(raw).digest("hex"));
}

/**
 * The booker's phone from a Cal.com booking: the attendee's phoneNumber, the
 * built-in attendeePhoneNumber field, the "attendee phone" location, or a custom
 * field whose name says phone / mobile / WhatsApp. Only the booker fills the form,
 * so guests never get it. The organizer's own number (userPhone) is never used.
 */
function calBookerPhone(attendee: J | undefined, responses: J | undefined): string {
  const val = (v: unknown): string => (typeof v === "string" ? v : v && typeof v === "object" && typeof (v as J).value === "string" ? (v as J).value : "");
  if (attendee?.phoneNumber) return String(attendee.phoneNumber);
  const r: J = responses ?? {};
  if (val(r.attendeePhoneNumber)) return val(r.attendeePhoneNumber);
  const loc: J | undefined = r.location?.value && typeof r.location.value === "object" ? r.location.value : r.location;
  if (loc && loc.value === "phone" && loc.optionValue) return String(loc.optionValue);
  for (const [k, v] of Object.entries(r)) {
    const x = val(v);
    if (/phone|mobile|whats\s?app|cell/i.test(k) && x.replace(/\D/g, "").length >= 7) return x;
  }
  return "";
}

export async function calcom(body: J, selfDomains: string[]): Promise<AdapterResult> {
  const trigger = String(body.triggerEvent ?? "");
  const p: J = body.payload ?? body; // MEETING_* events arrive flat
  const uid = p.uid ?? p.bookingUid ?? "";
  const ours = (e?: string) => Boolean(e && selfDomains.some((d) => e.toLowerCase().endsWith("@" + d)));
  const guests: J[] = (p.attendees ?? p.guests ?? []).filter((a: J) => a?.email && !ours(a.email));
  const answers = Object.fromEntries(Object.entries(p.responses ?? {}).map(([k, v]) => [k, (v as J)?.value]));
  const bookerEmail = String((p.responses?.email as J)?.value ?? p.responses?.email ?? "").toLowerCase();
  const booker = guests.find((a) => String(a.email).toLowerCase() === bookerEmail) ?? guests[0];
  const bookerPhone = calBookerPhone(booker, p.responses);
  const per = (type: TouchInput["type"], who: J[], extra: Partial<TouchInput> = {}) =>
    who.map((a) =>
      // Extra guests get their own id; the booker keeps the bare uid so bookings stored before this dedupe as before.
      makeTouch({ type, source: "calcom", email: a.email, name: a.name, phone: a === booker ? bookerPhone : a.phoneNumber, external_id: a === booker ? uid : `${uid}-${String(a.email).toLowerCase()}`, occurred_at: body.createdAt ?? p.startTime, meta: { start_time: p.startTime, event_type: p.type ?? p.eventTitle, title: p.title, answers }, ...extra }),
    );

  switch (trigger) {
    case "BOOKING_CREATED":
      return { touches: per("meeting_booked", guests) };
    case "BOOKING_RESCHEDULED":
      return { touches: per("meeting_rescheduled", guests, { meta: { from_uid: p.rescheduleUid, start_time: p.startTime } }) };
    case "BOOKING_CANCELLED":
      return { touches: per("meeting_cancelled", guests, { meta: { reason: p.cancellationReason } }) };
    case "BOOKING_NO_SHOW_UPDATED":
    case "AFTER_GUESTS_CAL_VIDEO_NO_SHOW":
      return { touches: per("meeting_no_show", guests.filter((a) => a.noShow === true)) };
    case "RECORDING_TRANSCRIPTION_GENERATED": {
      const link = (p.downloadLinks?.transcription ?? []).find((l: J) => l.format === "json")?.link ?? (p.downloadLinks?.transcription ?? [])[0]?.link;
      if (!link || !/^https:\/\//.test(link)) return { touches: [], ignored: "no transcript link" };
      const segments = await fetchCalTranscript(link);
      if (!segments.length) return { touches: [], ignored: "empty transcript" };
      return { touches: per("call_transcript", guests.slice(0, 1), { external_id: `cal-rec-${uid}`, occurred_at: p.startTime, text: segments.map((s) => s.text).join(" "), meta: { segments, title: p.title } }) };
    }
    default:
      return { touches: [], ignored: trigger || "unknown trigger" };
  }
}

/** Cal Video transcript JSON (Deepgram-style utterances). Links expire, so fetch on receipt. */
async function fetchCalTranscript(link: string): Promise<TranscriptSegment[]> {
  const res = await fetch(link, { signal: AbortSignal.timeout(15000), redirect: "follow" });
  if (!res.ok) return [];
  const text = (await res.text()).slice(0, 5_000_000);
  try {
    const j = JSON.parse(text) as J;
    const utt: J[] = j.results?.utterances ?? [];
    if (utt.length) return utt.map((u) => ({ speaker: `Speaker ${u.speaker ?? "?"}`, start: u.start, text: String(u.transcript ?? "") }));
    const alt = j.results?.channels?.[0]?.alternatives?.[0]?.transcript;
    return alt ? [{ speaker: "Unknown", text: String(alt) }] : [];
  } catch {
    // VTT / txt fallback: drop cue timings
    const lines = text.split("\n").filter((l) => l.trim() && !/-->|^WEBVTT|^\d+$/.test(l.trim()));
    return lines.map((l) => {
      const m = l.match(/^<v ([^>]+)>(.*)$/) ?? l.match(/^([^:]{1,40}):\s(.*)$/);
      return m ? { speaker: m[1], text: m[2] } : { speaker: "Unknown", text: l };
    });
  }
}

/* ------------------------------------------------------------------ */
/* Fathom (Standard Webhooks signature)                                */
/* ------------------------------------------------------------------ */

export function verifyFathom(raw: string, req: Request) {
  const secret = getSecret("FATHOM_WEBHOOK_SECRET");
  if (!secret) return true;
  const id = req.headers.get("webhook-id") ?? "";
  const ts = req.headers.get("webhook-timestamp") ?? "";
  if (!id || !ts || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest("base64");
  return (req.headers.get("webhook-signature") ?? "").split(" ").some((s) => safeEq(s.replace(/^v1,/, ""), expected));
}

export function fathom(body: J, selfDomains: string[]): AdapterResult {
  const ours = (e?: string) => Boolean(e && selfDomains.some((d) => e.toLowerCase().endsWith("@" + d)));
  const invitees: J[] = (body.calendar_invitees ?? []).filter((i: J) => i?.email && (i.is_external ?? !ours(i.email)) && !ours(i.email));
  const segments: TranscriptSegment[] = (body.transcript ?? []).map((t: J) => {
    const email = t.speaker?.matched_calendar_invitee_email as string | undefined;
    return { speaker: t.speaker?.display_name ?? "Unknown", email, prospect: email ? !ours(email) : undefined, start: t.timestamp, text: String(t.text ?? "") };
  });
  if (!invitees.length) return { touches: [], ignored: "internal meeting" };
  const when = body.recording_start_time ?? body.scheduled_start_time ?? body.created_at;
  const rec = String(body.recording_id ?? body.url ?? "");
  const spoke = new Set(segments.filter((s) => s.email).map((s) => s.email!.toLowerCase()));
  const touches: Touch[] = [];
  if (segments.length)
    touches.push(makeTouch({ type: "call_transcript", source: "fathom", email: invitees[0].email, name: invitees[0].name, occurred_at: when, external_id: `fathom-${rec}`, url: body.share_url ?? body.url, text: segments.map((s) => s.text).join(" "), meta: { segments, title: body.meeting_title ?? body.title, summary: body.default_summary?.markdown_formatted } }));
  for (const i of invitees) {
    // Speaking on the recording is proof of attendance; being invited isn't.
    if (spoke.has(String(i.email).toLowerCase()) || (!spoke.size && segments.length)) touches.push(makeTouch({ type: "meeting_held", source: "fathom", email: i.email, name: i.name, occurred_at: when, external_id: `fathom-held-${rec}-${i.email}` }));
  }
  return { touches };
}

/* ------------------------------------------------------------------ */
/* Fireflies (webhook sends an id; transcript comes from GraphQL)      */
/* ------------------------------------------------------------------ */

export function verifyFireflies(raw: string, req: Request) {
  const secret = getSecret("FIREFLIES_WEBHOOK_SECRET");
  if (!secret) return true;
  return safeEq(req.headers.get("x-hub-signature") ?? "", "sha256=" + createHmac("sha256", secret).update(raw).digest("hex"));
}

export async function fireflies(body: J, selfDomains: string[]): Promise<AdapterResult> {
  const event = body.event ?? body.eventType;
  const id = body.meeting_id ?? body.meetingId;
  if (!id || !/transcribed|Transcription completed/i.test(String(event))) return { touches: [], ignored: String(event ?? "unknown") };
  const key = getSecret("FIREFLIES_API_KEY");
  if (!key) throw new Error("Fireflies webhook received, but FIREFLIES_API_KEY isn't set, so the transcript can't be fetched.");
  const q = `query T($id: String!) { transcript(id: $id) { id title date organizer_email participants meeting_attendees { displayName email name } sentences { speaker_name text start_time } } }`;
  const res = await fetch("https://api.fireflies.ai/graphql", { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ query: q, variables: { id } }), signal: AbortSignal.timeout(20000) });
  const j = (await res.json()) as J;
  const t: J | undefined = j.data?.transcript;
  if (!t) throw new Error(j.errors?.[0]?.message ?? "Fireflies returned no transcript");
  return firefliesTranscript(t, String(id), selfDomains);
}

/** Map a Fireflies transcript object (from GraphQL or a Composio trigger) to touches. */
export function firefliesTranscript(t: J, id: string, selfDomains: string[]): AdapterResult {
  const ours = (e?: string) => Boolean(e && selfDomains.some((d) => e.toLowerCase().endsWith("@" + d)));
  const attendees: J[] = t.meeting_attendees ?? [];
  const emailOfName = new Map<string, string>();
  for (const a of attendees) for (const n of [a.displayName, a.name]) if (n && a.email) emailOfName.set(String(n).toLowerCase(), a.email);
  const external: string[] = [...new Set([...(t.participants ?? []), ...attendees.map((a) => a.email)].filter((e: string) => e && !ours(e)))];
  if (!external.length) return { touches: [], ignored: "internal meeting" };
  const hostish = (t.organizer_email as string) || "";
  const segments: TranscriptSegment[] = (t.sentences ?? []).map((s: J) => {
    const email = emailOfName.get(String(s.speaker_name ?? "").toLowerCase());
    return { speaker: s.speaker_name ?? "Unknown", email, prospect: email ? !ours(email) && email !== hostish : undefined, start: s.start_time, text: String(s.text ?? "") };
  });
  const when = typeof t.date === "number" ? new Date(t.date).toISOString() : t.date;
  const touches = [
    makeTouch({ type: "call_transcript", source: "fireflies", email: external[0], occurred_at: when, external_id: `ff-${id}`, text: segments.map((s) => s.text).join(" "), meta: { segments, title: t.title } }),
    ...external.map((e) => makeTouch({ type: "meeting_held", source: "fireflies", email: e, occurred_at: when, external_id: `ff-held-${id}-${e}` })),
  ];
  return { touches };
}

/* ------------------------------------------------------------------ */
/* HeyReach (LinkedIn)                                                 */
/* ------------------------------------------------------------------ */

export function heyreach(body: J): AdapterResult {
  const type = String(body.event_type ?? "").toUpperCase();
  const lead: J = body.lead ?? {};
  const base: Partial<TouchInput> = {
    source: "heyreach",
    email: lead.email_address,
    linkedin_url: lead.profile_url,
    domain: lead.company_url,
    name: lead.full_name ?? [lead.first_name, lead.last_name].filter(Boolean).join(" "),
    title: lead.position,
    company: lead.company_name,
    campaign_id: body.campaign?.id ? `hr-${body.campaign.id}` : "",
    campaign_name: body.campaign?.name,
    occurred_at: body.timestamp,
  };
  const msgs: J[] = [...(body.recent_messages ?? []), ...(body.recent_inmails ?? [])].sort((a, b) => String(a.creation_time).localeCompare(String(b.creation_time)));
  const last = (reply: boolean) => [...msgs].reverse().find((m) => Boolean(m.is_reply) === reply && (m.message || m.message_type));
  const conv = body.conversation_id ?? lead.profile_url ?? "";
  switch (type) {
    case "CONNECTION_REQUEST_SENT":
      return { touches: [makeTouch({ ...base, type: "li_connect_sent", text: body.connection_message ?? "", external_id: `hr-cs-${lead.id ?? lead.profile_url}-${body.campaign?.id ?? ""}` })] };
    case "CONNECTION_REQUEST_ACCEPTED":
      return { touches: [makeTouch({ ...base, type: "li_connect_accepted", external_id: `hr-ca-${lead.id ?? lead.profile_url}` })] };
    case "MESSAGE_SENT":
    case "INMAIL_SENT": {
      const m = last(false);
      if (!m) return { touches: [], ignored: "no message text" };
      return { touches: [makeTouch({ ...base, type: "li_message_sent", occurred_at: m.creation_time ?? body.timestamp, text: m.message || `[${m.message_type}]`, subject: m.subject, external_id: `hr-m-${conv}-${m.creation_time}`, meta: { inmail: type === "INMAIL_SENT" } })] };
    }
    case "MESSAGE_REPLY_RECEIVED":
    case "INMAIL_REPLY_RECEIVED":
    case "EVERY_MESSAGE_REPLY_RECEIVED": {
      const m = last(true);
      if (!m) return { touches: [], ignored: "no reply text" };
      // Keyed on the message itself, so "first reply" and "every reply" events for the same message dedupe.
      return { touches: [makeTouch({ ...base, type: "li_replied", occurred_at: m.creation_time ?? body.timestamp, text: m.message || `[${m.message_type}]`, external_id: `hr-r-${conv}-${m.creation_time}`, meta: { inmail: Boolean(body.is_inmail) } })] };
    }
    case "VIEWED_PROFILE":
      return { touches: [makeTouch({ ...base, type: "li_profile_viewed", external_id: `hr-v-${lead.id ?? lead.profile_url}-${body.timestamp}` })] };
    default:
      return { touches: [], ignored: type || "unknown event" };
  }
}

/* ------------------------------------------------------------------ */
/* Lemlist (email + LinkedIn)                                          */
/* ------------------------------------------------------------------ */

const LEMLIST_MAP: Record<string, TouchInput["type"]> = {
  emailsSent: "email_sent",
  emailsOpened: "email_opened",
  emailsClicked: "email_clicked",
  emailsReplied: "email_replied",
  emailsBounced: "email_bounced",
  emailsUnsubscribed: "email_unsubscribed",
  linkedinInviteDone: "li_connect_sent",
  linkedinInviteAccepted: "li_connect_accepted",
  linkedinSent: "li_message_sent",
  linkedinReplied: "li_replied",
  linkedinVisitDone: "li_profile_viewed",
};

export function lemlist(body: J): AdapterResult {
  const type = LEMLIST_MAP[String(body.type)];
  if (!type) return { touches: [], ignored: String(body.type ?? "unknown event") };
  const raw = String(body.text ?? "");
  const text = type === "email_replied" || type === "li_replied" ? cleanReply(/<[a-z]/i.test(raw) ? html(raw) : raw, 4000) : /<[a-z]/i.test(raw) ? html(raw) : raw;
  return {
    touches: [
      makeTouch({
        type,
        source: "lemlist",
        email: body.leadEmail ?? body.email,
        linkedin_url: body.linkedinUrl,
        domain: body.companyDomain,
        name: [body.leadFirstName ?? body.firstName, body.leadLastName ?? body.lastName].filter(Boolean).join(" "),
        title: body.jobTitle,
        company: body.leadCompanyName ?? body.companyName,
        campaign_id: body.campaignId ? `lm-${body.campaignId}` : "",
        campaign_name: body.campaignName,
        step: typeof body.sequenceStep === "number" ? body.sequenceStep + 1 : null,
        subject: body.subject,
        text,
        occurred_at: body.createdAt,
        external_id: body._id ?? body.messageId,
        meta: { ref: body.emailId ?? "", step_id: body.stepId },
      }),
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Pulled through Composio tools (shapes follow each vendor's API)     */
/* ------------------------------------------------------------------ */

/** Lemlist GET /activities?version=v2 rows carry the lead under lead.variables. */
export function lemlistActivity(a: J): AdapterResult {
  const v: J = a.lead?.variables ?? a.lead ?? {};
  return lemlist({
    ...a,
    leadEmail: a.leadEmail ?? v.email,
    linkedinUrl: a.linkedinUrl ?? v.linkedinUrl,
    companyDomain: a.companyDomain ?? v.companyDomain,
    jobTitle: a.jobTitle ?? v.jobTitle,
    leadFirstName: a.leadFirstName ?? v.firstName,
    leadLastName: a.leadLastName ?? v.lastName,
    leadCompanyName: a.leadCompanyName ?? v.companyName,
  });
}

/** HeyReach GetConversations: one conversation → a touch per message. */
export function heyreachConversation(c: J): AdapterResult {
  const p: J = c.correspondentProfile ?? {};
  const base: Partial<TouchInput> = {
    source: "heyreach",
    email: p.emailAddress,
    linkedin_url: p.profileUrl,
    name: [p.firstName, p.lastName].filter(Boolean).join(" "),
    title: p.position,
    company: p.companyName,
    campaign_id: c.campaignId ? `hr-${c.campaignId}` : "",
  };
  const touches = (c.messages ?? [])
    .filter((m: J) => m?.createdAt)
    .map((m: J) => {
      const mine = String(m.sender ?? "").toUpperCase() === "ME";
      return makeTouch({ ...base, type: mine ? "li_message_sent" : "li_replied", occurred_at: m.createdAt, text: m.body ?? "", subject: m.subject, external_id: `${mine ? "hr-m" : "hr-r"}-${c.id}-${m.createdAt}`, meta: { inmail: Boolean(m.isInMail) } });
    });
  return { touches };
}

/** Cal.com v2 booking → booked / cancelled / no-show per external attendee. */
export function calBooking(b: J, selfDomains: string[]): AdapterResult {
  const ours = (e?: string) => Boolean(e && selfDomains.some((d) => e.toLowerCase().endsWith("@" + d)));
  const guests: J[] = (b.attendees ?? []).filter((a: J) => a?.email && !ours(a.email));
  const uid = String(b.uid ?? b.id ?? "");
  const start = b.start ?? b.startTime;
  const touches: Touch[] = [];
  for (const a of guests) {
    const phone = a === guests[0] ? calBookerPhone(a, b.bookingFieldsResponses ?? b.responses) : a.phoneNumber;
    const base = { source: "calcom", email: a.email, name: a.name, phone, external_id: a === guests[0] ? uid : `${uid}-${String(a.email).toLowerCase()}`, meta: { start_time: start, title: b.title } };
    touches.push(makeTouch({ ...base, type: "meeting_booked", occurred_at: b.createdAt ?? start }));
    if (/cancel/i.test(String(b.status))) touches.push(makeTouch({ ...base, type: "meeting_cancelled", occurred_at: b.cancelledAt ?? b.updatedAt ?? start }));
    if (a.absent === true || a.noShow === true) touches.push(makeTouch({ ...base, type: "meeting_no_show", occurred_at: b.end ?? start }));
  }
  return { touches };
}

/** A Composio trigger message: route on the trigger slug prefix. */
export async function composioTrigger(body: J, selfDomains: string[]): Promise<AdapterResult> {
  const slug = String(body.metadata?.trigger_slug ?? body.data?.trigger_slug ?? "");
  const data: J = body.data ?? {};
  if (body.type && body.type !== "composio.trigger.message") return { touches: [], ignored: String(body.type) };
  if (slug.startsWith("FATHOM_")) return fathom(data.meeting ?? data, selfDomains);
  if (slug.startsWith("FIREFLIES_")) {
    const t: J = data.transcript ?? data;
    if (Array.isArray(t.sentences)) return firefliesTranscript(t, String(t.id ?? ""), selfDomains);
    if (t.id) return fireflies({ event: "meeting.transcribed", meeting_id: t.id }, selfDomains);
  }
  return { touches: [], ignored: slug || "unknown trigger" };
}

/* ------------------------------------------------------------------ */
/* Unipile (LinkedIn + WhatsApp through one API)                       */
/* ------------------------------------------------------------------ */
/*
 * Two Unipile webhooks point here:
 *   source "messaging" → message_received (sent AND received messages, any device)
 *   source "users"     → new_relation (LinkedIn invite accepted; can lag up to ~8 h)
 * Unipile doesn't sign webhooks. Authenticate by adding the header
 * x-ensemble-key: <ingest key> when creating the webhook (its `headers` option).
 *
 * Direction: the docs say to compare account_info.user_id with
 * sender.attendee_provider_id. If an account doesn't report user_id, list your own
 * provider ids in UNIPILE_SELF_IDS (comma-separated).
 *
 * LinkedIn: messaging payloads identify people by LinkedIn's internal member id
 * (ACoAA…), not the public /in/ slug. It's kept as meta.li_provider_id, which the
 * identity graph matches on; new_relation events carry both ids and link them.
 *
 * WhatsApp: the person is read from attendee_provider_id (447700900123@s.whatsapp.net)
 * or a phone field if present. Group chats are skipped. Unipile's docs don't show a
 * WhatsApp payload, so this path is untested against a live account.
 */

const LI_MEMBER_ID = /^AC[A-Za-z0-9_-]{10,}$/;

function unipileLinkedIn(url?: string, providerId?: string): Partial<TouchInput> {
  const slug = String(url ?? "").match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1] ?? "";
  let decoded = slug;
  try { decoded = decodeURIComponent(slug); } catch { /* keep raw */ }
  const publicSlug = slug && !LI_MEMBER_ID.test(decoded) ? url : "";
  const pid = providerId || (slug && LI_MEMBER_ID.test(slug) ? slug : "");
  return { linkedin_url: publicSlug || undefined, meta: pid ? { li_provider_id: pid } : {} };
}

export function unipile(body: J): AdapterResult {
  const event = String(body.event ?? "");
  const type = String(body.account_type ?? body.account_info?.type ?? "").toUpperCase();

  if (event === "new_relation") {
    if (type && type !== "LINKEDIN") return { touches: [], ignored: `new_relation on ${type}` };
    const li = unipileLinkedIn(body.user_profile_url, body.user_provider_id);
    const linkedin_url = body.user_public_identifier ? `https://www.linkedin.com/in/${body.user_public_identifier}` : li.linkedin_url;
    return {
      touches: [makeTouch({ type: "li_connect_accepted", source: "unipile", name: body.user_full_name, linkedin_url, meta: { ...li.meta, account_id: body.account_id }, external_id: `up-rel-${body.account_id}-${body.user_provider_id}` })],
    };
  }
  if (event !== "message_received") return { touches: [], ignored: event || "unknown event" };
  if (type !== "LINKEDIN" && type !== "WHATSAPP") return { touches: [], ignored: `channel ${type || "unknown"}` };

  const sender: J = body.sender ?? {};
  const attendees: J[] = body.attendees ?? [];
  const self = new Set([body.account_info?.user_id, ...String(getSecret("UNIPILE_SELF_IDS") ?? "").split(",")].map((v) => String(v ?? "").trim()).filter(Boolean));
  const mine = body.is_sender === true || self.has(String(sender.attendee_provider_id ?? ""));
  const others = attendees.filter((a) => a?.attendee_provider_id && a.attendee_provider_id !== sender.attendee_provider_id && !self.has(String(a.attendee_provider_id)));
  if (others.length > 1 || /@g\.us$/i.test(String(body.chat_id ?? "")) || others.some((a) => /@g\.us$/i.test(String(a.attendee_provider_id)))) return { touches: [], ignored: "group chat" };
  const them: J = mine ? others[0] ?? {} : sender;
  if (!them.attendee_provider_id) return { touches: [], ignored: "no counterpart" };

  const text = cleanReply(String(body.message ?? "") || (body.attachments?.length ? `[${body.attachments[0]?.type ?? "attachment"}]` : ""), 4000);
  const common = { source: "unipile", name: them.attendee_name, occurred_at: body.timestamp, external_id: `up-${body.message_id ?? `${body.chat_id}-${body.timestamp}`}`, text };
  if (type === "LINKEDIN") {
    const li = unipileLinkedIn(them.attendee_profile_url, them.attendee_provider_id);
    return { touches: [makeTouch({ ...common, ...li, type: mine ? "li_message_sent" : "li_replied", meta: { ...li.meta, chat_id: body.chat_id, account_id: body.account_id } })] };
  }
  const phone = them.attendee_phone_number ?? them.phone_number ?? them.attendee_provider_id;
  return { touches: [makeTouch({ ...common, type: mine ? "wa_message_sent" : "wa_replied", phone, meta: { chat_id: body.chat_id, account_id: body.account_id, provider_id: them.attendee_provider_id } })] };
}
