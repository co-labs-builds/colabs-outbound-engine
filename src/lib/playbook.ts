/**
 * Playbook memory.
 *
 * Everything Insights learns (what books and holds meetings, by company size)
 * is boiled down into rules the opener writer follows. It is rebuilt from the
 * timeline, so every new reply, booking, show-up and call transcript tightens
 * it. A rule only gets in when the sample backs it; thin patterns stay out
 * until there's enough data, then they show up on their own.
 */
import type { Dataset } from "./schema";
import { DIMENSIONS, GOALS, SEGMENT_DIM, callLanguageBy, cut, joinDataset, replyLanguage, segmentOf, type Confidence, type Dimension, type Goal, type Row } from "./insights";
import type { Account } from "./schema";
import { fnv1a } from "./engine";

export interface Evidence {
  n: number;
  hits: number;
  rate: number;
  base: number;
  lift: number;
  confidence: Confidence;
}

export interface Rule {
  /** Stable key: dimension + value, so versions can be compared. */
  id: string;
  kind: "do" | "avoid";
  dim: string;
  value: string;
  text: string;
  ev: Evidence;
}

export interface SegmentPlay {
  band: string;
  sends: number;
  booked: number;
  held: number;
  showRate: number;
  status: "proven" | "learning" | "too early";
  rules: Rule[];
  pains: string[];
  objections: string[];
  phrases: string[];
  quotes: string[];
}

export interface Trap {
  variant: string;
  n: number;
  replyRate: number;
  meetingRate: number;
}

export interface Maturity {
  level: 0 | 1 | 2 | 3;
  label: string;
  note: string;
}

export interface Playbook {
  version: string;
  built_at: string;
  goal: Goal;
  stats: { sends: number; replies: number; booked: number; held: number; calls: number };
  maturity: Maturity;
  rules: Rule[];
  traps: Trap[];
  mirror: string[];
  objections: { label: string; share: number }[];
  segments: SegmentPlay[];
}

/** The levers a writer can actually pull. Account traits pick the segment; they aren't rules. */
const LEVERS = ["angle", "framework", "cta", "attachment", "attachment_pain", "word_count", "depth", "cliche", "channel_mix", "li_connected", "hour", "weekday", "seniority", "function"];

function doText(dim: string, v: string): string {
  switch (dim) {
    case "angle": return `Lead with the ${v.toLowerCase()} angle`;
    case "framework": return `Write it as ${v}`;
    case "cta": return `Close with a ${v.toLowerCase()}`;
    case "attachment": return v === "None" ? "Send it without an attachment" : `Attach the ${v.toLowerCase()}`;
    case "attachment_pain": return v === "None" ? "Skip the proof asset" : `Use an asset that answers "${v.toLowerCase()}"`;
    case "word_count": return `Keep it to ${v}`;
    case "depth": return `Use ${v.replace(" evidence terms", "")} evidence terms from their job post or stack`;
    case "cliche": return v === "None" ? "Zero clichés" : `Clichés: ${v}`;
    case "channel_mix": return `Run it as ${v}`;
    case "li_connected": return v === "Connected" ? "Connect on LinkedIn before the first email" : "Don't wait on a LinkedIn connect";
    case "hour": return `Send ${v}, their time`;
    case "weekday": return `Send on ${v}`;
    case "seniority": return `Aim at ${v}`;
    case "function": return `Aim at ${v} leaders`;
    default: return `${dim}: ${v}`;
  }
}

function avoidText(dim: Dimension, v: string): string {
  switch (dim.id) {
    case "angle": return `Don't lead with the ${v.toLowerCase()} angle`;
    case "framework": return `Don't write it as ${v}`;
    case "cta": return `Don't close with a ${v.toLowerCase()}`;
    case "attachment": return v === "None" ? "Don't send it without an asset" : `Don't attach the ${v.toLowerCase()}`;
    case "word_count": return `Don't run ${v}`;
    case "cliche": return v === "None" ? "Clichés aren't the issue here" : `Cut clichés (${v} hurts)`;
    case "hour": return `Don't send ${v}`;
    case "depth": return `Never send with ${v.replace(" evidence terms", "")} evidence terms`;
    case "channel_mix": return `Don't run it as ${v} only`;
    case "weekday": return `Don't send on ${v}`;
    default: return `Avoid ${dim.label.toLowerCase()}: ${v}`;
  }
}

