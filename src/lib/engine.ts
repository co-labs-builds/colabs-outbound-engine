/**
 * Colabs Outbound Engine pre-send enrichment — deterministic local synthesis.
 *
 * Everything here runs in the browser or on the server with zero API keys.
 * The same logic is mirrored in the n8n Code nodes so the demo and the
 * production pipeline behave identically.
 */

import { CONFIG, type AiTellId } from "./config";

/* ------------------------------------------------------------------ */
/* Step A — HTML sanitizer & token reducer                             */
/* ------------------------------------------------------------------ */

export const CLEAN_TEXT_CAP = 2500;
export const CLAY_CELL_BUDGET = 8000;

const BOILERPLATE_PATTERNS: RegExp[] = [
  /equal opportunity employer[^.]*\./gi,
  /we (?:do not|don't) discriminate[^.]*\./gi,
  /reasonable accommodation[^.]*\./gi,
  /e-?verify[^.]*\./gi,
  /this (?:site|website) uses cookies[^.]*\./gi,
  /accept (?:all )?cookies/gi,
  /by clicking[^.]*\./gi,
  /privacy policy|terms of (?:use|service)|cookie settings/gi,
  /apply (?:now|for this job)|save job|share this job|report job/gi,
  /sign in|log in|create (?:an )?account|join our talent (?:community|network)/gi,
  /all rights reserved[^.]*\.?/gi,
  /©\s?\d{4}[^.]*\.?/gi,
  /(?:401\(?k\)?|dental|vision|pto|parental leave|wellness stipend|home office stipend)[^.]*\./gi,
  /back to (?:all )?jobs|view all jobs|similar jobs|people also viewed/gi,
];

const ENTITY_MAP: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&mdash;": "—",
  "&ndash;": "–",
  "&rsquo;": "'",
  "&lsquo;": "'",
  "&rdquo;": '"',
  "&ldquo;": '"',
  "&hellip;": "…",
  "&bull;": "•",
};

