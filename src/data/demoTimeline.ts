/**
 * Adds the multichannel timeline to the synthetic demo: opens, clicks, LinkedIn,
 * attachment views, site visits, show-ups and call transcripts. Planted effects
 * (so the demo has something real to find):
 *  - Show rate depends on company size: 51–500 employees show up, 1,000+ and <$10M don't.
 *  - Being LinkedIn-connected first and viewing the attachment ride with meetings.
 *  - Call pains differ by size: small teams lack an owner, mid-size fight data and
 *    board pressure, large ones fight tool sprawl and new motions.
 */
import { mineCall } from "@/lib/language";
import type { Account, CallRecord, Dataset } from "@/lib/schema";

function rng32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHOW: Record<string, number> = { "1–10": 0.55, "11–50": 0.68, "51–200": 0.88, "201–500": 0.84, "501–1,000": 0.7, "1,000+": 0.52, Unknown: 0.7 };
const SHOW_REV: Record<string, number> = { "<$1M": -0.12, "$1–10M": -0.06, "$10–50M": 0.04, "$50–100M": 0.03, "$100M+": -0.1, Unknown: 0 };

const PAIN_LINES: Record<string, string[]> = {
  small: [
    "Honestly nobody owns this right now, I'm wearing a lot of hats and the CRM is the last thing I touch.",
    "We don't have a revops person, so outbound isn't working and reply rates are down to almost nothing.",
    "Our VC partner keeps asking about pipeline and we just need more meetings at the top of the funnel.",
    "I tried an agency before and got burned, they ran volume and our emails land in spam now.",
  ],
  mid: [
    "The data is a mess, we have duplicates everywhere between Clay and HubSpot and nobody trusts the reports.",
    "The board wants efficient growth and CAC payback under eighteen months, so every channel has to prove itself.",
    "We're hiring our first revops lead next quarter and I want the system clean before they ramp.",
    "Leads sit for two days before anyone touches them, routing is basically round robin by hand.",
    "Can you show me a case study at our stage, like a Series B team around our size?",
  ],
  large: [
    "We're paying for too many tools, the stack is a mess and Zapier is holding it together with duct tape.",
    "We want to move upmarket and open an enterprise motion, but attribution is a black box and forecasting is guesswork.",
    "Our PE operating partner wants one source of truth for reporting across the portfolio companies.",
    "We already have an agency for outbound, so the question is whether this replaces them or sits beside them.",
    "How long does implementation take with Salesforce and who owns it after you leave?",
  ],
};

const sizeKey = (a?: Account) => {
  const b = a?.employee_band ?? "Unknown";
  return b === "1–10" || b === "11–50" ? "small" : b === "51–200" || b === "201–500" ? "mid" : b === "Unknown" ? "mid" : "large";
};

export function addTimelineSignals(d: Dataset): Dataset {
  const rnd = rng32(424242);
  const acc = new Map(d.accounts.map((a) => [a.root_domain, a]));
  const calls: CallRecord[] = [];

  for (const s of d.sends) {
    const a = acc.get(s.root_domain);
    const meeting = s.meeting_booked;
    const engaged = s.replied || meeting;
    s.channel = rnd() < (s.step >= 2 ? 0.32 : 0.18) ? "linkedin" : "email";
    s.li_connected = rnd() < (meeting ? 0.62 : s.positive ? 0.48 : 0.27);
    s.channel_mix = s.channel === "linkedin" || s.li_connected ? "Email + LinkedIn" : "Email";
    s.prior_touches = s.step - 1 + (s.li_connected ? 1 : 0);
    s.opened = s.channel === "email" && rnd() < (engaged ? 0.92 : 0.46);
    s.clicked = Boolean(s.opened) && rnd() < (meeting ? 0.42 : engaged ? 0.2 : 0.05);
    s.asset_viewed = s.attachment_type !== "None" && rnd() < (meeting ? 0.66 : engaged ? 0.36 : 0.07);
    if (s.asset_viewed && s.channel === "email") s.clicked = s.opened = true;
    s.site_visit = rnd() < (meeting ? 0.46 : engaged ? 0.22 : 0.05);
    s.meeting_held = false;
    s.meeting_no_show = false;
    if (meeting) {
      const p = (SHOW[a?.employee_band ?? "Unknown"] ?? 0.7) + (SHOW_REV[a?.revenue_band ?? "Unknown"] ?? 0) + (s.li_connected ? 0.05 : 0);
      s.meeting_held = rnd() < p;
      s.meeting_no_show = !s.meeting_held;
    }
    if (s.meeting_held) {
      const lines = PAIN_LINES[sizeKey(a)];
      const pick = [...lines].sort(() => rnd() - 0.5).slice(0, 2 + Math.floor(rnd() * 2));
      const text = pick.join(" ");
      calls.push({
        call_id: `call-${s.send_id}`,
        occurred_at: new Date(new Date(s.sent_at).getTime() + 5 * 864e5).toISOString(),
        person_id: s.contact_key,
        root_domain: s.root_domain,
        company: a?.company ?? s.root_domain,
        title: s.title,
        send_id: s.send_id,
        ...mineCall(text),
      });
    }
  }
  d.calls = calls;
  return d;
}
