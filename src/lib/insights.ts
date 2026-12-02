/**
 * Pattern mining over the joined Account × Send × Reply dataset.
 * Every number carries its sample size and a confidence call so a 3-for-5
 * fluke never outranks a 40-for-600 pattern.
 */
import type { Account, CallRecord, Dataset, ReplyEvent, SendEvent } from "./schema";
import { topPhrases } from "./language";
import { CONFIG, bandLabels } from "./config";

/** "Email" | "LinkedIn" | "WhatsApp" for a send's channel (older data has none: email). */
export const channelLabel = (c?: string) => (c === "linkedin" ? "LinkedIn" : c === "whatsapp" ? "WhatsApp" : "Email");

export interface Row {
  s: SendEvent;
  a: Account | undefined;
  r: ReplyEvent | undefined;
}

export function joinDataset(d: Dataset): Row[] {
  const acc = new Map(d.accounts.map((a) => [a.root_domain, a]));
  const rep = new Map(d.replies.map((r) => [r.send_id, r]));
  return d.sends.map((s) => ({ s, a: acc.get(s.root_domain), r: rep.get(s.send_id) }));
}

/* ------------------------------------------------------------------ */
/* Goals                                                               */
/* ------------------------------------------------------------------ */

export type Goal = "held" | "meeting" | "positive" | "reply";
export const GOALS: { id: Goal; label: string; hit: (r: Row) => boolean }[] = [
  { id: "meeting", label: "Meetings booked", hit: (r) => r.s.meeting_booked },
  { id: "held", label: "Meetings held", hit: (r) => Boolean(r.s.meeting_held) },
  { id: "positive", label: "Positive replies", hit: (r) => r.s.positive },
  { id: "reply", label: "Any reply", hit: (r) => r.s.replied && r.r?.classification !== "auto_reply" },
];

/* ------------------------------------------------------------------ */
/* Dimensions                                                          */
/* ------------------------------------------------------------------ */

const hourBucket = (h: number) => (h < 8 ? "6–8am" : h < 10 ? "8–10am" : h < 12 ? "10am–12pm" : h < 14 ? "12–2pm" : h < 16 ? "2–4pm" : h < 18 ? "4–6pm" : "6pm+");
const wcBucket = (w: number) => (w < 50 ? "<50 words" : w <= 75 ? "50–75 words" : w <= 100 ? "76–100 words" : w <= 125 ? "101–125 words" : "125+ words");

export interface Dimension {
  id: string;
  label: string;
  /** Engagement dimensions happen after the send, so they're excluded from drivers and the recipe. */
  layer: "Account" | "Send" | "Engagement";
  get: (r: Row) => string;
  order?: string[];
}

