/**
 * Lookalike mix: the ingredient recipe for one new prospect.
 *
 * 1. Describe the prospect on the "who" dimensions (role function, seniority, the playbook
 *    segment, the installer's fit attributes, industry). Order = importance.
 * 2. Find past sends to people who match on all of them. Too few? Drop the least important
 *    dimension and widen, down to "everyone". Each level with enough data is a cohort.
 * 3. In every cohort, judge each ingredient value (angle, proof, CTA, channel order, timing…)
 *    against that cohort's own baseline.
 * 4. The deepest cohort with a verdict on an ingredient wins. So "VP Sales overall love the
 *    case-study angle, but VP Sales at 11–50 person companies never book from it" blocks it
 *    for a VP Sales at a 30-person company, and says why.
 */
import { CONFIG } from "./config";
import { functionOf, seniorityOf } from "./features";
import { DIMENSIONS, GOALS, SEGMENT_DIM, cut, type Dimension, type Goal, type Row } from "./insights";
import type { Account } from "./schema";

/** What gets chosen for a send. */
export const INGREDIENTS = ["angle", "attachment", "cta", "framework", "channel_mix", "word_count", "weekday", "hour"] as const;

const MIN_COHORT_SENDS = 120;
const MIN_COHORT_HITS = 6;
const MIN_VALUE_SENDS = 40;
const MIN_WIN_HITS = 4;
const WIN_LIFT = 1.15;
const LOSE_LIFT = 0.7;

export interface ProspectProfile {
  title?: string;
  /** Persona tag, when the prospect is already assigned one (e.g. from the campaign name). */
  persona?: string;
  account?: Partial<Account> | null;
}

export interface MixPick {
  ingredient: string;
  label: string;
  value: string;
  lift: number;
  n: number;
  hits: number;
  confidence: string;
  /** The lookalike group this verdict came from, e.g. "Revenue · VP · 51–200". */
  from: string;
  /** Set when a deeper (more similar) group overrides what a broader group says. */
  override?: string;
  /** Set when most of these sends came from one rep: the win may be the rep, not the ingredient. */
  repSkew?: string;
}

export interface Mix {
  goal: Goal;
  matchedOn: { id: string; label: string; value: string }[];
  cohorts: { name: string; sends: number; hits: number; rate: number }[];
  use: MixPick[];
  avoid: MixPick[];
  /** Ready-to-paste block for the opener writer. */
  prompt: string;
}

/** The "who" dimensions in order of importance: role first, then the configured segment, fit attributes, industry. */
export function matchDims(): Dimension[] {
  const ids = CONFIG.fit.matchOn.length
    ? CONFIG.fit.matchOn
    : ["function", "seniority", "icp", SEGMENT_DIM.id, ...CONFIG.fit.dimensions.map((d) => `fit_${d.key}`), "industry"];
  const seen = new Set<string>();
  return ids.map((id) => DIMENSIONS.find((d) => d.id === id)).filter((d): d is Dimension => Boolean(d) && !seen.has(d!.id) && Boolean(seen.add(d!.id)));
}

/** A stand-in row for the prospect, so every dimension's getter reads it the same way it reads history. */
function prospectRow(p: ProspectProfile): Row {
  const title = p.title ?? "";
  return {
    s: { title, seniority: title ? seniorityOf(title) : "Unknown", function: title ? functionOf(title) : "Unknown", icp: p.persona || "untagged" } as Row["s"],
    a: (p.account ?? undefined) as Account | undefined,
    r: undefined,
  };
}

const known = (v: string) => v && v !== "Unknown" && v !== "untagged" && v !== "Other";

