/**
 * Touches → the joined dataset Insights mines.
 *
 * Per person (email and LinkedIn merged), touches are ordered in time. Each
 * outbound message (email or LinkedIn) owns the window until the next one, and
 * everything that happens in that window is credited to it: opens, clicks,
 * attachment views, site visits, replies, bookings. Show-ups attach to their
 * booking, call transcripts to the person and the send that earned the call.
 */
import { classifyReply } from "./engine";
import { functionOf, localTime, replyFeatures, sendFingerprint, seniorityOf } from "./features";
import { mineCall, prospectText } from "./language";
import type { Account, CallRecord, Dataset, ReplyEvent, SendEvent } from "./schema";
import { resolvePeople, type Touch, type TranscriptSegment } from "./touches";

export interface AssetRef {
  id: string;
  label: string;
  pain: string;
}

const POSITIVE = ["positive_meeting", "interested_send_workflows", "referral_redirect"];
const MEETING_WINDOW = 45 * 864e5;
const SEND_TYPES = new Set(["email_sent", "li_message_sent", "wa_message_sent"]);
const REPLY_CHANNEL: Record<string, "email" | "linkedin" | "whatsapp"> = { email_replied: "email", li_replied: "linkedin", wa_replied: "whatsapp" };
const CHANNEL_LABEL = { email: "Email", linkedin: "LinkedIn", whatsapp: "WhatsApp" } as const;
const sendChannel = (c: string) => (c === "linkedin" || c === "whatsapp" ? c : "email");
const ASSET_LINK = /\/a\/([a-z0-9]{6,16})\b/i;

/**
 * Campaign naming convention: "Persona · Angle · Proof" (also accepts " | ").
 * Not " / ", because personas like "Founder / CEO" contain it.
 * Lets tools that only send a campaign name (EmailBison, Lemlist, HeyReach) still tag
 * every send with its persona and angle. Explicit meta.icp / meta.angle always win.
 */