/** Rules for one slice of sends. Only patterns that clear the significance bar get in. */
export function rulesFor(rows: Row[], goal: Goal, minN: number): Rule[] {
  const out: Rule[] = [];
  for (const id of LEVERS) {
    const dim = DIMENSIONS.find((d) => d.id === id)!;
    const { baseline, cells } = cut(rows, dim, goal, minN);
    const usable = cells.filter((c) => c.value !== "Unknown" && c.n >= minN && (c.confidence === "strong" || c.confidence === "directional"));
    // A "do" needs real wins behind it, not just a big lift on a handful of meetings.
    const minHits = 5;
    const best = usable.filter((c) => c.z > 0 && c.hits >= minHits).sort((a, b) => b.z - a.z)[0];
    const worst = usable.filter((c) => c.z < 0).sort((a, b) => a.z - b.z)[0];
    const ev = (c: typeof best): Evidence => ({ n: c.n, hits: c.hits, rate: c.rate, base: baseline, lift: c.lift, confidence: c.confidence });
    if (best) out.push({ id: `${id}=${best.value}`, kind: "do", dim: id, value: best.value, text: doText(id, best.value), ev: ev(best) });
    // On a two-way lever the "avoid" is just the "do" restated; keep one.
    const twoWay = cells.filter((c) => c.value !== "Unknown").length <= 2;
    if (worst && !(best && twoWay) && !(id === "attachment_pain" && worst.value === "None")) out.push({ id: `!${id}=${worst.value}`, kind: "avoid", dim: id, value: worst.value, text: avoidText(dim, worst.value), ev: ev(worst) });
  }
  const strength = (r: Rule) => (r.ev.confidence === "strong" ? 2 : 1) * Math.abs(Math.log(Math.max(r.ev.lift, 0.01)));
  return out.sort((a, b) => (a.kind === b.kind ? strength(b) - strength(a) : a.kind === "do" ? -1 : 1));
}

function maturityOf(booked: number, held: number): Maturity {
  const m = Math.max(booked, held);
  if (m < 20) return { level: 0, label: "Too early", note: `Rules are hypotheses until about 20 meetings. ${20 - m} to go.` };
  if (m < 60) return { level: 1, label: "Learning", note: `Directional rules only. ${60 - m} more meetings before most rules can be called proven.` };
  if (m < 150) return { level: 2, label: "Proven", note: `Rules hold at the 95% level. Segment-level rules firm up past 150 meetings (${150 - m} to go).` };
  return { level: 3, label: "Tight", note: "Enough meetings to run rules per company size with confidence." };
}

