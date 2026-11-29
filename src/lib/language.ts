/**
 * Customer language from calls. Only the prospect side is mined, so the
 * output is how buyers describe the problem, not how we pitch it.
 */
import { replyFeatures } from "./features";
import type { TranscriptSegment } from "./touches";

export const PAIN_RULES: [string, RegExp][] = [
  ["Dirty / duplicate data", /\b(duplicat|dirty data|data (?:is a |is )?mess|bad data|data hygiene|clean(?:ing)? up (?:the )?(?:crm|data)|garbage)\w*/i],
  ["Pipeline coverage", /\b(pipeline (?:coverage|gap|is thin|dried)|not enough pipeline|need more (?:meetings|pipeline|opps)|top of (?:the )?funnel)\b/i],
  ["Outbound not working", /\b(outbound (?:isn'?t|is not|stopped|doesn'?t) work|reply rates? (?:are|is) (?:down|low|terrible)|nobody (?:replies|responds)|emails? (?:land|go) in spam|deliverability)\b/i],
  ["Board / investor pressure", /\b(board|investors?|our (?:pe|vc) (?:firm|partner)|operating partner|cac|payback|efficien(?:t|cy) growth|burn)\b/i],
  ["No ops owner / bandwidth", /\b(no one owns|nobody owns|don'?t have (?:a|anyone|the) (?:ops|revops|person)|bandwidth|stretched thin|one person doing|wearing (?:a lot of|many) hats)\b/i],
  ["Hiring / ramp", /\b(hiring (?:a|our|the)|first (?:revops|ops|sdr|ae) hire|ramp(?:ing)?|onboard(?:ing)? (?:reps|new))\b/i],
  ["Reporting / attribution", /\b(attribution|can'?t (?:see|tell|report)|reporting|dashboards?|source of truth|forecast)\b/i],
  ["Tool sprawl / cost", /\b(too many tools|tool sprawl|paying for|clay credits|expensive|stack is a mess|zapier hell|duct tape)\b/i],
  ["Speed to lead / routing", /\b(speed to lead|routing|leads? (?:sit|sits|go cold)|round robin|hand-?off)\b/i],
  ["New market / motion", /\b(new (?:market|segment|vertical|motion|icp)|move upmarket|enterprise motion|expand(?:ing)? into)\b/i],
];

export const OBJECTION_RULES: [string, RegExp][] = [
  ["Already have an agency", /\b(agency|already (?:work|have|use)|another (?:firm|vendor)|partner for this)\b/i],
  ["Build in-house", /\b(in-?house|hire (?:someone|a person|for it)|our team can|build it ourselves)\b/i],
  ["Timing", /\b(next quarter|not (?:right )?now|after (?:the|our)|in a few months|bad timing|q[1-4])\b/i],
  ["Budget", /\b(budget|too expensive|can'?t afford|cost(?:s)? too|price is)\b/i],
  ["Tried before, burned", /\b(tried (?:this|that|it|an agency) before|got burned|didn'?t work last time|last agency)\b/i],
  ["Lock-in / control", /\b(lock(?:ed)?[- ]in|own (?:the|our) (?:data|stack|tables)|control over|access to our)\b/i],
];

const STOP = new Set(
  "the a an and or but to of in on for with at by from it this that is are was were be been we you they i our your their my me us so just like yeah um uh kind sort really very also then than there here what which who when where how do does did have has had can could would should will not no yes okay ok right know think mean get got going go".split(" "),
);

export function sentences(text: string) {
  return text.split(/(?<=[.?!])\s+/).map((s) => s.trim()).filter(Boolean);
}

/** 2–3 word phrases ranked by frequency, stopword-trimmed. */
export function topPhrases(texts: string[], limit = 20) {
  const counts = new Map<string, number>();
  for (const t of texts) {
    const words = t.toLowerCase().replace(/[^a-z0-9'\s-]/g, " ").split(/\s+/).filter(Boolean);
    const seen = new Set<string>();
    for (let n = 2; n <= 3; n++) {
      for (let i = 0; i + n <= words.length; i++) {
        const g = words.slice(i, i + n);
        if (STOP.has(g[0]) || STOP.has(g[n - 1]) || g.some((w) => w.length < 3 && !/^\d/.test(w))) continue;
        const k = g.join(" ");
        if (seen.has(k)) continue; // count once per document
        seen.add(k);
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
  }
  return [...counts.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([phrase, count]) => ({ phrase, count }));
}

/** Which segments are the prospect: explicit flag, else any speaker whose email isn't ours, else every speaker who isn't the first host. */
export function prospectText(segments: TranscriptSegment[] | undefined, fallback: string, selfDomains: string[]) {
  if (!segments?.length) return fallback;
  const ours = (e?: string) => Boolean(e && selfDomains.some((d) => e.toLowerCase().endsWith("@" + d)));
  let picked = segments.filter((s) => s.prospect === true);
  if (!picked.length && segments.some((s) => s.email)) picked = segments.filter((s) => s.email && !ours(s.email));
  if (!picked.length) {
    const host = segments[0]?.speaker;
    picked = segments.filter((s) => s.speaker !== host);
  }
  return picked.map((s) => s.text).join(" ");
}

export function mineCall(text: string) {
  const f = replyFeatures(text);
  const ss = sentences(text);
  const pains = PAIN_RULES.filter(([, re]) => re.test(text)).map(([p]) => p);
  const objections = OBJECTION_RULES.filter(([, re]) => re.test(text)).map(([o]) => o);
  const quotes = ss
    .filter((s) => {
      const w = s.split(/\s+/).length;
      return w >= 8 && w <= 40 && PAIN_RULES.some(([, re]) => re.test(s));
    })
    .slice(0, 4);
  return {
    prospect_words: text.split(/\s+/).filter(Boolean).length,
    pains,
    objections,
    questions: f.questions.slice(0, 12),
    question_themes: f.question_themes,
    key_phrases: f.key_phrases,
    quotes,
  };
}
