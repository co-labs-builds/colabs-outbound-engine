/**
 * Event-level synthetic dataset: one Account per company, one Send per enrolled
 * contact (the touch the outcome is attributed to), one Reply per response.
 *
 * Per-campaign totals match CAMPAIGNS exactly (4,820 sends · 308 replies · 58
 * meetings). WHO replies and books is chosen by weighted sampling on planted
 * effects (stage, headcount, send hour, attachment pain…) so the Insights engine
 * has real patterns to find, plus noise so not every cut is significant.
 */
import { CAMPAIGNS, type Campaign } from "./mockExperiments";
import { addTimelineSignals } from "./demoTimeline";
import { replyFeatures, seniorityOf, functionOf, employeeBand, revenueBand, idFrom } from "@/lib/features";
import type { Account, Dataset, ReplyEvent, SendEvent } from "@/lib/schema";

/* deterministic PRNG */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const pickW = <T,>(rng: Rng, items: [T, number][]): T => {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let r = rng() * total;
  for (const [v, w] of items) if ((r -= w) <= 0) return v;
  return items[items.length - 1][0];
};
const pick = <T,>(rng: Rng, arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
const between = (rng: Rng, a: number, b: number) => Math.round(a + rng() * (b - a));
const normal = (rng: Rng) => Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());

const SYL = ["lum", "nor", "vex", "tal", "quin", "bra", "cor", "dal", "fen", "gri", "hal", "jun", "kes", "lyr", "mar", "nex", "orb", "pel", "ryn", "sol", "tor", "vel", "wyn", "zen", "ash", "bel", "cal", "dor"];
const SUF = ["ly", "io", "stack", "wise", "path", "grid", "line", "forge", "loop", "base", "works", "labs"];
const TOOLS = ["Clay", "HubSpot", "Salesforce", "n8n", "Snowflake", "Attio", "Outreach", "Smartlead", "Gong", "Zapier"];
const TZ: [string, number, number][] = [["America/New_York", -5, 0.45], ["America/Chicago", -6, 0.2], ["America/Denver", -7, 0.08], ["America/Los_Angeles", -8, 0.22], ["Europe/London", 0, 0.05]];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const NAMES = ["Priyanka", "Dmitri", "Jordan", "Alex", "Sam", "Taylor", "Morgan", "Riley"];

const TITLES: Record<string, string[]> = {
  "PE/VC Operating Partner": ["Operating Partner", "Partner, Value Creation", "Head of Portfolio Operations", "Managing Director, Portfolio Ops", "VP, Portfolio Operations"],
  "Series B+ CRO": ["Chief Revenue Officer", "CRO", "SVP Sales", "VP Sales", "Head of Revenue"],
  "VP RevOps": ["VP Revenue Operations", "Director of RevOps", "Head of Revenue Operations", "Director, GTM Systems", "VP RevOps"],
  "Founder / CEO": ["Founder & CEO", "CEO", "Co-founder & CEO", "Co-founder", "Founder"],
};

