/**
 * Deep outbound data model — three layers joined by keys:
 *
 *   Account (firmographics, from research)  ──root_domain──▶
 *   Send    (one touch, micro features)     ──send_id──────▶
 *   Reply   (response features + outcome)
 *
 * Every field records where it comes from so gaps are visible.
 */

export const EMPLOYEE_BANDS = ["1–10", "11–50", "51–200", "201–500", "501–1,000", "1,000+"] as const;
export const REVENUE_BANDS = ["<$1M", "$1–10M", "$10–50M", "$50–100M", "$100M+"] as const;
export const FUNDING_STAGES = ["Bootstrapped", "Seed", "Series A", "Series B", "Series C", "Series D+", "PE-backed"] as const;
export const INDUSTRIES = ["Fintech", "Vertical SaaS", "DevTools", "Healthtech", "Logistics", "Martech", "Security", "HR Tech"] as const;
export const SENIORITIES = ["C-level", "VP", "Director", "Partner"] as const;
export const FUNCTIONS = ["Revenue", "RevOps", "Portfolio Ops", "Executive"] as const;
export const ANGLES = ["Hiring signal", "Tech-stack gap", "Case-study proof", "Peer question", "Board / CAC pressure", "Static pitch"] as const;
export const FRAMEWORKS = ["Observation → Question", "PAS", "Case-Study First", "Before-After-Bridge", "Static Pitch"] as const;
export const CTA_TYPES = ["Soft question", "Resource offer", "Meeting ask"] as const;
export const ATTACHMENT_TYPES = ["None", "Case study PDF", "Loom walkthrough", "Workflow diagram", "ROI one-pager"] as const;
export const ATTACHMENT_PAINS = ["None", "Proof it works at our stage", "Agency already in place", "Timing / bandwidth", "Data quality / dedupe", "Board CAC pressure"] as const;
export const QUESTION_THEMES = ["Implementation time", "Integration with stack", "Proof / references", "Pricing", "Ownership / handoff", "How it works"] as const;

export interface Account {
  root_domain: string;
  company: string;
  employee_count: number | null;
  employee_band: string;
  annual_revenue_usd: number | null;
  revenue_band: string;
  funding_stage: string;
  total_raised_usd: number | null;
  last_funding_date: string | null;
  industry: string;
  hq_timezone: string;
  tech_stack: string[];
  hiring_gtm_role: boolean;
  open_roles: number | null;
  research_confidence: "high" | "medium" | "low";
  researched_at: string;
  /** Installer-defined fit attributes (ensemble.config.json → fit.dimensions), already banded. */
  custom?: Record<string, string>;
}

export interface SendEvent {
  send_id: string;
  experiment_id: string;
  variant: string;
  icp: string;
  root_domain: string;
  contact_key: string;
  /* timing */
  sent_at: string;
  local_hour: number;
  local_weekday: string;
  step: number;
  /* persona */
  title: string;
  seniority: string;
  function: string;
  /* message */
  subject_words: number;
  word_count: number;
  question_count: number;
  angle: string;
  framework: string;
  cta_type: string;
  personalization_depth: number;
  cliche_hits: number;
  attachment_type: string;
  attachment_pain: string;
  /* outcome (filled as replies / meetings arrive) */
  replied: boolean;
  positive: boolean;
  meeting_booked: boolean;
  /* multichannel timeline (derived from touches; optional for older data) */
  channel?: "email" | "linkedin" | "whatsapp";
  person_id?: string;
  opened?: boolean;
  clicked?: boolean;
  asset_viewed?: boolean;
  /** LinkedIn connection accepted before this send */
  li_connected?: boolean;
  /** Same person or company visited the site between this send and the next */
  site_visit?: boolean;
  /** Channels used on this person up to and including this send, e.g. "Email + LinkedIn" */
  channel_mix?: string;
  /** Who sent it: the rep's inbox or LinkedIn account. Lets results be read per rep and keeps rep skill from masquerading as an ingredient. */
  sender?: string;
  /** Total touches on this person before this one, any channel */
  prior_touches?: number;
  meeting_held?: boolean;
  meeting_no_show?: boolean;
}

/** A call (from a recorder) with the prospect side of the conversation mined for language. */
export interface CallRecord {
  call_id: string;
  occurred_at: string;
  person_id: string;
  root_domain: string;
  company: string;
  title: string;
  /** Send that led to this meeting, if found */
  send_id: string | null;
  prospect_words: number;
  pains: string[];
  objections: string[];
  questions: string[];
  question_themes: string[];
  key_phrases: string[];
  quotes: string[];
}

export interface ReplyEvent {
  reply_id: string;
  send_id: string;
  replied_at: string;
  hours_to_reply: number;
  classification: string;
  sentiment_score: number;
  sentiment: "positive" | "neutral" | "negative";
  tone: "casual" | "neutral" | "formal";
  word_count: number;
  questions: string[];
  question_themes: string[];
  key_phrases: string[];
  mirrored_terms: string[];
  text: string;
}

export interface Dataset {
  accounts: Account[];
  sends: SendEvent[];
  replies: ReplyEvent[];
  calls?: CallRecord[];
}

/** Field catalog shown in the Insights data dictionary. */
export const DATA_DICTIONARY: { layer: "Account" | "Send" | "Reply"; field: string; source: string; note: string }[] = [
  { layer: "Account", field: "employee_count / employee_band", source: "Clay enrichment", note: "Headcount, bucketed" },
  { layer: "Account", field: "annual_revenue_usd / revenue_band", source: "Clay enrichment", note: "Estimated revenue, bucketed" },
  { layer: "Account", field: "funding_stage / total_raised_usd / last_funding_date", source: "Clay + job post", note: "Job post text fills gaps (\"Series B\", \"raised $48M\")" },
  { layer: "Account", field: "industry", source: "Clay enrichment", note: "Grouped into 8 industries" },
  { layer: "Account", field: "tech_stack / hiring_gtm_role / open_roles", source: "Job-post scrape", note: "From the sanitizer" },
  { layer: "Account", field: "hq_timezone", source: "Clay enrichment", note: "Used for recipient-local send time" },
  { layer: "Send", field: "sent_at / local_hour / local_weekday / step", source: "Sequencer webhook", note: "Local time is computed in the recipient's timezone" },
  { layer: "Send", field: "title → seniority / function", source: "Derived", note: "Normalized from the job title" },
  { layer: "Send", field: "word_count / question_count / subject_words", source: "Derived", note: "Counted from the sent body" },
  { layer: "Send", field: "angle / framework / cta_type", source: "Derived or tagged", note: "Classifier fills these if the sender doesn't tag them" },
  { layer: "Send", field: "personalization_depth / cliche_hits", source: "Derived", note: "Evidence terms used, banned phrases found" },
  { layer: "Send", field: "attachment_type / attachment_pain", source: "Tagged", note: "Which objection the asset answers" },
  { layer: "Reply", field: "hours_to_reply", source: "Derived", note: "replied_at − sent_at" },
  { layer: "Reply", field: "classification / sentiment_score / tone", source: "Classifier", note: "Intent, −1 to 1 sentiment, register" },
  { layer: "Reply", field: "questions / question_themes", source: "Derived", note: "Each question they ask, themed" },
  { layer: "Reply", field: "key_phrases / mirrored_terms", source: "Derived", note: "Their language, and which of our words they echoed" },
  { layer: "Reply", field: "meeting_booked", source: "HubSpot / calendar", note: "The outcome everything is scored against" },
];
