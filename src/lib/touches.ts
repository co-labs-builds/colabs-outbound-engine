/**
 * One timeline. Every signal from every tool lands as a Touch: raw, append-only,
 * deduped by id. Everything else (sends, replies, funnels, outcomes) is derived
 * from touches on read, so a new derivation never needs a re-import.
 */
import { fnv1a, linkedinSlug, rootDomain, safeId } from "@/lib/engine";

export const TOUCH_TYPES = {
  // email
  email_sent: { channel: "email", label: "Email sent" },
  email_opened: { channel: "email", label: "Email opened" },
  email_clicked: { channel: "email", label: "Link clicked" },
  email_replied: { channel: "email", label: "Email reply" },
  email_bounced: { channel: "email", label: "Bounced" },
  email_unsubscribed: { channel: "email", label: "Unsubscribed" },
  // assets (tracked attachment links)
  asset_viewed: { channel: "asset", label: "Attachment opened" },
  // linkedin
  li_connect_sent: { channel: "linkedin", label: "Connection request sent" },
  li_connect_accepted: { channel: "linkedin", label: "Connection accepted" },
  li_message_sent: { channel: "linkedin", label: "LinkedIn message sent" },
  li_replied: { channel: "linkedin", label: "LinkedIn reply" },
  li_profile_viewed: { channel: "linkedin", label: "Profile viewed" },
  // whatsapp
  wa_message_sent: { channel: "whatsapp", label: "WhatsApp message sent" },
  wa_replied: { channel: "whatsapp", label: "WhatsApp reply" },
  // website
  site_visit: { channel: "web", label: "Website visit" },
  // meetings
  meeting_booked: { channel: "meeting", label: "Meeting booked" },
  meeting_rescheduled: { channel: "meeting", label: "Meeting rescheduled" },
  meeting_cancelled: { channel: "meeting", label: "Meeting cancelled" },
  meeting_held: { channel: "meeting", label: "Showed up" },
  meeting_no_show: { channel: "meeting", label: "No-show" },
  // calls
  call_transcript: { channel: "call", label: "Call transcript" },
} as const;

export type TouchType = keyof typeof TOUCH_TYPES;
export type Channel = (typeof TOUCH_TYPES)[TouchType]["channel"];

export interface TranscriptSegment {
  speaker: string;
  email?: string;
  /** true when the speaker is on the prospect side (not your team) */
  prospect?: boolean;
  start?: number;
  text: string;
}

export interface Touch {
  id: string;
  type: TouchType;
  channel: Channel;
  occurred_at: string;
  source: string;
  email: string;
  linkedin_slug: string;
  /** E.164 phone (+15551234567), from WhatsApp, enrichment, CRM or form fills */
  phone: string;
  domain: string;
  name: string;
  title: string;
  company: string;
  campaign_id: string;
  campaign_name: string;
  step: number | null;
  subject: string;
  text: string;
  url: string;
  /** Source-side id of this message/booking/recording, for dedupe and threading. */
  external_id: string;
  /** Free-form extras: tags, attachment pain, transcript segments, booking answers, user agent… */
  meta: Record<string, unknown>;
}

export type TouchInput = Partial<Omit<Touch, "type" | "channel">> & { type: TouchType; linkedin_url?: string };

const s = (v: unknown) => safeId(v);

/**
 * Phone → E.164. Numbers with a country code (+44…, 0044…, WhatsApp ids like
 * 447700900123@s.whatsapp.net) pass through. A bare national number only gets a
 * country code when ENSEMBLE_DEFAULT_COUNTRY_CODE is set (e.g. "1"), so a
 * number is never guessed into the wrong country. Group ids (@g.us) are rejected.
 */