export const DIMENSIONS: Dimension[] = [
  { id: "funding_stage", label: "Funding stage", layer: "Account", get: (r) => r.a?.funding_stage ?? "Unknown", order: ["Bootstrapped", "Seed", "Series A", "Series B", "Series C", "Series D+", "PE-backed", "Unknown"] },
  { id: "employee_band", label: "Employee count", layer: "Account", get: (r) => r.a?.employee_band ?? "Unknown", order: ["1–10", "11–50", "51–200", "201–500", "501–1,000", "1,000+", "Unknown"] },
  { id: "revenue_band", label: "Revenue", layer: "Account", get: (r) => r.a?.revenue_band ?? "Unknown", order: ["<$1M", "$1–10M", "$10–50M", "$50–100M", "$100M+", "Unknown"] },
  { id: "industry", label: "Industry", layer: "Account", get: (r) => r.a?.industry ?? "Unknown" },
  { id: "hiring", label: "Hiring a GTM role", layer: "Account", get: (r) => (r.a?.hiring_gtm_role ? "Hiring" : "Not hiring") },
  { id: "hour", label: "Send time (recipient local)", layer: "Send", get: (r) => hourBucket(r.s.local_hour), order: ["6–8am", "8–10am", "10am–12pm", "12–2pm", "2–4pm", "4–6pm", "6pm+"] },
  { id: "weekday", label: "Send day", layer: "Send", get: (r) => r.s.local_weekday, order: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] },
  { id: "step", label: "Sequence step", layer: "Send", get: (r) => `Step ${r.s.step}` },
  { id: "seniority", label: "Recipient seniority", layer: "Send", get: (r) => r.s.seniority },
  { id: "function", label: "Recipient function", layer: "Send", get: (r) => r.s.function },
  { id: "icp", label: "ICP segment", layer: "Send", get: (r) => r.s.icp },
  { id: "angle", label: "Angle", layer: "Send", get: (r) => r.s.angle },
  { id: "framework", label: "Message framework", layer: "Send", get: (r) => r.s.framework },
  { id: "cta", label: "CTA type", layer: "Send", get: (r) => r.s.cta_type },
  { id: "word_count", label: "Word count", layer: "Send", get: (r) => wcBucket(r.s.word_count), order: ["<50 words", "50–75 words", "76–100 words", "101–125 words", "125+ words"] },
  { id: "depth", label: "Personalization depth", layer: "Send", get: (r) => `${r.s.personalization_depth} evidence terms`, order: ["0 evidence terms", "1 evidence terms", "2 evidence terms", "3 evidence terms"] },
  { id: "cliche", label: "Cliché hits", layer: "Send", get: (r) => (r.s.cliche_hits === 0 ? "None" : r.s.cliche_hits <= 2 ? "1–2" : "3+"), order: ["None", "1–2", "3+"] },
  { id: "attachment", label: "Attachment", layer: "Send", get: (r) => r.s.attachment_type },
  { id: "attachment_pain", label: "Attachment speaks to", layer: "Send", get: (r) => r.s.attachment_pain },
  { id: "variant", label: "Message variant", layer: "Send", get: (r) => r.s.variant },
  { id: "sender", label: "Sender (rep)", layer: "Send", get: (r) => r.s.sender || "Unknown" },
  { id: "channel", label: "Channel", layer: "Send", get: (r) => channelLabel(r.s.channel) },
  { id: "channel_mix", label: "Channels used so far", layer: "Send", get: (r) => r.s.channel_mix ?? "Email" },
  { id: "li_connected", label: "LinkedIn connected first", layer: "Send", get: (r) => (r.s.li_connected ? "Connected" : "Not connected") },
  { id: "prior_touches", label: "Touches before this one", layer: "Send", get: (r) => { const n = r.s.prior_touches ?? r.s.step - 1; return n === 0 ? "0" : n <= 2 ? "1–2" : n <= 4 ? "3–4" : "5+"; }, order: ["0", "1–2", "3–4", "5+"] },
  { id: "opened", label: "Opened", layer: "Engagement", get: (r) => ((r.s.channel ?? "email") !== "email" ? `n/a (${channelLabel(r.s.channel)})` : r.s.opened ? "Opened" : "Not opened") },
  { id: "asset_viewed", label: "Opened the attachment", layer: "Engagement", get: (r) => (r.s.attachment_type === "None" ? "No attachment" : r.s.asset_viewed ? "Viewed" : "Not viewed") },
  { id: "site_visit", label: "Visited the site", layer: "Engagement", get: (r) => (r.s.site_visit ? "Visited" : "No visit") },
];

// Installer-defined fit attributes (ensemble.config.json → fit.dimensions). They sit with the
// account dimensions, so drivers, the recipe, interactions and the playbook all pick them up.
for (const f of CONFIG.fit.dimensions) {
  DIMENSIONS.push({
    id: `fit_${f.key}`,
    label: f.label,
    layer: "Account",
    get: (r) => r.a?.custom?.[f.key] || "Unknown",
    order: f.type === "number" && f.bands?.length ? [...bandLabels(f.bands), "Unknown"] : f.type === "boolean" ? ["Yes", "No", "Unknown"] : f.order ? [...f.order, "Unknown"] : undefined,
  });
}

/** The dimension the playbook segments by (fit.segmentBy), falling back to employee count. */
export const SEGMENT_DIM: Dimension = DIMENSIONS.find((d) => d.id === CONFIG.fit.segmentBy && d.layer === "Account") ?? DIMENSIONS.find((d) => d.id === "employee_band")!;

/** The segment value for one account, read with the same getter the playbook uses. */
export function segmentOf(account: Account | null | undefined): string {
  return account ? SEGMENT_DIM.get({ a: account } as Row) : "Unknown";
}

const TARGETABLE = () => DIMENSIONS.filter((d) => d.layer !== "Engagement");

/* ------------------------------------------------------------------ */
/* Stats                                                               */
/* ------------------------------------------------------------------ */

export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 0];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)];
}

