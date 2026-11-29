import type { Campaign } from "@/data/mockExperiments";
import { canonicalKeys, classifyReply, type ReplyClass } from "@/lib/engine";
import { angleFor, buildWriteback, type ReplyView } from "@/lib/views";
import type { HsObject, InboundEmail } from "./hubspot";

const POSITIVE: ReplyClass[] = ["positive_meeting", "interested_send_workflows", "referral_redirect"];
const WEEK = 7 * 24 * 3600 * 1000;

const mode = (vals: (string | null | undefined)[]) => {
  const counts = new Map<string, number>();
  for (const v of vals) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
};
const ts = (v?: string | null) => (v ? new Date(isNaN(Number(v)) ? v : Number(v)).getTime() : NaN);

function replied(p: Record<string, string | null>) {
  const intent = p.ensemble_last_reply_intent;
  if (intent) return intent !== "auto_reply";
  const r = ts(p.hs_sales_email_last_replied);
  const s = ts(p.ensemble_sent_at);
  return Number.isFinite(r) && (!Number.isFinite(s) || r >= s);
}

function booked(p: Record<string, string | null>) {
  if (p.ensemble_meeting_booked === "true") return true;
  const m = ts(p.engagements_last_meeting_booked);
  const s = ts(p.ensemble_sent_at);
  return Number.isFinite(m) && Number.isFinite(s) && m >= s;
}

/** Roll HubSpot contacts up into the same Campaign shape the demo uses. */
export function buildCampaigns(contacts: HsObject[]): Campaign[] {
  const groups = new Map<string, HsObject[]>();
  for (const c of contacts) {
    const id = c.properties.ensemble_experiment_id?.trim();
    if (!id) continue;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(c);
  }
  return [...groups.entries()].map(([id, cs]) => {
    const props = cs.map((c) => c.properties);
    const sentTimes = props.map((p) => ts(p.ensemble_sent_at)).filter(Number.isFinite);
    const start = sentTimes.length ? Math.min(...sentTimes) : Date.now();
    const weeks = Math.max(2, Math.min(8, Math.ceil((Date.now() - start) / WEEK)));
    const weeklyReply = Array.from({ length: weeks }, (_, w) => {
      const cohort = props.filter((p) => {
        const t = ts(p.ensemble_sent_at);
        return Number.isFinite(t) && Math.floor((t - start) / WEEK) === w;
      });
      return cohort.length ? (cohort.filter(replied).length / cohort.length) * 100 : 0;
    });
    const wc = props.map((p) => Number(p.ensemble_opener_word_count)).filter((n) => n > 0);
    return {
      id,
      name: mode(props.map((p) => p.ensemble_experiment_name)) === "—" ? id : mode(props.map((p) => p.ensemble_experiment_name)),
      icp: mode(props.map((p) => p.ensemble_icp_segment)),
      variant: mode(props.map((p) => p.ensemble_message_variant)),
      wordCount: wc.length ? Math.round(wc.reduce((a, b) => a + b, 0) / wc.length) : 0,
      sent: props.length,
      replies: props.filter(replied).length,
      positive: props.filter((p) => POSITIVE.includes(p.ensemble_last_reply_intent as ReplyClass)).length,
      meetings: props.filter(booked).length,
      dedupeCaught: 0,
      clicheHits: props.filter((p) => p.ensemble_lint_pass === "false").length,
      weeklyReply,
      launched: new Date(start).toISOString().slice(0, 10),
      owner: "—",
    } satisfies Campaign;
  });
}

/** Classify inbound HubSpot emails from experiment contacts into the triage view. */
export function buildReplies(emails: InboundEmail[], contacts: HsObject[]): ReplyView[] {
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const out: ReplyView[] = [];
  for (const e of emails) {
    const c = e.contactId ? byId.get(e.contactId) : undefined;
    if (!c || !e.text) continue;
    const p = c.properties;
    const keys = canonicalKeys({ email: p.email, domain: p.website || p.email, hubspot_contact_id: c.id, first_name: p.firstname, last_name: p.lastname, linkedin_url: p.ensemble_linkedin_slug ? `linkedin.com/in/${p.ensemble_linkedin_slug}` : "" });
    const cls = classifyReply(e.text);
    const variant = p.ensemble_message_variant ?? "";
    const experimentId = p.ensemble_experiment_id ?? "";
    const winningAngle = angleFor(variant);
    out.push({
      id: e.id,
      receivedAt: e.timestamp,
      snippet: e.text,
      signal: e.subject ? `Re: ${e.subject}` : "",
      winningAngle,
      hubspotContactId: c.id,
      prospect: {
        firstName: p.firstname ?? "",
        lastName: p.lastname ?? "",
        title: p.jobtitle ?? "",
        company: p.company ?? keys.root_domain,
        icp: p.ensemble_icp_segment ?? "",
        opener: p.ensemble_opener ?? "",
        keys,
      },
      campaign: { id: experimentId, name: p.ensemble_experiment_name ?? experimentId, variant },
      classification: cls,
      writeback: buildWriteback({ hubspotContactId: c.id, cls, winningAngle, experimentId, variant, canonicalKey: p.ensemble_canonical_key || keys.company_contact_hash, linkedinSlug: keys.linkedin_slug }),
    });
  }
  return out;
}
