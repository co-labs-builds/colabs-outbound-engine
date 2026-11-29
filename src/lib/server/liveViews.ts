/** Leaderboard campaigns and the reply-triage feed, derived from the single timeline. */
import type { Campaign } from "@/data/mockExperiments";
import { canonicalKeys, classifyReply } from "@/lib/engine";
import type { Dataset } from "@/lib/schema";
import type { Touch } from "@/lib/touches";
import { angleFor, buildWriteback, type ReplyView } from "@/lib/views";

const WEEK = 7 * 864e5;

export function campaignsFromDataset(d: Dataset, touches: Touch[]): Campaign[] {
  const name = new Map(touches.filter((t) => t.campaign_id).map((t) => [t.campaign_id, t.campaign_name]));
  const groups = new Map<string, Dataset["sends"]>();
  for (const s of d.sends) groups.set(s.experiment_id, [...(groups.get(s.experiment_id) ?? []), s]);
  return [...groups.entries()].map(([id, ss]) => {
    const start = Math.min(...ss.map((s) => Date.parse(s.sent_at)));
    const weeks = Math.max(2, Math.min(8, Math.ceil((Date.now() - start) / WEEK)));
    const weeklyReply = Array.from({ length: weeks }, (_, w) => {
      const c = ss.filter((s) => Math.floor((Date.parse(s.sent_at) - start) / WEEK) === w);
      return c.length ? (c.filter((s) => s.replied).length / c.length) * 100 : 0;
    });
    const mode = (vals: string[]) => [...vals.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
    return {
      id,
      name: name.get(id) || id,
      icp: mode(ss.map((s) => s.icp)),
      variant: mode(ss.map((s) => s.variant)),
      wordCount: Math.round(ss.reduce((a, s) => a + s.word_count, 0) / ss.length),
      sent: ss.length,
      replies: ss.filter((s) => s.replied).length,
      positive: ss.filter((s) => s.positive).length,
      meetings: ss.filter((s) => s.meeting_booked).length,
      dedupeCaught: 0,
      clicheHits: ss.filter((s) => s.cliche_hits > 0).length,
      weeklyReply,
      launched: new Date(start).toISOString().slice(0, 10),
      owner: "—",
    } satisfies Campaign;
  });
}

export function replyViewsFromDataset(d: Dataset, touches: Touch[]): ReplyView[] {
  const byId = new Map(touches.map((t) => [t.id, t]));
  const sends = new Map(d.sends.map((s) => [s.send_id, s]));
  return d.replies.flatMap((r) => {
    const s = sends.get(r.send_id);
    const sendTouch = byId.get(r.send_id);
    const replyTouch = byId.get(r.reply_id);
    if (!s) return [];
    const [firstName = "", ...rest] = (sendTouch?.name || replyTouch?.name || "").split(" ");
    const keys = canonicalKeys({ email: sendTouch?.email, domain: s.root_domain, linkedin_url: sendTouch?.linkedin_slug ? `linkedin.com/in/${sendTouch.linkedin_slug}` : "", first_name: firstName, last_name: rest.join(" ") });
    const cls = classifyReply(r.text);
    const winningAngle = angleFor(s.variant);
    return [{
      id: r.reply_id,
      receivedAt: r.replied_at,
      snippet: r.text,
      signal: `${s.channel === "linkedin" ? "LinkedIn" : "Email"} · step ${s.step}${sendTouch?.subject ? ` · ${sendTouch.subject}` : ""}`,
      winningAngle,
      hubspotContactId: "",
      prospect: { firstName, lastName: rest.join(" "), title: s.title, company: sendTouch?.company || s.root_domain, icp: s.icp, opener: sendTouch?.text.slice(0, 400) ?? "", keys },
      campaign: { id: s.experiment_id, name: sendTouch?.campaign_name || s.experiment_id, variant: s.variant },
      classification: { ...cls, reply_classification: (r.classification as typeof cls.reply_classification) || cls.reply_classification },
      writeback: buildWriteback({ hubspotContactId: "", cls, winningAngle, experimentId: s.experiment_id, variant: s.variant, canonicalKey: keys.company_contact_hash, linkedinSlug: keys.linkedin_slug }),
    }];
  });
}