function makeAccount(rng: Rng, icp: string, variant: string, i: number): Account {
  const name = (pick(rng, SYL) + pick(rng, SYL)).replace(/^./, (c) => c.toUpperCase()) + pick(rng, SUF);
  const root_domain = `${name.toLowerCase()}${i % 7 === 0 ? ".io" : ".com"}`;
  const isFund = icp === "PE/VC Operating Partner";
  const stage = isFund
    ? pickW(rng, [["PE-backed", 0.55], ["Series D+", 0.25], ["Series C", 0.2]])
    : pickW(rng, [["Seed", 0.1], ["Series A", 0.2], ["Series B", 0.3], ["Series C", 0.18], ["Series D+", 0.09], ["Bootstrapped", 0.07], ["PE-backed", 0.06]]);
  const empRange: Record<string, [number, number]> = { Seed: [4, 35], "Series A": [18, 90], "Series B": [55, 260], "Series C": [140, 620], "Series D+": [380, 2200], Bootstrapped: [3, 140], "PE-backed": [150, 1600] };
  const [lo, hi] = empRange[stage];
  const employees = Math.round(lo * Math.pow(hi / lo, rng()));
  const revenue = Math.round(employees * (110_000 + rng() * 160_000));
  const raisedBy: Record<string, [number, number]> = { Seed: [1, 6], "Series A": [8, 25], "Series B": [25, 70], "Series C": [60, 160], "Series D+": [150, 500], Bootstrapped: [0, 0], "PE-backed": [0, 0] };
  const [rl, rh] = raisedBy[stage];
  const tz = pickW(rng, TZ.map(([z, , w]) => [z, w] as [string, number]));
  const stack = TOOLS.filter(() => rng() < 0.35);
  if (!stack.length) stack.push(pick(rng, TOOLS));
  const unknownFirmo = rng() < 0.06; // realistic enrichment gaps
  return {
    root_domain,
    company: name,
    employee_count: unknownFirmo ? null : employees,
    employee_band: unknownFirmo ? "Unknown" : employeeBand(employees),
    annual_revenue_usd: unknownFirmo ? null : revenue,
    revenue_band: unknownFirmo ? "Unknown" : revenueBand(revenue),
    funding_stage: stage,
    total_raised_usd: rh ? Math.round(between(rng, rl, rh) * 1e6) : null,
    last_funding_date: rh ? `202${between(rng, 4, 6)}-${String(between(rng, 1, 12)).padStart(2, "0")}-01` : null,
    industry: pick(rng, ["Fintech", "Vertical SaaS", "DevTools", "Healthtech", "Logistics", "Martech", "Security", "HR Tech"]),
    hq_timezone: tz,
    tech_stack: stack,
    hiring_gtm_role: rng() < (variant.startsWith("v2") ? 0.85 : 0.4),
    open_roles: between(rng, 1, 40),
    research_confidence: unknownFirmo ? "low" : rng() < 0.6 ? "high" : "medium",
    researched_at: "2026-10-01T12:00:00Z",
  };
}

const VARIANT_PROFILE: Record<string, { framework: [string, number][]; angle: [string, number][]; cta: [string, number][]; attach: [string, string, number][]; depth: [number, number]; cliche: [number, number] }> = {
  v1: { framework: [["Static Pitch", 0.8], ["PAS", 0.2]], angle: [["Static pitch", 0.7], ["Tech-stack gap", 0.3]], cta: [["Meeting ask", 0.8], ["Soft question", 0.2]], attach: [["None", "None", 0.7], ["ROI one-pager", "Board CAC pressure", 0.3]], depth: [0, 1], cliche: [2, 5] },
  v2: { framework: [["PAS", 0.5], ["Observation → Question", 0.3], ["Case-Study First", 0.2]], angle: [["Hiring signal", 0.5], ["Tech-stack gap", 0.4], ["Case-study proof", 0.1]], cta: [["Soft question", 0.6], ["Resource offer", 0.3], ["Meeting ask", 0.1]], attach: [["None", "None", 0.5], ["Workflow diagram", "Data quality / dedupe", 0.25], ["Case study PDF", "Proof it works at our stage", 0.25]], depth: [2, 3], cliche: [0, 0] },
  v3: { framework: [["Observation → Question", 0.85], ["PAS", 0.15]], angle: [["Peer question", 0.6], ["Hiring signal", 0.25], ["Tech-stack gap", 0.15]], cta: [["Soft question", 0.9], ["Resource offer", 0.1]], attach: [["None", "None", 0.85], ["Loom walkthrough", "Timing / bandwidth", 0.15]], depth: [1, 3], cliche: [0, 0] },
  v4: { framework: [["Case-Study First", 0.8], ["Before-After-Bridge", 0.2]], angle: [["Case-study proof", 0.85], ["Board / CAC pressure", 0.15]], cta: [["Resource offer", 0.5], ["Soft question", 0.4], ["Meeting ask", 0.1]], attach: [["Case study PDF", "Proof it works at our stage", 0.36], ["Case study PDF", "Agency already in place", 0.15], ["Case study PDF", "Board CAC pressure", 0.09], ["ROI one-pager", "Board CAC pressure", 0.2], ["Loom walkthrough", "Timing / bandwidth", 0.2]], depth: [1, 3], cliche: [0, 0] },
};