export function parseCampaignName(name: string): { icp?: string; angle?: string; proof?: string } {
  const parts = name.split(/\s+[·|]\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return {};
  return { icp: parts[0], angle: parts[1], proof: parts[2] };
}

export interface TimelineMeta {
  touches: number;
  people: number;
  byType: Record<string, number>;
  unattributedBookings: number;
  unmatchedReplies: number;
}

export function buildFromTouches(
  touches: Touch[],
  accounts: Account[],
  opts: { assets?: AssetRef[]; selfDomains?: string[] } = {},
): Dataset & { meta: TimelineMeta } {
  const selfDomains = opts.selfDomains ?? [];
  const assets = new Map((opts.assets ?? []).map((a) => [a.id, a]));
  const acctByDomain = new Map(accounts.map((a) => [a.root_domain, a]));
  const personOf = resolvePeople(touches);
  const t = (x: Touch) => Date.parse(x.occurred_at);

  const byPerson = new Map<string, Touch[]>();
  for (const x of [...touches].sort((a, b) => t(a) - t(b))) {
    const p = personOf.get(x.id)!;
    if (!byPerson.has(p)) byPerson.set(p, []);
    byPerson.get(p)!.push(x);
  }

  // Company-level site visits (visitor tools often only know the company).
  const visitsByDomain = new Map<string, number[]>();
  for (const x of touches) if (x.type === "site_visit" && x.domain) (visitsByDomain.get(x.domain) ?? visitsByDomain.set(x.domain, []).get(x.domain)!).push(t(x));

  const sends: SendEvent[] = [];
  const replies: ReplyEvent[] = [];
  const calls: CallRecord[] = [];
  let unattributedBookings = 0;
  let unmatchedReplies = 0;

  for (const [person, list] of byPerson) {
    const profile = {
      title: [...list].reverse().find((x) => x.title)?.title ?? "",
      company: [...list].reverse().find((x) => x.company)?.company ?? "",
      domain: [...list].reverse().find((x) => x.domain && !selfDomains.includes(x.domain))?.domain ?? "",
    };
    const acct = acctByDomain.get(profile.domain);
    const out = list.filter((x) => SEND_TYPES.has(x.type));
    if (!out.length) {
      if (list.some((x) => x.type === "meeting_booked")) unattributedBookings++;
      continue;
    }

    const rows = out.map((x, i) => {
      const start = t(x);
      const end = i + 1 < out.length ? t(out[i + 1]) : Infinity;
      const body = x.text;
      const fp = sendFingerprint({ body, subject: x.subject, company: acct?.company ?? profile.company, evidence: acct?.tech_stack });
      const assetId = (x.meta.asset_id as string) || body.match(ASSET_LINK)?.[1] || "";
      const asset = assets.get(assetId);
      const channelsSoFar = new Set<string>(list.filter((y) => t(y) <= start && (SEND_TYPES.has(y.type) || y.type === "li_connect_sent")).map((y) => CHANNEL_LABEL[sendChannel(y.channel)]));
      const title = x.title || profile.title;
      const named = parseCampaignName(x.campaign_name);
      const s: SendEvent = {
        send_id: x.id,
        experiment_id: x.campaign_id || x.campaign_name || "untagged",
        variant: (x.meta.variant as string) || x.campaign_name || "untagged",
        icp: (x.meta.icp as string) || named.icp || "untagged",
        root_domain: profile.domain,
        contact_key: person,
        sent_at: x.occurred_at,
        ...localTime(x.occurred_at, acct?.hq_timezone),
        step: x.step ?? i + 1,
        title,
        seniority: seniorityOf(title),
        function: functionOf(title),
        subject_words: fp.subject_words,
        word_count: fp.word_count,
        question_count: fp.question_count,
        angle: (x.meta.angle as string) || named.angle || fp.angle,
        framework: (x.meta.framework as string) || fp.framework,
        cta_type: (x.meta.cta_type as string) || fp.cta_type,
        personalization_depth: fp.personalization_depth,
        cliche_hits: fp.cliche_hits,
        attachment_type: asset ? asset.label : (x.meta.attachment_type as string) || named.proof || "None",
        attachment_pain: asset ? asset.pain || "Untagged" : (x.meta.attachment_pain as string) || ((x.meta.attachment_type as string) ? "Untagged" : "None"),
        replied: false,
        positive: false,
        meeting_booked: false,
        channel: sendChannel(x.channel),
        person_id: person,
        opened: false,
        clicked: false,
        asset_viewed: false,
        li_connected: list.some((y) => y.type === "li_connect_accepted" && t(y) <= start),
        site_visit: false,
        sender: String(x.meta.sender ?? x.meta.sender_email ?? x.meta.owner ?? x.meta.account_id ?? "").toLowerCase() || "Unknown",
        channel_mix: ["Email", "LinkedIn", "WhatsApp"].filter((c) => channelsSoFar.has(c)).join(" + ") || "Email",
        prior_touches: list.filter((y) => t(y) < start && (SEND_TYPES.has(y.type) || y.type === "li_connect_sent")).length,
        meeting_held: false,
        meeting_no_show: false,
      };
      return { s, x, start, end };
    });
    const byExternal = new Map(rows.filter((r) => r.x.external_id).map((r) => [r.x.external_id, r]));
    const windowOf = (time: number, channel?: string) => {
      const ref = rows.filter((r) => r.start <= time && (!channel || r.s.channel === channel));
      return ref.at(-1) ?? rows.filter((r) => r.start <= time).at(-1);
    };

    // Engagement
    for (const y of list) {
      const time = t(y);
      const ref = (y.meta.ref as string) || "";
      const r = (ref && byExternal.get(ref)) || null;
      if (y.type === "email_opened") {
        const w = r ?? windowOf(time, "email");
        if (w) w.s.opened = true;
      }
      if (y.type === "email_clicked") {
        const w = r ?? windowOf(time, "email");
        if (w) w.s.clicked = w.s.opened = true;
      }
      if (y.type === "asset_viewed") {
        const w = (y.meta.send_id ? rows.find((q) => q.s.send_id === y.meta.send_id) : undefined) || r || windowOf(time);
        if (w) {
          w.s.asset_viewed = true;
          if (w.s.channel === "email") w.s.clicked = w.s.opened = true;
          if (w.s.attachment_type === "None" && y.meta.asset_label) {
            w.s.attachment_type = String(y.meta.asset_label);
            w.s.attachment_pain = String(y.meta.asset_pain || "Untagged");
          }
        }
      }
      if (y.type === "site_visit") {
        const w = windowOf(time);
        if (w && time < w.end) w.s.site_visit = true;
      }
    }
    for (const r of rows) {
      const v = visitsByDomain.get(profile.domain);
      if (v?.some((time) => time >= r.start && time < r.end)) r.s.site_visit = true;
    }

    // Replies: first reply per send, preferring the same channel.
    for (const y of list.filter((z) => z.type in REPLY_CHANNEL)) {
      const ch = REPLY_CHANNEL[y.type];
      const ref = (y.meta.ref as string) || "";
      const w = (ref && byExternal.get(ref)) || windowOf(t(y), ch);
      if (!w || !y.text) {
        unmatchedReplies++;
        continue;
      }
      if (w.s.replied) continue;
      const cls = classifyReply(y.text);
      const f = replyFeatures(y.text, w.x.text, w.s.sent_at, y.occurred_at);
      w.s.replied = true;
      w.s.positive = POSITIVE.includes(cls.reply_classification);
      replies.push({
        reply_id: y.id,
        send_id: w.s.send_id,
        replied_at: y.occurred_at,
        hours_to_reply: f.hours_to_reply ?? 0,
        classification: (y.meta.classification as string) || cls.reply_classification,
        sentiment_score: f.sentiment_score,
        sentiment: f.sentiment,
        tone: f.tone,
        word_count: f.word_count,
        questions: f.questions,
        question_themes: f.question_themes,
        key_phrases: f.key_phrases,
        mirrored_terms: f.mirrored_terms,
        text: y.text,
      });
    }

    // Meetings: booking → latest send within 45 days; held / no-show → that booking.
    const bookingSend = new Map<string, (typeof rows)[number]>();
    for (const y of list.filter((z) => z.type === "meeting_booked")) {
      const w = rows.filter((r) => r.start <= t(y) && t(y) - r.start <= MEETING_WINDOW).at(-1);
      if (!w) {
        unattributedBookings++;
        continue;
      }
      w.s.meeting_booked = w.s.positive = true;
      bookingSend.set(y.external_id || y.id, w);
    }
    for (const y of list.filter((z) => z.type === "meeting_held" || z.type === "meeting_no_show")) {
      const w = bookingSend.get(y.external_id) ?? [...bookingSend.values()].at(-1);
      if (!w) continue;
      if (y.type === "meeting_held") {
        w.s.meeting_held = true;
        w.s.meeting_no_show = false;
      } else if (!w.s.meeting_held) w.s.meeting_no_show = true;
    }
    // A reply that books a call counts as booked even before the calendar event arrives.
    for (const r of rows) if (replies.find((q) => q.send_id === r.s.send_id)?.classification === "positive_meeting") r.s.meeting_booked = r.s.positive = true;

    // Calls
    for (const y of list.filter((z) => z.type === "call_transcript")) {
      const text = prospectText(y.meta.segments as TranscriptSegment[] | undefined, y.text, selfDomains);
      const w = rows.filter((r) => r.start <= t(y)).at(-1);
      if (w && !w.s.meeting_no_show) w.s.meeting_held = true;
      calls.push({
        call_id: y.id,
        occurred_at: y.occurred_at,
        person_id: person,
        root_domain: profile.domain,
        company: acct?.company ?? profile.company,
        title: profile.title,
        send_id: w?.s.send_id ?? null,
        ...mineCall(text),
      });
    }

    sends.push(...rows.map((r) => r.s));
  }

  const byType: Record<string, number> = {};
  for (const x of touches) byType[x.type] = (byType[x.type] ?? 0) + 1;

  return {
    accounts,
    sends,
    replies,
    calls,
    meta: { touches: touches.length, people: byPerson.size, byType, unattributedBookings, unmatchedReplies },
  };
}