export function normalizePhone(v: unknown): string {
  const raw = s(v).trim();
  if (!raw || /@g\.us$/i.test(raw)) return "";
  const intl = /^\+|^00/.test(raw) || /@(s\.whatsapp\.net|c\.us)$/i.test(raw);
  let digits = raw.replace(/@.*$/, "").replace(/\D/g, "");
  if (raw.startsWith("00")) digits = digits.slice(2);
  if (!intl) {
    const cc = (process.env.ENSEMBLE_DEFAULT_COUNTRY_CODE ?? "").replace(/\D/g, "");
    if (!cc) return "";
    digits = digits.replace(/^0+/, "");
    if (!(digits.startsWith(cc) && digits.length > 10)) digits = cc + digits;
  }
  return digits.length >= 8 && digits.length <= 15 ? "+" + digits : "";
}

/** Normalize identifiers and build a deterministic id so replays of the same webhook dedupe. */
export function makeTouch(t: TouchInput): Touch {
  const email = s(t.email).toLowerCase();
  const linkedin_slug = linkedinSlug(t.linkedin_slug || t.linkedin_url);
  const domain = rootDomain(t.domain || email);
  const phone = normalizePhone(t.phone);
  const occurred = t.occurred_at && !isNaN(Date.parse(t.occurred_at)) ? new Date(t.occurred_at).toISOString() : new Date().toISOString();
  const external_id = s(t.external_id);
  const who = email || linkedin_slug || phone || domain;
  const id = t.id || `${t.type}:${fnv1a([t.source ?? "", external_id || `${who}|${occurred}|${(t.text ?? "").slice(0, 80)}`].join("|"))}`;
  return {
    id,
    type: t.type,
    channel: TOUCH_TYPES[t.type].channel,
    occurred_at: occurred,
    source: s(t.source) || "webhook",
    email,
    linkedin_slug,
    phone,
    domain,
    name: s(t.name),
    title: s(t.title),
    company: s(t.company),
    campaign_id: s(t.campaign_id),
    campaign_name: s(t.campaign_name),
    step: t.step === null || t.step === undefined || isNaN(Number(t.step)) ? null : Number(t.step),
    subject: s(t.subject),
    text: (t.text ?? "").toString().slice(0, 200_000),
    url: s(t.url),
    external_id,
    meta: t.meta ?? {},
  };
}

type IdentityLink = { email?: string; linkedin_slug?: string; phone?: string; meta?: Record<string, unknown> };

/**
 * Identity resolution: people show up by email in one tool, by LinkedIn in
 * another and by phone on WhatsApp. Any record that carries two identifiers
 * links them, and links chain. LinkedIn matches on the public slug and on the
 * internal member id (meta.li_provider_id) that Unipile reports. Names are never
 * used. Returns touch.id → person id.
 */
export function resolvePeople(touches: Touch[], extraLinks: IdentityLink[] = []) {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!;
    let c = x;
    while (parent.get(c) && parent.get(c) !== r) {
      const n = parent.get(c)!;
      parent.set(c, r);
      c = n;
    }
    return r;
  };
  const add = (x: string) => {
    if (!parent.has(x)) parent.set(x, x);
  };
  const union = (a: string, b: string) => {
    add(a);
    add(b);
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  const keysOf = (t: IdentityLink) => {
    const pid = typeof t.meta?.li_provider_id === "string" ? t.meta.li_provider_id : "";
    return [t.email ? `e:${t.email}` : "", t.linkedin_slug ? `l:${t.linkedin_slug}` : "", t.phone ? `p:${t.phone}` : "", pid ? `lp:${pid}` : ""].filter(Boolean);
  };
  for (const t of [...touches, ...extraLinks]) {
    const k = keysOf(t);
    k.forEach(add);
    for (let i = 1; i < k.length; i++) union(k[0], k[i]);
  }
  const personOf = new Map<string, string>();
  for (const t of touches) {
    const k = keysOf(t);
    personOf.set(t.id, k.length ? find(k[0]) : t.domain ? `d:${t.domain}` : `x:${t.id}`);
  }
  return personOf;
}
