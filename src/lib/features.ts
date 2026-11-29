/**
 * Feature extractors. They turn raw inputs (Clay columns, a sent email, a reply)
 * into the fields in schema.ts. Used by the capture endpoints and the demo generator.
 */
import { BANNED_PHRASES, countWords, fnv1a } from "./engine";
import { EMPLOYEE_BANDS, REVENUE_BANDS } from "./schema";

/* ------------------------------------------------------------------ */
/* Firmographics                                                       */
/* ------------------------------------------------------------------ */

export function parseNumberish(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).toLowerCase().replace(/[,$\s]/g, "");
  // Ranges like "51-200" → midpoint
  const range = s.match(/^(\d+(?:\.\d+)?)([kmb])?[-–to]+(\d+(?:\.\d+)?)([kmb])?$/);
  if (range) {
    const a = scale(Number(range[1]), range[2] ?? range[4]);
    const b = scale(Number(range[3]), range[4]);
    return Math.round((a + b) / 2);
  }
  const m = s.match(/^(\d+(?:\.\d+)?)([kmb])?\+?$/);
  return m ? scale(Number(m[1]), m[2]) : null;
}

function scale(n: number, unit?: string) {
  return unit === "k" ? n * 1e3 : unit === "m" ? n * 1e6 : unit === "b" ? n * 1e9 : n;
}

export function employeeBand(n: number | null): string {
  if (n === null) return "Unknown";
  const edges = [10, 50, 200, 500, 1000];
  const i = edges.findIndex((e) => n <= e);
  return EMPLOYEE_BANDS[i === -1 ? EMPLOYEE_BANDS.length - 1 : i];
}

export function revenueBand(n: number | null): string {
  if (n === null) return "Unknown";
  const edges = [1e6, 1e7, 5e7, 1e8];
  const i = edges.findIndex((e) => n < e);
  return REVENUE_BANDS[i === -1 ? REVENUE_BANDS.length - 1 : i];
}

export function normalizeFundingStage(v: unknown, text = ""): string {
  const s = `${v ?? ""} ${text}`.toLowerCase();
  if (/private equity|pe[- ]backed|portfolio company of|buyout/.test(s)) return "PE-backed";
  const m = s.match(/series\s*([a-h])\b/);
  if (m) {
    const l = m[1].toUpperCase();
    return l === "A" ? "Series A" : l === "B" ? "Series B" : l === "C" ? "Series C" : "Series D+";
  }
  if (/pre-?seed|\bseed\b|angel/.test(s)) return "Seed";
  if (/bootstrap|self-?funded|profitable and independent/.test(s)) return "Bootstrapped";
  return "Unknown";
}