export function sanitizeHtml(raw: string): string {
  let s = String(raw ?? "");
  // Drop whole non-content blocks first (scripts, styles, chrome).
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<(script|style|noscript|svg|iframe|template|head)[^>]*>[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<(nav|header|footer|aside|form|button)[^>]*>[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<div[^>]*(?:cookie|banner|modal|newsletter|related-jobs|share)[^>]*>[\s\S]*?<\/div>/gi, " ");
  // Keep list/heading structure as line breaks, then strip remaining tags.
  s = s.replace(/<\/?(?:p|div|li|ul|ol|h[1-6]|br|tr|section|article)[^>]*>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = s.replace(/&[a-z#0-9]+;/gi, (m) => ENTITY_MAP[m.toLowerCase()] ?? " ");
  for (const p of BOILERPLATE_PATTERNS) s = s.replace(p, " ");
  // Collapse whitespace, drop very short / duplicate lines.
  const seen = new Set<string>();
  const lines = s
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 2)
    .filter((l) => {
      const k = l.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  return lines.join("\n").slice(0, CLEAN_TEXT_CAP);
}

/* ------------------------------------------------------------------ */
/* Signal extraction                                                   */
/* ------------------------------------------------------------------ */

const STACK_DICTIONARY: Array<[string, RegExp]> = [
  ["Clay", /\bclay(?:\.com)?\b/i],
  ["HubSpot", /\bhub\s?spot\b/i],
  ["Salesforce", /\bsalesforce|\bsfdc\b/i],
  ["n8n", /\bn8n\b/i],
  ["Snowflake", /\bsnowflake\b/i],
  ["Attio", /\battio\b/i],
  ["Zapier", /\bzapier\b/i],
  ["Make", /\bmake\.com\b/i],
  ["Outreach", /\boutreach\.io\b|\boutreach\b(?= (?:sequences|platform|io))/i],
  ["Salesloft", /\bsalesloft\b/i],
  ["Apollo", /\bapollo(?:\.io)?\b/i],
  ["Smartlead", /\bsmartlead\b/i],
  ["Instantly", /\binstantly\b/i],
  ["Gong", /\bgong\b/i],
  ["dbt", /\bdbt\b/i],
  ["Segment", /\bsegment\b(?= ?(?:cdp|events|tracking))/i],
  ["Hightouch", /\bhightouch\b/i],
  ["Census", /\bcensus\b(?= ?(?:reverse|sync|etl))/i],
  ["BigQuery", /\bbig\s?query\b/i],
  ["Python", /\bpython\b/i],
  ["SQL", /\bsql\b/i],
  ["OpenAI API", /\bopenai\b|\bgpt-?4/i],
];

const PAIN_RULES: Array<[string, RegExp]> = [
  ["First dedicated GTM engineering hire", /\b(?:first|founding)\b[^.\n]{0,40}\b(?:gtm|growth|revops)\s+engineer/i],
  ["Manual list building still in the loop", /\bmanual(?:ly)?\b[^.\n]{0,40}\b(?:list|lead|research|enrich)/i],
  ["CRM duplicate / data hygiene debt", /\bduplicat|\bdedup|\bdata (?:hygiene|quality)|\bdirty data/i],
  ["Lead routing breaks at volume", /\b(?:lead )?routing\b|\bround[- ]robin\b|\bassignment rules\b/i],
  ["Outbound needs to scale without headcount", /\bscale\b[^.\n]{0,40}\boutbound|\bwithout adding (?:headcount|sdrs)/i],
  ["Attribution / pipeline reporting gaps", /\battribution\b|\bpipeline (?:reporting|visibility)|\bsource of truth\b/i],
  ["Clay tables hitting limits", /\bcell (?:limit|character)|\btable limits?\b|\bclay credits?\b/i],
  ["Signal-based outbound mandate", /\bsignal[- ]based|\bintent (?:data|signals)|\btrigger events?\b/i],
  ["Board pressure on CAC / efficiency", /\bcac\b|\bpayback\b|\befficien(?:t|cy) growth|\bburn multiple\b/i],
];

const GAP_RULES: Array<[string, RegExp]> = [
  ["Enrichment waterfall lives in spreadsheets", /\bspreadsheet|\bgoogle sheets|\bcsv\b/i],
  ["No warehouse → CRM sync (reverse ETL)", /\breverse etl|\bwarehouse\b[^.\n]{0,30}\bcrm|\bhightouch|\bcensus\b/i],
  ["Reply handling is manual triage", /\breply (?:handling|triage|management)|\binbox\b[^.\n]{0,30}\bmanual/i],
  ["No experiment framework for messaging", /\ba\/b|\bexperiment|\btest(?:ing)? (?:messaging|copy|variants)/i],
  ["Job-post / web scraping not productized", /\bscrap(?:e|ing)\b|\bjob post(?:ing)?s?\b|\bweb data\b/i],
  ["Workflow orchestration is ad hoc", /\bworkflow(?:s)?\b[^.\n]{0,30}\b(?:automat|orchestrat)|\bn8n\b|\bzapier\b/i],
];

export type Confidence = "high" | "medium" | "low";

export interface StructuredSignals {
  role_title: string;
  company: string;
  detected_stack: string[];
  hiring_pain_signals: string[];
  workflow_gaps: string[];
  evidence_quotes: string[];
  research_confidence: Confidence;
}

function firstMatchSentence(text: string, re: RegExp): string | null {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/);
  for (const s of sentences) {
    if (re.test(s)) return s.trim().slice(0, 160);
  }
  return null;
}

export function extractSignals(clean: string, hints: { company?: string; role?: string } = {}): StructuredSignals {
  const detected_stack = STACK_DICTIONARY.filter(([, re]) => re.test(clean)).map(([name]) => name);
  const hiring_pain_signals = PAIN_RULES.filter(([, re]) => re.test(clean)).map(([n]) => n);
  const workflow_gaps = GAP_RULES.filter(([, re]) => re.test(clean)).map(([n]) => n);

  const evidence_quotes: string[] = [];
  for (const [, re] of [...PAIN_RULES, ...GAP_RULES]) {
    const q = firstMatchSentence(clean, re);
    if (q && !evidence_quotes.includes(q)) evidence_quotes.push(q);
    if (evidence_quotes.length >= 3) break;
  }

  const roleMatch = clean.match(/\b((?:senior |staff |lead |founding )?(?:gtm|growth|revenue operations|revops|marketing operations|sales operations)[a-z ]{0,20}(?:engineer|manager|lead|director))\b/i);
  const score = detected_stack.length + hiring_pain_signals.length * 2 + evidence_quotes.length;
  const research_confidence: Confidence = score >= 9 ? "high" : score >= 5 ? "medium" : "low";

  return {
    role_title: hints.role ?? (roleMatch ? titleCase(roleMatch[1]) : "Unknown role"),
    company: hints.company ?? "Unknown company",
    detected_stack,
    hiring_pain_signals,
    workflow_gaps,
    evidence_quotes,
    research_confidence,
  };
}

function titleCase(s: string) {
  return s
    .toLowerCase()
    .replace(/\b(gtm|revops)\b/g, (m) => m.toUpperCase())
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\bGtm\b/g, "GTM")
    .replace(/\bRevops\b/g, "RevOps");
}

/* ------------------------------------------------------------------ */
/* Step B — type-safe dedupe gate                                      */
/* ------------------------------------------------------------------ */

/** Cast anything (number, bigint-ish string, null) to a trimmed string. */
export function safeId(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.trunc(v)) : "";
  return String(v).trim().replace(/\.0+$/, "");
}

export function linkedinSlug(url: unknown): string {
  const s = safeId(url).toLowerCase();
  if (!s) return "";
  const m = s.match(/linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/);
  const slug = m ? m[1] : s.replace(/^@/, "");
  return decodeURIComponentSafe(slug).replace(/\/+$/, "").replace(/[^a-z0-9-]/g, "");
}

function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function rootDomain(input: unknown): string {
  let s = safeId(input).toLowerCase();
  if (!s) return "";
  if (s.includes("@") && !s.includes("/")) s = s.split("@")[1];
  s = s.replace(/^[a-z]+:\/\//, "").replace(/^www\d?\./, "");
  s = s.split(/[/?#:]/)[0];
  const parts = s.split(".").filter(Boolean);
  // Keep two-part public suffixes like co.uk intact.
  if (parts.length > 2 && /^(co|com|org|net)$/.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2) {
    return parts.slice(-3).join(".");
  }
  return parts.slice(-2).join(".");
}

/** FNV-1a 32-bit — deterministic, dependency-free hash for canonical keys. */
export function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export interface RawIdentity {
  linkedin_url?: unknown;
  domain?: unknown;
  email?: unknown;
  hubspot_contact_id?: unknown;
  first_name?: unknown;
  last_name?: unknown;
}

export interface CanonicalKeys {
  linkedin_slug: string;
  root_domain: string;
  hubspot_contact_id: string;
  company_contact_hash: string;
}

export function canonicalKeys(r: RawIdentity): CanonicalKeys {
  const linkedin_slug = linkedinSlug(r.linkedin_url);
  const root_domain = rootDomain(r.domain || r.email);
  const hubspot_contact_id = safeId(r.hubspot_contact_id);
  const person = `${safeId(r.first_name)} ${safeId(r.last_name)}`.toLowerCase().replace(/\s+/g, " ").trim();
  const company_contact_hash = fnv1a(`${root_domain}|${linkedin_slug || person}`);
  return { linkedin_slug, root_domain, hubspot_contact_id, company_contact_hash };
}

export interface DedupeResult {
  keys: CanonicalKeys;
  isDuplicate: boolean;
  matchedOn: string[];
  /** What a naive strict-equality check would have concluded. */
  naiveWouldMiss: boolean;
}

export function dedupeGate(candidate: RawIdentity, existing: RawIdentity[]): DedupeResult {
  const keys = canonicalKeys(candidate);
  const matchedOn = new Set<string>();
  let naiveHit = false;
  for (const e of existing) {
    const k = canonicalKeys(e);
    if (keys.linkedin_slug && keys.linkedin_slug === k.linkedin_slug) matchedOn.add("linkedin_slug");
    if (keys.hubspot_contact_id && keys.hubspot_contact_id === k.hubspot_contact_id) matchedOn.add("hubspot_contact_id");
    if (keys.company_contact_hash === k.company_contact_hash) matchedOn.add("company_contact_hash");
    if (
      candidate.linkedin_url === e.linkedin_url ||
      (candidate.hubspot_contact_id !== undefined && candidate.hubspot_contact_id === e.hubspot_contact_id)
    ) {
      naiveHit = true;
    }
  }
  const isDuplicate = matchedOn.size > 0;
  return { keys, isDuplicate, matchedOn: [...matchedOn], naiveWouldMiss: isDuplicate && !naiveHit };
}

/* ------------------------------------------------------------------ */
/* Step C — guardrail linter                                           */
/* ------------------------------------------------------------------ */

const DEFAULT_BANNED: Array<{ label: string; re: RegExp }> = [
  { label: "saw", re: /\bsaw\b/gi },
  { label: "curious", re: /\bcurious\b/gi },
  { label: "quick", re: /\bquick(?:ly)?\b/gi },
  { label: "pick your brain", re: /\bpick your brain\b/gi },
  { label: "game changer", re: /\bgame[- ]?changer\b/gi },
  { label: "hope this finds you", re: /\bhope (?:this|you)[^.]{0,20}(?:finds you|well)\b/gi },
  { label: "reaching out", re: /\breaching out\b/gi },
  { label: "touch base", re: /\btouch base\b/gi },
  { label: "circle back", re: /\bcircle back\b/gi },
  { label: "synergy", re: /\bsynerg(?:y|ies)\b/gi },
  { label: "I noticed", re: /\bi noticed\b/gi },
  { label: "just wanted", re: /\bjust wanted\b/gi },
  { label: "revolutionize", re: /\brevolutioni[sz]e\b/gi },
  { label: "leverage", re: /\bleverag(?:e|ing)\b/gi },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** Defaults minus anything the installer allowed, plus anything they banned (ensemble.config.json → writing). */
export const BANNED_PHRASES: Array<{ label: string; re: RegExp }> = [
  ...DEFAULT_BANNED.filter((b) => !CONFIG.writing.allowedPhrases.includes(b.label.toLowerCase())),
  ...CONFIG.writing.extraBannedPhrases.map((p) => ({ label: p, re: new RegExp(`(?<![\\w'])${escapeRe(p)}(?![\\w'])`, "gi") })),
];

export const WORD_LIMIT = CONFIG.writing.wordLimit;
export const TARGET_RANGE: [number, number] = CONFIG.writing.targetRange;
export const QUESTIONS_REQUIRED = CONFIG.writing.questions;

/* ------------------------------------------------------------------ */
/* AI tells: the patterns that make a draft read as machine-written     */
/* ------------------------------------------------------------------ */

export const AI_TELLS: Array<{ id: AiTellId; label: string; re: RegExp }> = [
  // Em and en dashes used as a pause or a reveal. Plain commas and periods read as human.
  { id: "emDash", label: "dash used as a pause (— or –)", re: /\s?[—–]\s?|\s--\s/g },
  // "It's not X, it's Y" / "not just X but Y" / "X, not Y."
  { id: "notXButY", label: "\"not X, it's Y\" contrast", re: /\bnot (?:just|only|simply|merely)\b[^.?!]{1,60}?\b(?:but|it'?s|it is)\b|\b(?:(?:it'?s|this is|that'?s) not|(?:it|this|that) isn'?t)\b[^.?!,;—–]{1,40}(?:[,;]|\s[—–])\s*(?:it'?s|this is|that'?s)\b|\b(?:isn'?t|aren'?t|wasn'?t) (?:about|just)\b[^.?!]{1,50}?\b(?:it'?s|they'?re|it was) about\b|,\s+not\s+[^,.?!]{1,30}[.?!]/gi },
  // Lists of exactly three ("fast, simple, and reliable") and three clipped fragments ("Faster. Cheaper. Better.").
  { id: "triads", label: "list of three", re: /\b[\w'-]+(?:\s[\w'-]+){0,2},\s+[\w'-]+(?:\s[\w'-]+){0,2},?\s+(?:and|or)\s+[\w'-]+|(?:^|[.?!]\s+)(?:[A-Z][\w'-]*\.\s+){2}[A-Z][\w'-]*\./g },
  { id: "aiVocabulary", label: "AI vocabulary", re: /\b(?:delve|delving|landscape|tapestry|pivotal|crucial|seamless(?:ly)?|robust|elevate|unlock|empower(?:ing)?|streamlin(?:e|ing)|cutting[- ]edge|game[- ]changing|ever[- ]evolving|fast[- ]paced|holistic|transformative|supercharge|harness|realm|deep dive|navigate the|foster(?:ing)?|testament|underscores?|showcas(?:e|ing)|additionally|moreover|furthermore|in today's)\b/gi },
  { id: "fillerPhrases", label: "filler phrase", re: /\b(?:it'?s worth noting|it is important to note|in order to|due to the fact|at the end of the day|needless to say|i wanted to|just checking in|i hope you'?re (?:doing )?well|hope all is well)\b/gi },
  { id: "hedging", label: "hedging", re: /\b(?:could potentially|might possibly|may potentially|perhaps|arguably|to some extent|in some ways)\b/gi },
  { id: "exclamation", label: "exclamation mark", re: /!/g },
  { id: "rhetoricalSetups", label: "rhetorical setup", re: /\b(?:here'?s the thing|the best part\?|the result\?|the kicker|let that sink in|imagine if|what if i told you|the truth is|spoiler|plot twist)\b/gi },
];

export const ACTIVE_AI_TELLS = AI_TELLS.filter((t) => CONFIG.writing.aiTells[t.id]);

/**
 * Mechanical fixes only: dashes become commas, exclamation marks become periods.
 * Anything structural (a triad, a "not X, it's Y") is left for a rewrite, then re-checked.
 */
export function humanize(copy: string): string {
  let out = copy;
  if (CONFIG.writing.aiTells.emDash) out = out.replace(/\s*[—–]\s*|\s--\s/g, ", ").replace(/,\s*,/g, ",").replace(/,\s*([.?])/g, "$1");
  if (CONFIG.writing.aiTells.exclamation) out = out.replace(/!+/g, ".");
  return out;
}

export interface LintIssue {
  kind: "banned" | "length" | "question" | "evidence" | "ai_tell";
  message: string;
}

export interface LintReport {
  words: number;
  questions: number;
  bannedHits: { label: string; count: number }[];
  aiTellHits: { id: AiTellId; label: string; examples: string[] }[];
  issues: LintIssue[];
  /** True only when every check passes: this is what marks a draft ready to send. */
  pass: boolean;
  /** 0–100, higher is cleaner. */
  score: number;
}

export function countWords(s: string): number {
  return (s.trim().match(/[A-Za-z0-9$%'’+-]+/g) ?? []).length;
}

export function lintCopy(copy: string, evidence: string[] = []): LintReport {
  const words = countWords(copy);
  const questions = (copy.match(/\?/g) ?? []).length;
  const bannedHits = BANNED_PHRASES.map(({ label, re }) => ({ label, count: (copy.match(re) ?? []).length })).filter(
    (h) => h.count > 0,
  );
  const aiTellHits = ACTIVE_AI_TELLS.map(({ id, label, re }) => ({ id, label, examples: [...copy.matchAll(new RegExp(re.source, re.flags))].map((m) => m[0].trim() || m[0]).slice(0, 3) })).filter((h) => h.examples.length > 0);
  const issues: LintIssue[] = [];
  for (const h of bannedHits) issues.push({ kind: "banned", message: `Banned cliché: "${h.label}"${h.count > 1 ? ` ×${h.count}` : ""}` });
  for (const h of aiTellHits) issues.push({ kind: "ai_tell", message: `AI tell, ${h.label}${h.examples[0] ? `: "${h.examples[0]}"` : ""}` });
  if (words > WORD_LIMIT) issues.push({ kind: "length", message: `${words} words, over the ${WORD_LIMIT}-word cap` });
  if (questions !== QUESTIONS_REQUIRED) issues.push({ kind: "question", message: `${questions} question${questions === 1 ? "" : "s"}, needs exactly ${QUESTIONS_REQUIRED}` });
  if (evidence.length) {
    const lower = copy.toLowerCase();
    const grounded = evidence.some((e) => lower.includes(e.toLowerCase()));
    if (!grounded) issues.push({ kind: "evidence", message: "No verified evidence term referenced" });
  }
  const penalty = bannedHits.reduce((a, h) => a + h.count * 14, 0) + aiTellHits.length * 10 + Math.max(0, words - WORD_LIMIT) * 1.2 + (questions !== QUESTIONS_REQUIRED ? 12 : 0) + (issues.some((i) => i.kind === "evidence") ? 15 : 0);
  return { words, questions, bannedHits, aiTellHits, issues, pass: issues.length === 0, score: Math.max(0, Math.round(100 - penalty)) };
}

/* ------------------------------------------------------------------ */
/* Opener synthesis                                                    */
/* ------------------------------------------------------------------ */

export interface ProspectContext {
  firstName: string;
  company: string;
  title?: string;
}

/** What an unguarded "write a personalized opener" Clay prompt tends to produce. */
export function standardClayOutput(sig: StructuredSignals, p: ProspectContext): string {
  const stack = sig.detected_stack.slice(0, 2).join(" and ") || "your tech stack";
  return `Hi ${p.firstName}, I hope this finds you well! I saw your posting for a ${sig.role_title} at ${p.company} and I was curious to learn more about how your team is thinking about growth this year. I just wanted to reach out with a quick note because at our agency we help amazing companies like yours revolutionize their go-to-market motion. Our approach has been a total game changer for teams using ${stack}, and we leverage cutting-edge AI to drive synergy across sales and marketing. Would you be open to a quick 15-minute call so I could pick your brain? Or would next week work better? Looking forward to connecting!`;
}

function pick<T>(arr: T[], seed: string, salt = ""): T {
  const n = parseInt(fnv1a(seed + salt), 16);
  return arr[n % arr.length];
}

const PAIN_PHRASES: Record<string, string> = {
  "First dedicated GTM engineering hire": "making this your first GTM engineering seat",
  "Manual list building still in the loop": "keeping a human in the list-building loop",
  "CRM duplicate / data hygiene debt": "calling out CRM duplicates in the req",
  "Lead routing breaks at volume": "flagging routing as part of the role",
  "Outbound needs to scale without headcount": "scaling outbound without adding SDRs",
  "Attribution / pipeline reporting gaps": "asking this hire to own pipeline attribution",
  "Clay tables hitting limits": "mentioning Clay table limits up front",
  "Signal-based outbound mandate": "asking for signal-based outbound",
  "Board pressure on CAC / efficiency": "tying the role to CAC payback",
};

export interface GuardrailedOutput {
  opener: string;
  personalization_hook: string;
  workflow_gap: string;
  evidence_terms: string[];
  attempts: number;
  lint: LintReport;
  /** Angle of the template that was used. */
  angle: string;
}

/** What the playbook wants: lead with this angle, push these to the back. */
export interface OpenerPreference {
  angle?: string | null;
  avoidAngles?: string[];
}

/**
 * Evidence-locked opener: every claim maps to a detected stack item or pain
 * signal. Templates rotate deterministically; any draft that fails the linter
 * is discarded and the next template is tried (mirrors the n8n retry loop).
 */
export function guardrailedOutput(sig: StructuredSignals, p: ProspectContext, prefer?: OpenerPreference): GuardrailedOutput {
  const tools = sig.detected_stack.filter((t) => !["Python", "SQL"].includes(t));
  const t1 = tools[0] ?? "your CRM";
  const t2 = tools[1] ?? tools[0] ?? "your warehouse";
  const pain = sig.hiring_pain_signals[0];
  const painPhrase = pain ? PAIN_PHRASES[pain] ?? pain.toLowerCase() : `hiring for a ${sig.role_title}`;
  const gap = sig.workflow_gaps[0] ?? "Workflow orchestration is ad hoc";
  const evidence_terms = [t1, t2].filter((t) => !t.startsWith("your"));

  const templates = [
    `${p.firstName}, ${p.company} is ${painPhrase} while running ${t1} and ${t2}. That combination usually means enrichment outgrows the table before the hire ramps. We build the layer underneath so the role starts on clean data. Is the ${t1} side owned by RevOps today, or by this hire?`,
    `${p.firstName}, the ${sig.role_title} req reads like ${t1} plus ${t2} with ${painPhrase}. Most Series B teams we work with hit dedupe drift there before copy becomes the problem. Who decides what counts as a duplicate between ${t1} and ${t2} right now?`,
    `${p.firstName}, ${painPhrase} on top of ${t1} tells me outbound volume is about to jump. We wired the same ${t1}-to-${t2} loop for a portfolio company last quarter and kept reply triage out of reps' inboxes. Where does a reply land today?`,
    `${p.firstName}, noting ${p.company} is ${painPhrase}. With ${t1} and ${t2} in the stack, the usual gap is ${gap.toLowerCase()}. We close that in about three weeks. Is that gap on this hire's first-90-day list?`,
  ];

  const angles = ["Tech-stack gap", "Peer question", "Case-study proof", "Hiring signal"];

  // Rotate by prospect, then let the playbook reorder: its winning angle first, its losing angles last.
  const start = parseInt(fnv1a(p.company + p.firstName), 16) % templates.length;
  const rank = (i: number) => (prefer?.angle === angles[i] ? 0 : prefer?.avoidAngles?.includes(angles[i]) ? 2 : 1);
  const order = templates.map((_, i) => (start + i) % templates.length).sort((a, b) => rank(a) - rank(b));
  let attempts = 0;
  for (const i of order) {
    attempts++;
    const draft = humanize(templates[i]);
    const lint = lintCopy(draft, evidence_terms);
    const w = lint.words;
    if (lint.pass && w >= TARGET_RANGE[0] && w <= TARGET_RANGE[1]) {
      return { opener: draft, personalization_hook: painPhrase, workflow_gap: gap, evidence_terms, attempts, lint, angle: angles[i] };
    }
  }
  const fallback = humanize(templates[order[0]]);
  return { opener: fallback, personalization_hook: painPhrase, workflow_gap: gap, evidence_terms, attempts, lint: lintCopy(fallback, evidence_terms), angle: angles[order[0]] };
}

/* ------------------------------------------------------------------ */
/* Post-send reply classifier                                          */
/* ------------------------------------------------------------------ */

export type ReplyClass =
  | "positive_meeting"
  | "interested_send_workflows"
  | "objection_have_agency"
  | "objection_timing"
  | "referral_redirect"
  | "not_interested"
  | "auto_reply";

export const REPLY_CLASS_META: Record<ReplyClass, { label: string; tone: "good" | "warm" | "warn" | "bad" | "muted" }> = {
  positive_meeting: { label: "Positive · Meeting", tone: "good" },
  interested_send_workflows: { label: "Interested · Send Workflows", tone: "warm" },
  referral_redirect: { label: "Referral Redirect", tone: "warm" },
  objection_have_agency: { label: "Objection · Have Agency", tone: "warn" },
  objection_timing: { label: "Objection · Timing", tone: "warn" },
  not_interested: { label: "Not Interested", tone: "bad" },
  auto_reply: { label: "Auto-Reply", tone: "muted" },
};

const CLASS_RULES: Array<[ReplyClass, RegExp, string]> = [
  ["auto_reply", /\bout of (?:the )?office\b|\bauto(?:matic)? reply\b|\bon (?:pto|leave|vacation)\b|\blimited access to email\b/i, "Out of office"],
  ["positive_meeting", /\b(?:book|grab|find|set up|schedule) (?:a |some )?(?:time|call|slot|meeting)\b|\bcalendly\b|\bhow'?s (?:tue|wed|thu|fri|mon)|\bsend (?:me )?(?:an? )?(?:link|invite)\b|\bopen (?:on|next)\b|\blet'?s (?:talk|chat|do)\b|\b(?:grab|find|book|take|do|have) (?:\d{2} ?min|\d{2} minutes)|\bhappy to (?:chat|talk|connect|jump on|hop on)\b|\b(?:next week|tomorrow) works\b/i, "Wants a call"],
  ["referral_redirect", /\b(?:reach out to|talk to|loop(?:ing)? in|cc'?ing|better person|owns this|ping)\b/i, "Redirected to owner"],
  ["objection_have_agency", /\b(?:agency|already (?:work|have|use)|in-house team|partner (?:already|for this)|contract with)\b/i, "Incumbent agency / in-house"],
  ["objection_timing", /\b(?:next quarter|this quarter|q[1-4]|after (?:the|our)|not (?:right )?now|revisit|budget (?:cycle|freeze)|circle back in|few months)\b/i, "Timing / budget cycle"],
  ["interested_send_workflows", /\b(?:send|share) (?:over )?(?:the |a |some |your )?(?:board )?(?:workflow|example|case study|deck|loom|details|more)\b|\bwhat does (?:it|that) look like\b|\bhow (?:does|would) (?:it|this) work\b/i, "Wants proof first"],
  ["not_interested", /\bnot interested\b|\bunsubscribe\b|\bremove me\b|\bno thanks\b|\bplease stop\b|\bnot a fit\b/i, "Hard no"],
];

export interface Classification {
  reply_classification: ReplyClass;
  objection_theme: string;
  confidence: number;
}

export function classifyReply(text: string): Classification {
  for (const [cls, re, theme] of CLASS_RULES) {
    if (re.test(text)) {
      const len = text.length;
      return { reply_classification: cls, objection_theme: theme, confidence: Math.min(0.98, 0.78 + (len > 60 ? 0.12 : 0.04)) };
    }
  }
  // Nothing matched: a question or warm language means they're engaged; otherwise treat as a soft no. Low confidence either way.
  if (/\?/.test(text) || /\b(interesting|timely|curious|makes sense|tell me more|helpful)\b/i.test(text))
    return { reply_classification: "interested_send_workflows", objection_theme: "Unclear — needs human review", confidence: 0.55 };
  return { reply_classification: "not_interested", objection_theme: "Unclear — needs human review", confidence: 0.52 };
}

export const NEXT_ACTION: Record<ReplyClass, string> = {
  positive_meeting: "book_meeting_and_create_deal",
  interested_send_workflows: "send_workflow_loom_then_followup_48h",
  referral_redirect: "enroll_referred_contact_with_warm_intro",
  objection_have_agency: "nurture_90d_with_agency_vs_embedded_proof",
  objection_timing: "snooze_until_stated_window",
  not_interested: "suppress_and_close_sequence",
  auto_reply: "pause_and_resume_after_return_date",
};