/* planted effects (log-odds) */
function meetingScore(s: SendEvent, a: Account): number {
  let x = 0;
  x += ({ "Series B": 0.7, "Series C": 0.6, "Series A": 0.2, Seed: -0.5, Bootstrapped: -0.9, "PE-backed": 0.3, "Series D+": 0 } as Record<string, number>)[a.funding_stage] ?? 0;
  x += ({ "51–200": 0.5, "201–500": 0.45, "1–10": -0.7, "1,000+": -0.35 } as Record<string, number>)[a.employee_band] ?? 0;
  x += a.hiring_gtm_role ? 0.6 : 0;
  x += s.local_hour >= 7 && s.local_hour <= 9 ? 0.55 : s.local_hour >= 16 && s.local_hour <= 17 ? 0.3 : s.local_hour >= 12 && s.local_hour <= 13 ? -0.45 : 0;
  x += ["Tue", "Wed", "Thu"].includes(s.local_weekday) ? 0.3 : s.local_weekday === "Fri" ? -0.45 : s.local_weekday === "Mon" ? -0.15 : 0;
  x += ({ "Proof it works at our stage": 0.85, "Agency already in place": s.icp === "PE/VC Operating Partner" ? 0.6 : 0.2, "Data quality / dedupe": s.icp === "VP RevOps" ? 0.55 : 0.2, "Timing / bandwidth": -0.15, "Board CAC pressure": s.icp === "Founder / CEO" ? 0.4 : 0.1 } as Record<string, number>)[s.attachment_pain] ?? 0;
  x += 0.35 * s.personalization_depth;
  x += s.cta_type === "Meeting ask" ? -0.35 : s.cta_type === "Soft question" ? 0.15 : 0;
  x += s.seniority === "VP" ? 0.2 : 0;
  x += s.step === 2 ? 0.3 : s.step === 4 ? -0.2 : 0;
  x -= 0.25 * s.cliche_hits;
  x += s.word_count > 110 ? -0.3 : 0;
  x += ({ Fintech: 0.3, DevTools: 0.2, "HR Tech": -0.25 } as Record<string, number>)[a.industry] ?? 0;
  return x;
}

function replyScore(s: SendEvent): number {
  let x = 0;
  x += s.word_count < 65 ? 0.6 : s.word_count > 110 ? -0.4 : 0;
  x += s.angle === "Peer question" ? 0.4 : 0;
  x += s.cta_type === "Soft question" ? 0.3 : 0;
  x += s.attachment_type === "Loom walkthrough" ? 0.35 : 0;
  x -= 0.2 * s.cliche_hits;
  x += s.local_weekday === "Mon" ? 0.15 : 0;
  return x;
}

/** Weighted sampling without replacement (Efraimidis–Spirakis). */
function weightedTake<T>(rng: Rng, items: T[], k: number, w: (t: T) => number): Set<T> {
  return new Set(
    items
      .map((t) => ({ t, key: Math.log(rng() || 1e-12) / Math.max(1e-6, w(t)) }))
      .sort((a, b) => b.key - a.key)
      .slice(0, k)
      .map((x) => x.t),
  );
}