export function buildMix(rows: Row[], p: ProspectProfile, goal?: Goal): Mix {
  const held = rows.filter((r) => r.s.meeting_held).length;
  const g: Goal = goal ?? (held >= 30 ? "held" : "meeting");
  const hit = GOALS.find((x) => x.id === g)!.hit;
  const me = prospectRow(p);

  // Only match on what we actually know about this prospect.
  const dims = matchDims()
    .map((d) => ({ d, v: d.get(me) }))
    .filter((x) => known(x.v));

  // Cohorts from broadest (everyone) to deepest (matches on every known dimension).
  const levels: { name: string; rows: Row[] }[] = [];
  for (let k = 0; k <= dims.length; k++) {
    const on = dims.slice(0, k);
    const sub = k === 0 ? rows : rows.filter((r) => on.every(({ d, v }) => d.get(r) === v));
    const hits = sub.filter(hit).length;
    if (k > 0 && (sub.length < MIN_COHORT_SENDS || hits < MIN_COHORT_HITS)) break; // deeper only gets thinner
    levels.push({ name: k === 0 ? "All prospects" : on.map((x) => x.v).join(" · "), rows: sub });
  }

  const use: MixPick[] = [];
  const avoid: MixPick[] = [];
  for (const id of INGREDIENTS) {
    const dim = DIMENSIONS.find((d) => d.id === id);
    if (!dim) continue;
    // value → latest (deepest) verdict, with the broader verdict it replaced
    const verdicts = new Map<string, { kind: "use" | "avoid" | "ok"; pick: MixPick; prev?: { kind: string; from: string } }>();
    for (const lvl of levels) {
      const { cells } = cut(lvl.rows, dim, g, MIN_VALUE_SENDS);
      for (const c of cells) {
        if (!known(c.value) || c.value === "None" || c.n < MIN_VALUE_SENDS) continue;
        const sig = c.confidence === "strong" || c.confidence === "directional";
        const kind = sig && c.z > 0 && c.lift >= WIN_LIFT && c.hits >= MIN_WIN_HITS ? "use" : sig && c.z < 0 && c.lift <= LOSE_LIFT ? "avoid" : "ok";
        const pick: MixPick = { ingredient: id, label: dim.label, value: c.value, lift: c.lift, n: c.n, hits: c.hits, confidence: c.confidence, from: lvl.name };
        const before = verdicts.get(c.value);
        // A thinner, closer group that isn't significant only overrides when it points the other way.
        if (kind === "ok" && before && ((before.kind === "use" && c.lift >= 1) || (before.kind === "avoid" && c.lift <= 1))) continue;
        verdicts.set(c.value, { kind, pick, prev: before && before.kind !== kind && before.kind !== "ok" ? { kind: before.kind, from: before.pick.from } : before?.prev });
      }
    }
    const list = [...verdicts.values()];
    for (const v of list.filter((x) => x.kind === "avoid")) {
      if (v.prev?.kind === "use") v.pick.override = `wins for ${v.prev.from}, but not for prospects like this one`;
      avoid.push(v.pick);
    }
    const best = list.filter((x) => x.kind === "use").sort((a, b) => b.pick.lift - a.pick.lift)[0];
    if (best) {
      const lvl = levels.find((l) => l.name === best.pick.from)!;
      const sub = lvl.rows.filter((r) => dim.get(r) === best.pick.value);
      const reps = new Map<string, number>();
      for (const r of sub) if (r.s.sender && r.s.sender !== "Unknown") reps.set(r.s.sender, (reps.get(r.s.sender) ?? 0) + 1);
      const top = [...reps.entries()].sort((a, b) => b[1] - a[1])[0];
      if (reps.size > 1 && top && top[1] / sub.length >= 0.7) best.pick.repSkew = `${Math.round((top[1] / sub.length) * 100)}% sent by ${top[0]}, so this may be the rep, not the ingredient`;
      if (best.prev?.kind === "avoid") best.pick.override = `loses for ${best.prev.from}, but wins for prospects like this one`;
      use.push(best.pick);
    }
  }
  use.sort((a, b) => b.lift - a.lift);
  avoid.sort((a, b) => a.lift - b.lift);

  const goalWord = g === "held" ? "meetings held" : "meetings booked";
  const x = (l: number) => `${l.toFixed(1)}×`;
  const deepest = levels.at(-1)!;
  const lines: string[] = [];
  lines.push(`Ingredient mix for this prospect, learned from ${deepest.rows.length.toLocaleString("en-US")} past sends to similar prospects (${deepest.name}).`);
  if (use.length) lines.push("Use:", ...use.map((u) => `- ${u.label}: ${u.value} (${x(u.lift)} ${goalWord}, n=${u.n}, from ${u.from}${u.override ? `; ${u.override}` : ""}${u.repSkew ? `; caution: ${u.repSkew}` : ""})`));
  if (avoid.length) lines.push("Never use:", ...avoid.map((a) => `- ${a.label}: ${a.value} (${x(a.lift)} ${goalWord}, n=${a.n}, from ${a.from}${a.override ? `; ${a.override}` : ""})`));
  if (!use.length && !avoid.length) lines.push("No ingredient has cleared the bar for prospects like this yet. Write from the evidence only.");

  return {
    goal: g,
    matchedOn: dims.slice(0, Math.max(0, levels.length - 1)).map(({ d, v }) => ({ id: d.id, label: d.label, value: v })),
    cohorts: levels.map((l) => ({ name: l.name, sends: l.rows.length, hits: l.rows.filter(hit).length, rate: l.rows.length ? l.rows.filter(hit).length / l.rows.length : 0 })),
    use,
    avoid,
    prompt: lines.join("\n"),
  };
}