export function buildPlaybook(d: Dataset, opts: { builtAt?: string } = {}): Playbook {
  const rows = joinDataset(d);
  const booked = rows.filter((r) => r.s.meeting_booked).length;
  const held = rows.filter((r) => r.s.meeting_held).length;
  // Optimize for meetings that actually happen once there are enough of them.
  const goal: Goal = held >= 30 ? "held" : "meeting";
  const hit = GOALS.find((g) => g.id === goal)!.hit;
  const minN = 60;

  const rules = rulesFor(rows, goal, minN);

  // Traps: variants that win replies and lose meetings.
  const variantDim = DIMENSIONS.find((x) => x.id === "variant")!;
  const rep = cut(rows, variantDim, "reply", 100);
  const met = cut(rows, variantDim, "meeting", 100);
  const traps: Trap[] = rep.cells
    .map((c) => ({ c, m: met.cells.find((x) => x.value === c.value)! }))
    .filter(({ c, m }) => c.n >= 100 && c.lift >= 1.15 && m.lift <= 0.85)
    .map(({ c, m }) => ({ variant: c.value, n: c.n, replyRate: c.rate, meetingRate: m.rate }))
    .sort((a, b) => b.replyRate - a.replyRate);

  const lang = replyLanguage(rows);
  const mirror = [...lang.phrases].sort((a, b) => b.n - a.n || a.phrase.localeCompare(b.phrase)).filter((p) => p.positiveShare >= 0.5).slice(0, 8).map((p) => p.phrase);

  const replied = rows.filter((r) => r.r && r.r.classification !== "auto_reply");
  const objCounts = new Map<string, number>();
  for (const r of replied) if (/objection|timing|agency/.test(r.r!.classification)) objCounts.set(r.r!.classification, (objCounts.get(r.r!.classification) ?? 0) + 1);
  const OBJ_LABEL: Record<string, string> = { objection_have_agency: "Already has an agency or in-house team", objection_timing: "Timing / budget cycle" };
  const objections = [...objCounts.entries()].map(([k, n]) => ({ label: OBJ_LABEL[k] ?? k, share: replied.length ? n / replied.length : 0 })).sort((a, b) => b.share - a.share);

  const calls = d.calls ?? [];
  const callLang = calls.length ? callLanguageBy(calls, d.accounts, SEGMENT_DIM.id) : [];
  const bandDim = SEGMENT_DIM;
  const segMin = 40;
  // Fixed order when the dimension has one; otherwise the values seen in the data, most common first.
  const seen = new Map<string, number>();
  for (const r of rows) { const v = bandDim.get(r); seen.set(v, (seen.get(v) ?? 0) + 1); }
  const segOrder = bandDim.order ?? [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v).slice(0, 12);
  const segments: SegmentPlay[] = segOrder
    .filter((b) => b !== "Unknown")
    .map((band) => {
      const sub = rows.filter((r) => bandDim.get(r) === band);
      const b = sub.filter((r) => r.s.meeting_booked).length;
      const h = sub.filter((r) => r.s.meeting_held).length;
      const goalHits = sub.filter(hit).length;
      const status: SegmentPlay["status"] = sub.length < 150 || goalHits < 8 ? "too early" : goalHits < 25 ? "learning" : "proven";
      const cl = callLang.find((c) => c.value === band);
      return {
        band,
        sends: sub.length,
        booked: b,
        held: h,
        showRate: b ? h / b : 0,
        status,
        rules: status === "too early" ? [] : rulesFor(sub, goal, segMin).slice(0, 6),
        pains: cl?.pains.slice(0, 3).map((p) => p.label) ?? [],
        objections: cl?.objections.slice(0, 2).map((o) => o.label) ?? [],
        phrases: cl?.phrases.slice(0, 3).map((p) => p.phrase) ?? [],
        quotes: cl?.quotes.slice(0, 2).map((q) => q.q) ?? [],
      };
    })
    .filter((s) => s.sends > 0);

  const body = { goal, rules: rules.map((r) => r.id), traps: traps.map((t) => t.variant), mirror, segments: segments.map((s) => [s.band, s.status, s.rules.map((r) => r.id)]) };
  return {
    version: fnv1a(JSON.stringify(body)).slice(0, 8),
    built_at: opts.builtAt ?? new Date().toISOString(),
    goal,
    stats: { sends: rows.length, replies: replied.length, booked, held, calls: calls.length },
    maturity: maturityOf(booked, held),
    rules,
    traps,
    mirror,
    objections,
    segments,
  };
}

/* ------------------------------------------------------------------ */
/* What changed between two versions                                   */
/* ------------------------------------------------------------------ */

export interface Change {
  kind: "added" | "dropped" | "firmed";
  scope: string;
  text: string;
}

export function diffPlaybooks(prev: Playbook | null, next: Playbook): Change[] {
  if (!prev) return next.rules.map((r) => ({ kind: "added" as const, scope: "All sizes", text: r.text }));
  const out: Change[] = [];
  const cmp = (scope: string, a: Rule[], b: Rule[]) => {
    const am = new Map(a.map((r) => [r.id, r]));
    const bm = new Map(b.map((r) => [r.id, r]));
    for (const r of b) {
      const old = am.get(r.id);
      if (!old) out.push({ kind: "added", scope, text: r.text });
      else if (old.ev.confidence !== "strong" && r.ev.confidence === "strong") out.push({ kind: "firmed", scope, text: r.text });
    }
    for (const r of a) if (!bm.has(r.id)) out.push({ kind: "dropped", scope, text: r.text });
  };
  cmp("All sizes", prev.rules, next.rules);
  for (const s of next.segments) cmp(`${s.band} employees`, prev.segments.find((p) => p.band === s.band)?.rules ?? [], s.rules);
  for (const t of next.traps) if (!prev.traps.some((p) => p.variant === t.variant)) out.push({ kind: "added", scope: "Traps", text: `Stop scaling ${t.variant}: high replies, few meetings` });
  return out;
}