/* reply text */
const Q: Record<string, string[]> = {
  "Implementation time": ["How long does it take to get live?", "What's the timeline from kickoff to first sends?", "How many weeks until it's running?"],
  "Integration with stack": ["Does this work with our {tool} setup?", "How does it plug into {tool}?", "Can it write back to {tool}?"],
  "Proof / references": ["Who else at our stage have you done this for?", "Do you have a case study I can look at?", "What results did the last company see?"],
  Pricing: ["What does pricing look like?", "Is this a retainer or a project fee?", "Roughly how much are we talking?"],
  "Ownership / handoff": ["Who maintains it after you hand it off?", "Does our team own it at the end?"],
  "How it works": ["What does the first month look like?", "How would this work with our SDRs?"],
};
const Q_MIX: Record<string, [string, number][]> = {
  positive_meeting: [["Implementation time", 0.38], ["Integration with stack", 0.3], ["Proof / references", 0.12], ["How it works", 0.12], ["Pricing", 0.08]],
  interested_send_workflows: [["Proof / references", 0.3], ["How it works", 0.27], ["Pricing", 0.28], ["Integration with stack", 0.15]],
  referral_redirect: [["How it works", 0.5], ["Integration with stack", 0.5]],
  objection_have_agency: [["Ownership / handoff", 0.6], ["Pricing", 0.4]],
  objection_timing: [["Pricing", 0.7], ["Implementation time", 0.3]],
};
const T: Record<string, string[]> = {
  positive_meeting: ["{q} Either way, let's talk, {day} works.", "This is timely, we're hitting exactly this with {tool}. {q} Send a couple of times for {day}.", "Good question honestly. Happy to grab 30 min {day}. {q}", "Makes sense. Let's set up a call {day}. {q}", "Yes, the {pain} piece is real for us. {q} I'm open {day}."],
  interested_send_workflows: ["Interesting. {q} Can you send the {asset} first?", "Send over the {asset}. {q}", "Could be helpful. {q} Share an example and I'll take a look.", "Curious how this would look for us with {tool}. {q}"],
  referral_redirect: ["Not my area. Talk to {name}, they own {tool} here.", "Looping in {name}, our RevOps lead. {q}", "{name} is the better person for this, reach out to them directly."],
  objection_have_agency: ["We already work with an agency on this. {q}", "We have an in-house team building this, so probably not a fit. {q}", "We're under contract with a fractional RevOps agency through March."],
  objection_timing: ["Not a priority until next quarter. {q}", "Revisit in Q1 after our fundraise closes.", "Bandwidth is the issue right now, maybe in a few months? {q}", "Headcount freeze until the board meeting. Circle back in Q1."],
  not_interested: ["Not interested, thanks.", "No thanks.", "Please remove me from your list.", "Not a fit for us."],
  auto_reply: ["I'm out of the office until Dec 2 with limited access to email.", "Automatic reply: on PTO through the holiday, back next week."],
};
const HOURS: Record<string, number> = { positive_meeting: 2.5, interested_send_workflows: 5, referral_redirect: 8, objection_have_agency: 18, objection_timing: 26, not_interested: 1.5, auto_reply: 0.05 };
const ASSETS = ["case study", "Loom", "workflow diagram", "example"];
const PAINS = ["dedupe", "routing", "attribution", "Clay table", "reply triage"];

function sentBodyFor(s: SendEvent, a: Account) {
  const tool = a.tech_stack[0] ?? "HubSpot";
  return `${a.company} is hiring while running ${tool}. That usually means enrichment outgrows the table and duplicates creep into ${tool}. We build the layer underneath. Who owns routing today?`;
}