/** Two-proportion z: this segment vs. everything else. */
function zVsRest(k1: number, n1: number, k2: number, n2: number) {
  if (!n1 || !n2) return 0;
  const p = (k1 + k2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return se === 0 ? 0 : (k1 / n1 - k2 / n2) / se;
}

export type Confidence = "strong" | "directional" | "noise" | "thin";
export function confidenceOf(z: number, n: number, minN: number): Confidence {
  if (n < minN) return "thin";
  const a = Math.abs(z);
  return a >= 2.58 ? "strong" : a >= 1.96 ? "directional" : "noise";
}

export interface Cell {
  value: string;
  n: number;
  hits: number;
  rate: number;
  ci: [number, number];
  lift: number;
  z: number;
  confidence: Confidence;
}

export function cut(rows: Row[], dim: Dimension, goal: Goal, minN = 60): { baseline: number; cells: Cell[] } {
  const hit = GOALS.find((g) => g.id === goal)!.hit;
  const total = rows.length;
  const totalHits = rows.filter(hit).length;
  const baseline = total ? totalHits / total : 0;
  const groups = new Map<string, { n: number; hits: number }>();
  for (const r of rows) {
    const v = dim.get(r);
    const g = groups.get(v) ?? { n: 0, hits: 0 };
    g.n++;
    if (hit(r)) g.hits++;
    groups.set(v, g);
  }
  const cells = [...groups.entries()].map(([value, g]) => {
    const z = zVsRest(g.hits, g.n, totalHits - g.hits, total - g.n);
    return { value, n: g.n, hits: g.hits, rate: g.n ? g.hits / g.n : 0, ci: wilson(g.hits, g.n), lift: baseline ? g.hits / g.n / baseline : 0, z, confidence: confidenceOf(z, g.n, minN) };
  });
  const order = dim.order;
  cells.sort((a, b) => (order ? order.indexOf(a.value) - order.indexOf(b.value) : b.rate - a.rate));
  return { baseline, cells };
}

export interface Finding extends Cell {
  dim: Dimension;
}

export function findings(rows: Row[], goal: Goal, minN = 60) {
  const all: Finding[] = TARGETABLE().flatMap((dim) => cut(rows, dim, goal, minN).cells.filter((c) => c.value !== "Unknown").map((c) => ({ ...c, dim })));
  const sig = all.filter((f) => f.confidence === "strong" || f.confidence === "directional");
  const perDim = (list: Finding[]) => {
    const seen = new Map<string, number>();
    return list.filter((f) => {
      const k = (seen.get(f.dim.id) ?? 0) + 1;
      seen.set(f.dim.id, k);
      return k <= 1;
    });
  };
  return {
    winners: perDim(sig.filter((f) => f.z > 0).sort((a, b) => b.z - a.z)).slice(0, 8),
    losers: perDim(sig.filter((f) => f.z < 0).sort((a, b) => a.z - b.z)).slice(0, 5),
  };
}

export function interaction(rows: Row[], a: Dimension, b: Dimension, goal: Goal) {
  const hit = GOALS.find((g) => g.id === goal)!.hit;
  const av = cut(rows, a, goal).cells.map((c) => c.value);
  const bv = cut(rows, b, goal).cells.map((c) => c.value);
  const grid = av.map((x) =>
    bv.map((y) => {
      const sub = rows.filter((r) => a.get(r) === x && b.get(r) === y);
      const k = sub.filter(hit).length;
      return { n: sub.length, hits: k, rate: sub.length ? k / sub.length : 0 };
    }),
  );
  return { rowsLabels: av, colLabels: bv, grid };
}

/**
 * Greedy "winning recipe": keep stacking the strongest positive segment from a
 * different dimension while the slice keeps at least `floor` sends.
 */
export function recipe(rows: Row[], goal: Goal, floor = 40, maxSteps = 4) {
  const hit = GOALS.find((g) => g.id === goal)!.hit;
  const base = rows.filter(hit).length / Math.max(1, rows.length);
  let slice = rows;
  const steps: { dim: Dimension; value: string; n: number; rate: number }[] = [];
  const used = new Set<string>();
  for (let i = 0; i < maxSteps; i++) {
    let best: { dim: Dimension; value: string; n: number; rate: number; score: number } | null = null;
    for (const dim of TARGETABLE()) {
      if (used.has(dim.id) || dim.id === "variant" || dim.id === "icp") continue;
      for (const c of cut(slice, dim, goal, floor).cells) {
        if (c.n < floor || c.value === "Unknown") continue;
        const score = c.ci[0]; // rank by the pessimistic end of the interval
        if (!best || score > best.score) best = { dim, value: c.value, n: c.n, rate: c.rate, score };
      }
    }
    if (!best || best.rate <= (steps.at(-1)?.rate ?? base)) break;
    used.add(best.dim.id);
    slice = slice.filter((r) => best!.dim.get(r) === best!.value);
    steps.push({ dim: best.dim, value: best.value, n: best.n, rate: best.rate });
  }
  return { baseline: base, steps };
}

/* ------------------------------------------------------------------ */
/* Reply language                                                      */
/* ------------------------------------------------------------------ */

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function replyLanguage(rows: Row[]) {
  const replied = rows.filter((r) => r.r && r.r.classification !== "auto_reply") as (Row & { r: ReplyEvent })[];
  const meetRate = (xs: Row[]) => (xs.length ? xs.filter((x) => x.s.meeting_booked).length / xs.length : 0);
  const baseConv = meetRate(replied);

  const themeMap = new Map<string, Row[]>();
  for (const r of replied) for (const t of r.r.question_themes) themeMap.set(t, [...(themeMap.get(t) ?? []), r]);
  const themes = [...themeMap.entries()]
    .map(([theme, xs]) => ({ theme, n: xs.length, conv: meetRate(xs), lift: baseConv ? meetRate(xs) / baseConv : 0, examples: [...new Set(xs.flatMap((x) => x.r!.questions))].slice(0, 3), medianHours: median(xs.map((x) => x.r!.hours_to_reply)) }))
    .sort((a, b) => b.conv - a.conv);

  const phraseMap = new Map<string, Row[]>();
  for (const r of replied) for (const p of r.r.key_phrases) phraseMap.set(p, [...(phraseMap.get(p) ?? []), r]);
  const phrases = [...phraseMap.entries()].map(([phrase, xs]) => ({ phrase, n: xs.length, conv: meetRate(xs), positiveShare: xs.filter((x) => x.s.positive).length / xs.length })).filter((p) => p.n >= 5).sort((a, b) => b.n - a.n);

  const classes = new Map<string, number[]>();
  for (const r of rows) if (r.r) classes.set(r.r.classification, [...(classes.get(r.r.classification) ?? []), r.r.hours_to_reply]);
  const speedByClass = [...classes.entries()].map(([cls, hs]) => ({ cls, n: hs.length, median: median(hs) })).sort((a, b) => a.median - b.median);

  const buckets: [string, (h: number) => boolean][] = [["< 1 hour", (h) => h < 1], ["1–4 hours", (h) => h >= 1 && h < 4], ["4–24 hours", (h) => h >= 4 && h < 24], ["1–3 days", (h) => h >= 24 && h < 72], ["3+ days", (h) => h >= 72]];
  const speed = buckets.map(([label, f]) => {
    const xs = replied.filter((r) => f(r.r.hours_to_reply));
    return { label, n: xs.length, conv: meetRate(xs) };
  });

  const sentiment = (["positive", "neutral", "negative"] as const).map((s) => {
    const xs = replied.filter((r) => r.r.sentiment === s);
    return { sentiment: s, n: xs.length, conv: meetRate(xs) };
  });

  const askedAny = replied.filter((r) => r.r.questions.length > 0);
  const mirrored = replied.filter((r) => r.r.mirrored_terms.length > 0);

  return {
    repliedCount: replied.length,
    baseConv,
    themes,
    phrases,
    speedByClass,
    speed,
    sentiment,
    askedQuestionConv: meetRate(askedAny),
    noQuestionConv: meetRate(replied.filter((r) => !r.r.questions.length)),
    askedShare: replied.length ? askedAny.length / replied.length : 0,
    mirroredConv: meetRate(mirrored),
    notMirroredConv: meetRate(replied.filter((r) => !r.r.mirrored_terms.length)),
  };
}

/** How complete each field is — depth is only useful if it's filled in. */
export function fillRates(d: Dataset) {
  const pct = (n: number, d2: number) => (d2 ? n / d2 : 0);
  return {
    accounts: d.accounts.length,
    sends: d.sends.length,
    replies: d.replies.length,
    employee: pct(d.accounts.filter((a) => a.employee_count !== null).length, d.accounts.length),
    revenue: pct(d.accounts.filter((a) => a.annual_revenue_usd !== null).length, d.accounts.length),
    funding: pct(d.accounts.filter((a) => a.funding_stage && a.funding_stage !== "Unknown").length, d.accounts.length),
    attachmentTagged: pct(d.sends.filter((s) => s.attachment_type !== "None").length, d.sends.length),
    questionsCaptured: pct(d.replies.filter((r) => r.questions.length).length, d.replies.length),
  };
}

/* ------------------------------------------------------------------ */
/* Company-size fit across the funnel                                  */
/* ------------------------------------------------------------------ */

export const SIZE_DIMS = { employees: "employee_band", revenue: "revenue_band" } as const;

export interface FunnelRow {
  value: string;
  n: number;
  emailN: number;
  opened: number;
  replied: number;
  positive: number;
  booked: number;
  held: number;
  /** held ÷ booked */
  showRate: number;
  bookedCell: Cell;
  heldCell: Cell;
}

/** Every funnel stage for each value of a dimension (company size by default). */
export function funnelBy(rows: Row[], dimId: string, minN = 60): { total: FunnelRow; rows: FunnelRow[] } {
  const dim = DIMENSIONS.find((d) => d.id === dimId)!;
  const booked = cut(rows, dim, "meeting", minN);
  const held = cut(rows, dim, "held", minN);
  const stage = (sub: Row[], value: string): FunnelRow => {
    const email = sub.filter((r) => (r.s.channel ?? "email") === "email");
    const n = sub.length;
    const b = sub.filter((r) => r.s.meeting_booked).length;
    const h = sub.filter((r) => r.s.meeting_held).length;
    return {
      value,
      n,
      emailN: email.length,
      opened: email.length ? email.filter((r) => r.s.opened).length / email.length : 0,
      replied: n ? sub.filter((r) => r.s.replied && r.r?.classification !== "auto_reply").length / n : 0,
      positive: n ? sub.filter((r) => r.s.positive).length / n : 0,
      booked: n ? b / n : 0,
      held: n ? h / n : 0,
      showRate: b ? h / b : 0,
      bookedCell: booked.cells.find((c) => c.value === value)!,
      heldCell: held.cells.find((c) => c.value === value)!,
    };
  };
  return {
    total: stage(rows, "All"),
    rows: booked.cells.map((c) => stage(rows.filter((r) => dim.get(r) === c.value), c.value)),
  };
}

/** Sent → opened → replied → booked → held, per channel. */
export function channelFunnel(rows: Row[]) {
  const channels = (["Email", "LinkedIn", "WhatsApp"] as const).filter((ch) => ch !== "WhatsApp" || rows.some((r) => r.s.channel === "whatsapp"));
  return channels.map((ch) => {
    const sub = rows.filter((r) => channelLabel(r.s.channel) === ch);
    const n = sub.length || 1;
    return {
      channel: ch,
      n: sub.length,
      steps: [
        { label: "Sent", rate: 1 },
        ...(ch === "Email" ? [{ label: "Opened", rate: sub.filter((r) => r.s.opened).length / n }, { label: "Clicked", rate: sub.filter((r) => r.s.clicked).length / n }] : ch === "LinkedIn" ? [{ label: "Connected first", rate: sub.filter((r) => r.s.li_connected).length / n }] : []),
        { label: "Replied", rate: sub.filter((r) => r.s.replied).length / n },
        { label: "Booked", rate: sub.filter((r) => r.s.meeting_booked).length / n },
        { label: "Held", rate: sub.filter((r) => r.s.meeting_held).length / n },
      ],
    };
  });
}

/** Call language split by any account dimension (company size by default): what each segment actually talks about. */
export function callLanguageBy(calls: CallRecord[], accounts: Account[], band: string) {
  const acc = new Map(accounts.map((a) => [a.root_domain, a]));
  const dim = DIMENSIONS.find((d) => d.id === band && d.layer === "Account");
  const groups = new Map<string, CallRecord[]>();
  for (const c of calls) {
    const a = acc.get(c.root_domain);
    const v = a && dim ? dim.get({ a } as Row) : "Unknown";
    groups.set(v, [...(groups.get(v) ?? []), c]);
  }
  const share = (list: CallRecord[], key: "pains" | "objections" | "question_themes") => {
    const m = new Map<string, number>();
    for (const c of list) for (const x of c[key]) m.set(x, (m.get(x) ?? 0) + 1);
    return [...m.entries()].map(([label, k]) => ({ label, share: k / list.length, n: k })).sort((a, b) => b.share - a.share);
  };
  const all = share(calls, "pains");
  return [...groups.entries()]
    .map(([value, list]) => ({
      value,
      calls: list.length,
      pains: share(list, "pains").map((p) => ({ ...p, vsAll: (all.find((a) => a.label === p.label)?.share ?? 0) })),
      objections: share(list, "objections"),
      themes: share(list, "question_themes"),
      phrases: topPhrases(list.map((c) => [...c.quotes, ...c.questions].join(" ")), 8),
      quotes: list.flatMap((c) => c.quotes.map((q) => ({ q, company: c.company }))).slice(0, 3),
    }))
    .sort((a, b) => b.calls - a.calls);
}