/** Rebuild the playbook at points in time to show it tightening as data comes in. */
export function playbookTimeline(d: Dataset, points = [0.2, 0.4, 0.6, 0.8, 1]) {
  const sorted = [...d.sends].sort((a, b) => a.sent_at.localeCompare(b.sent_at));
  let prev: Playbook | null = null;
  return points.map((p) => {
    const cutIdx = Math.max(1, Math.round(sorted.length * p));
    const until = sorted[cutIdx - 1].sent_at;
    const keep = new Set(sorted.slice(0, cutIdx).map((s) => s.send_id));
    const pb = buildPlaybook({ accounts: d.accounts, sends: sorted.slice(0, cutIdx), replies: d.replies.filter((r) => keep.has(r.send_id)), calls: (d.calls ?? []).filter((c) => !c.send_id || keep.has(c.send_id)) }, { builtAt: until });
    const changes = diffPlaybooks(prev, pb);
    prev = pb;
    return { until, share: p, playbook: pb, changes };
  });
}

/* ------------------------------------------------------------------ */
/* The brief handed to the opener writer                               */
/* ------------------------------------------------------------------ */

export interface Brief {
  version: string;
  segment: string | null;
  segmentStatus: SegmentPlay["status"] | null;
  do: Rule[];
  avoid: Rule[];
  preferAngle: string | null;
  preferCta: string | null;
  mirror: string[];
  objections: string[];
  quotes: string[];
  traps: string[];
  prompt: string;
}

const x = (n: number) => `${n.toFixed(1)}×`;

/** `account` = the prospect's company; `segmentValue` overrides it (the UI picks a segment directly). */
export function briefFor(pb: Playbook, account?: Partial<Account> | null, segmentValue?: string): Brief {
  const value = segmentValue ?? (account ? segmentOf(account as Account) : "");
  const seg = value && value !== "Unknown" ? pb.segments.find((s) => s.band === value) ?? null : null;
  const segRules = seg?.status === "too early" ? [] : seg?.rules ?? [];
  // Segment rules win; global rules fill in the levers the segment hasn't settled.
  const covered = new Set(segRules.map((r) => r.dim));
  const merged = [...segRules, ...pb.rules.filter((r) => !covered.has(r.dim))];
  const doRules = merged.filter((r) => r.kind === "do").slice(0, 6);
  const avoidRules = merged.filter((r) => r.kind === "avoid").slice(0, 4);
  const goalWord = pb.goal === "held" ? "meetings held" : "meetings booked";

  const lines: string[] = [];
  lines.push(`Playbook v${pb.version}, learned from ${pb.stats.sends.toLocaleString("en-US")} sends and ${pb.stats.booked} booked meetings (${pb.maturity.label.toLowerCase()}).`);
  if (seg) lines.push(`This prospect: ${SEGMENT_DIM.id === "employee_band" ? `${seg.band} employees` : `${SEGMENT_DIM.label.toLowerCase()} ${seg.band}`} (${seg.status === "too early" ? "not enough data for this segment yet, using overall rules" : `${seg.status} for this segment`}).`);
  if (doRules.length) lines.push("Do:", ...doRules.map((r) => `- ${r.text} (${x(r.ev.lift)} ${goalWord}, n=${r.ev.n})`));
  if (avoidRules.length) lines.push("Avoid:", ...avoidRules.map((r) => `- ${r.text} (${x(r.ev.lift)} ${goalWord}, n=${r.ev.n})`));
  const objections = seg?.objections.length ? seg.objections : pb.objections.slice(0, 2).map((o) => o.label);
  if (objections.length) lines.push(`Objections this buyer raises, answer one before they ask: ${objections.join("; ")}.`);
  const mirror = [...(seg?.phrases ?? []), ...pb.mirror].slice(0, 6);
  if (mirror.length) lines.push(`Words this buyer uses (mirror them where they fit naturally): ${mirror.map((m) => `"${m}"`).join(", ")}.`);
  if (pb.traps.length) lines.push(`Don't copy these variants, they win replies but not meetings: ${pb.traps.map((t) => t.variant).join(", ")}.`);
  if (!doRules.length && !avoidRules.length) lines.push("No rules have cleared the bar yet. Write from the evidence only.");
  else if (pb.maturity.level === 0) lines.push("Treat every rule above as a hypothesis; the sample is still small.");

  return {
    version: pb.version,
    segment: seg?.band ?? null,
    segmentStatus: seg?.status ?? null,
    do: doRules,
    avoid: avoidRules,
    preferAngle: doRules.find((r) => r.dim === "angle")?.value ?? null,
    preferCta: doRules.find((r) => r.dim === "cta")?.value ?? null,
    mirror,
    objections,
    quotes: seg?.quotes ?? [],
    traps: pb.traps.map((t) => t.variant),
    prompt: lines.join("\n"),
  };
}