function generate(): Dataset {
  const accounts: Account[] = [];
  const sends: SendEvent[] = [];
  const replies: ReplyEvent[] = [];

  CAMPAIGNS.forEach((c: Campaign, ci) => {
    const rng = mulberry32(1000 + ci * 7919);
    const v = c.variant.slice(0, 2);
    const prof = VARIANT_PROFILE[v];
    const rows: { s: SendEvent; a: Account }[] = [];
    const launched = new Date(c.launched + "T00:00:00Z").getTime();

    for (let i = 0; i < c.sent; i++) {
      const a = makeAccount(rng, c.icp, c.variant, ci * 1000 + i);
      accounts.push(a);
      const [tzName, offset] = TZ.find(([z]) => z === a.hq_timezone)!;
      let day = new Date(launched + between(rng, 0, 27) * 86400000);
      let wd = day.getUTCDay();
      if ((wd === 0 || wd === 6) && rng() < 0.9) {
        day = new Date(day.getTime() + (wd === 6 ? 2 : 1) * 86400000);
        wd = day.getUTCDay();
      }
      const local_hour = pickW(rng, [[6, 0.04], [7, 0.1], [8, 0.13], [9, 0.11], [10, 0.11], [11, 0.09], [12, 0.07], [13, 0.07], [14, 0.08], [15, 0.07], [16, 0.07], [17, 0.04], [18, 0.02]]);
      const sentAt = new Date(day.getTime() + (local_hour - offset) * 3600000 + between(rng, 0, 59) * 60000);
      const title = pick(rng, TITLES[c.icp] ?? ["VP"]);
      const [attach, pain] = (() => {
        const opts = prof.attach.map(([t, p, w]) => [[t, p], w] as [[string, string], number]);
        return pickW(rng, opts);
      })();
      const s: SendEvent = {
        send_id: idFrom(c.id, String(i)),
        experiment_id: c.id,
        variant: c.variant,
        icp: c.icp,
        root_domain: a.root_domain,
        contact_key: idFrom(a.root_domain, title),
        sent_at: sentAt.toISOString(),
        local_hour,
        local_weekday: WEEKDAYS[wd],
        step: pickW(rng, [[1, 0.45], [2, 0.3], [3, 0.15], [4, 0.1]]),
        title,
        seniority: seniorityOf(title),
        function: functionOf(title),
        subject_words: between(rng, 2, 8),
        word_count: Math.max(25, Math.round(c.wordCount + normal(rng) * 9)),
        question_count: v === "v1" ? between(rng, 1, 3) : 1,
        angle: pickW(rng, prof.angle),
        framework: pickW(rng, prof.framework),
        cta_type: pickW(rng, prof.cta),
        personalization_depth: between(rng, prof.depth[0], prof.depth[1]),
        cliche_hits: between(rng, prof.cliche[0], prof.cliche[1]),
        attachment_type: attach,
        attachment_pain: pain,
        replied: false,
        positive: false,
        meeting_booked: false,
      };
      rows.push({ s, a });
      void tzName;
    }

    // Outcomes: meetings ⊂ positives ⊂ replies, chosen by planted effects + noise.
    const mScore = new Map(rows.map((r) => [r, meetingScore(r.s, r.a)]));
    const meet = weightedTake(rng, rows, c.meetings, (r) => Math.exp(1.15 * mScore.get(r)!));
    const rest1 = rows.filter((r) => !meet.has(r));
    const pos = weightedTake(rng, rest1, c.positive - c.meetings, (r) => Math.exp(0.7 * mScore.get(r)! + 0.4 * replyScore(r.s)));
    const rest2 = rest1.filter((r) => !pos.has(r));
    const other = weightedTake(rng, rest2, c.replies - c.positive, (r) => Math.exp(0.9 * replyScore(r.s)));

    const outcome = (r: (typeof rows)[number]): string | null => {
      if (meet.has(r)) return "positive_meeting";
      if (pos.has(r)) return pickW(rng, [["interested_send_workflows", 0.72], ["referral_redirect", 0.28]]);
      if (other.has(r))
        return pickW(rng, [
          ["objection_have_agency", c.icp === "PE/VC Operating Partner" || c.icp === "VP RevOps" ? 0.32 : 0.2],
          ["objection_timing", 0.3],
          ["not_interested", v === "v1" ? 0.4 : 0.22],
          ["auto_reply", 0.18],
        ]);
      return null;
    };

    for (const r of rows) {
      sends.push(r.s);
      const cls = outcome(r);
      if (!cls) continue;
      r.s.replied = true;
      r.s.positive = ["positive_meeting", "interested_send_workflows", "referral_redirect"].includes(cls);
      r.s.meeting_booked = cls === "positive_meeting";
      const tool = r.a.tech_stack[0] ?? "HubSpot";
      const mix = Q_MIX[cls];
      const theme = mix && rng() < 0.85 ? pickW(rng, mix) : null;
      const q = theme ? pick(rng, Q[theme]).replace("{tool}", tool) : "";
      const text = pick(rng, T[cls])
        .replace("{q}", q)
        .replace("{tool}", tool)
        .replace("{day}", pick(rng, ["Tuesday", "Wednesday afternoon", "Thursday", "next week"]))
        .replace("{asset}", pick(rng, ASSETS))
        .replace("{pain}", pick(rng, PAINS))
        .replace("{name}", pick(rng, NAMES))
        .replace(/\s+/g, " ")
        .trim();
      const hours = Math.max(0.02, Math.round(HOURS[cls] * Math.exp(normal(rng) * 0.6) * (r.s.step >= 3 ? 1.4 : 1) * 10) / 10);
      const repliedAt = new Date(new Date(r.s.sent_at).getTime() + hours * 3600000).toISOString();
      const f = replyFeatures(text, sentBodyFor(r.s, r.a), r.s.sent_at, repliedAt);
      replies.push({
        reply_id: idFrom("r", r.s.send_id),
        send_id: r.s.send_id,
        replied_at: repliedAt,
        hours_to_reply: hours,
        classification: cls,
        sentiment_score: f.sentiment_score,
        sentiment: f.sentiment,
        tone: f.tone,
        word_count: f.word_count,
        questions: f.questions,
        question_themes: f.question_themes,
        key_phrases: f.key_phrases,
        mirrored_terms: f.mirrored_terms,
        text,
      });
    }
  });

  return { accounts, sends, replies };
}

let cache: Dataset | null = null;
export function getDemoDataset(): Dataset {
  if (!cache) cache = addTimelineSignals(generate());
  return cache;
}