/** Firmographic facts a job post often states outright. */
export function firmographicsFromText(text: string) {
  const raised = text.match(/(?:raised|\$)\s*\$?(\d+(?:\.\d+)?)\s*(m|million|b|billion)\b[^.]{0,40}(?:series|round|funding|raised)?/i);
  const employees = text.match(/(?:team of|we(?:'re| are)|company of)\s*(\d{2,5})\+?\s*(?:people|employees|person)/i) ?? text.match(/(\d{2,5})\+?\s*(?:employees|people)\b/i);
  return {
    funding_stage: normalizeFundingStage("", text),
    total_raised_usd: raised ? Number(raised[1]) * (/^b/i.test(raised[2]) ? 1e9 : 1e6) : null,
    employee_count: employees ? Number(employees[1]) : null,
  };
}

const INDUSTRY_RULES: [string, RegExp][] = [
  ["Fintech", /fintech|payments?|financ|insurance|accounting|ledger|payroll|lending|banking/i],
  ["Healthtech", /health|clinical|medical|patient|pharma|bio/i],
  ["DevTools", /developer|devtools|infrastructure|api platform|open source/i],
  ["Security", /security|cyber|identity|compliance/i],
  ["Logistics", /logistics|freight|shipping|supply chain|fleet/i],
  ["HR Tech", /\bhr\b|human resources|staffing|recruit|talent|people ops|workforce/i],
  ["Martech", /marketing|martech|advertis|content|seo/i],
  ["Vertical SaaS", /saas|software|platform/i],
];

export function normalizeIndustry(v: unknown, text = ""): string {
  const s = `${v ?? ""} ${text.slice(0, 600)}`;
  return INDUSTRY_RULES.find(([, re]) => re.test(s))?.[0] ?? "Other";
}

/* ------------------------------------------------------------------ */
/* Persona                                                             */
/* ------------------------------------------------------------------ */

export function seniorityOf(title: string): string {
  const t = title.toLowerCase();
  if (/\b(partner|managing director|principal)\b/.test(t)) return "Partner";
  if (/\b(ceo|cro|coo|cfo|cmo|chief|founder|co-founder|president)\b/.test(t)) return "C-level";
  if (/\b(vp|vice president|svp|evp|head of)\b/.test(t)) return "VP";
  if (/\bdirector\b/.test(t)) return "Director";
  return "IC / Manager";
}

export function functionOf(title: string): string {
  const t = title.toLowerCase();
  if (/portfolio|value creation|operating partner|platform/.test(t)) return "Portfolio Ops";
  if (/rev(enue)?\s?ops|operations|systems|gtm systems/.test(t)) return "RevOps";
  if (/sales|revenue|cro|commercial|business development|account exec/.test(t)) return "Revenue";
  if (/marketing|demand gen|growth|brand|cmo/.test(t)) return "Marketing";
  if (/ceo|founder|president|coo/.test(t)) return "Executive";
  return "Other";
}

/* ------------------------------------------------------------------ */
/* Send fingerprint                                                    */
/* ------------------------------------------------------------------ */

export function localTime(iso: string, timeZone = "America/New_York") {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23", weekday: "short" }).formatToParts(d);
  return { local_hour: Number(parts.find((p) => p.type === "hour")?.value ?? 0), local_weekday: parts.find((p) => p.type === "weekday")?.value ?? "" };
}

export function detectFramework(body: string): string {
  const b = body.toLowerCase();
  const first = b.split(/(?<=[.?!])\s+/).slice(0, 2).join(" ");
  if (/\b(case study|we (?:helped|ran|built|did|wired|rebuilt|cleaned)[^.]{0,60}for)\b/.test(first) && /\d/.test(b)) return "Case-Study First";
  if (/\b(imagine|instead of|before|what if)\b/.test(b) && /\b(after|now|so that)\b/.test(b)) return "Before-After-Bridge";
  if (/\b(problem|breaks?|pain|struggl|duplicat|manual|outgrow|drift|leak)/.test(b) && /\b(usually|means|costs?|which)\b/.test(b) && /\bwe (?:build|fix|close|move|remove)/.test(b)) return "PAS";
  if (/\b(we are|our platform|we help (?:companies|teams)|i'?m reaching out|leading provider)\b/.test(b)) return "Static Pitch";
  if ((b.match(/\?/g) ?? []).length >= 1 && countWords(body) <= 75) return "Observation → Question";
  return "Static Pitch";
}

export function detectAngle(body: string): string {
  const b = body.toLowerCase();
  if (/\b(case study|for (?:a|one) (?:portfolio|7-figure)|we ran that|doubled|\d+(?:\.\d)?×|\d+%)/.test(b)) return "Case-study proof";
  if (/\b(cac|payback|board|burn)\b/.test(b)) return "Board / CAC pressure";
  if (/\b(hiring|req|first .* seat|posted|role)\b/.test(b)) return "Hiring signal";
  if (/\b(clay|hubspot|salesforce|snowflake|n8n|attio|zapier|outreach|smartlead)\b/.test(b)) return "Tech-stack gap";
  if (/\b(we are|our platform|we help)\b/.test(b)) return "Static pitch";
  return "Peer question";
}

export function detectCta(body: string): string {
  const b = body.toLowerCase();
  if (/\b(15|20|30)[- ]?min|\b(call|meeting|calendar|book|grab time|chat next week|open to a)\b/.test(b)) return "Meeting ask";
  if (/\b(send (?:over|you)|want (?:the|a) (?:copy|loom|deck)|happy to share|attached)\b/.test(b)) return "Resource offer";
  return "Soft question";
}

export function sendFingerprint(input: { body: string; subject?: string; evidence?: string[]; company?: string; title?: string }) {
  const body = input.body ?? "";
  const lower = body.toLowerCase();
  const evidence = [input.company, ...(input.evidence ?? [])].filter((e): e is string => Boolean(e && e.length > 2));
  const depth = Math.min(3, evidence.filter((e) => lower.includes(e.toLowerCase())).length);
  return {
    word_count: countWords(body),
    question_count: (body.match(/\?/g) ?? []).length,
    subject_words: countWords(input.subject ?? ""),
    framework: detectFramework(body),
    angle: detectAngle(body),
    cta_type: detectCta(body),
    personalization_depth: depth,
    cliche_hits: BANNED_PHRASES.reduce((a, { re }) => a + (body.match(re) ?? []).length, 0),
  };
}

/* ------------------------------------------------------------------ */
/* Reply language                                                      */
/* ------------------------------------------------------------------ */

const POS = /\b(love|great|yes|interested|makes sense|timely|exactly|let'?s|happy to|helpful|keen|perfect|good question|got my attention)\b/gi;
const NEG = /\b(not interested|no thanks|remove|stop|unsubscribe|not a fit|already (?:have|work|use)|not a priority|not right now|pass)\b/gi;

const THEME_RULES: [string, RegExp][] = [
  ["Pricing", /\b(price|pricing|cost|budget|how much|fee|retainer)\b/i],
  ["Implementation time", /\b(how long|timeline|weeks?|implement|set ?up|onboard|ramp|go live)\b/i],
  ["Integration with stack", /\b(hubspot|salesforce|clay|n8n|snowflake|integrat|stack|work with our|attio)\b/i],
  ["Proof / references", /\b(case stud|example|who else|results|reference|similar compan|proof)\b/i],
  ["Ownership / handoff", /\b(who owns|handoff|hand off|maintain|our team|in-house|after you leave)\b/i],
  ["How it works", /\b(how does|what does .{0,20}look like|walk me through|how would)\b/i],
];

const PHRASE_LEXICON = ["budget", "agency", "in-house", "next quarter", "board", "CAC", "duplicates", "Clay", "HubSpot", "Salesforce", "pricing", "case study", "Loom", "timeline", "fundraise", "headcount", "pipeline", "routing", "attribution", "referral", "contract", "priority"];

const STOP = new Set("about after again also because before being could their there these those which while would should where what when your yours with from that this have just they them then than into over only some such very will know like make more most much need here".split(" "));

export function replyFeatures(text: string, sentBody = "", sentAtIso?: string, repliedAtIso?: string) {
  const pos = (text.match(POS) ?? []).length;
  const neg = (text.match(NEG) ?? []).length;
  const sentiment_score = pos + neg === 0 ? 0 : Math.round(((pos - neg) / (pos + neg)) * 100) / 100;
  const questions = text.split(/(?<=[.?!])\s+/).filter((s) => s.trim().endsWith("?")).map((s) => s.trim());
  const question_themes = [...new Set(questions.flatMap((q) => THEME_RULES.filter(([, re]) => re.test(q)).map(([t]) => t)))];
  const key_phrases = PHRASE_LEXICON.filter((p) => new RegExp(`\\b${p.replace(/[-]/g, "\\-")}`, "i").test(text));
  const words = (s: string) => new Set((s.toLowerCase().match(/[a-z][a-z-]{4,}/g) ?? []).filter((w) => !STOP.has(w)));
  const ours = words(sentBody);
  const mirrored_terms = [...words(text)].filter((w) => ours.has(w)).slice(0, 8);
  const casual = /(^[a-z])|\b(ha|lol|yeah|yep|honestly)\b|!/.test(text);
  const formal = /\b(dear|regards|thank you for|kindly|sincerely)\b/i.test(text);
  const hours =
    sentAtIso && repliedAtIso ? Math.max(0, Math.round(((new Date(repliedAtIso).getTime() - new Date(sentAtIso).getTime()) / 36e5) * 10) / 10) : null;
  return {
    sentiment_score,
    sentiment: (sentiment_score >= 0.25 ? "positive" : sentiment_score <= -0.25 ? "negative" : "neutral") as "positive" | "neutral" | "negative",
    tone: (formal ? "formal" : casual ? "casual" : "neutral") as "casual" | "neutral" | "formal",
    word_count: countWords(text),
    questions,
    question_themes,
    key_phrases,
    mirrored_terms,
    hours_to_reply: hours,
  };
}

export const idFrom = (...parts: string[]) => fnv1a(parts.join("|"));
