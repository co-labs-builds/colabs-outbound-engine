import type { Campaign } from "@/data/mockExperiments";
import { CONFIG } from "./config";

export const pct = (n: number, d: number) => (d === 0 ? 0 : (n / d) * 100);
export const fmtPct = (v: number, digits = 1) => `${v.toFixed(digits)}%`;
export const fmtInt = (n: number) => n.toLocaleString("en-US");

export type VerdictKind = "SCALE" | "TRAP" | "KILL" | "ITERATE";

export interface Verdict {
  kind: VerdictKind;
  label: string;
  reason: string;
}

export interface CampaignStats extends Campaign {
  replyRate: number;
  positiveRate: number;
  meetingRate: number;
  replyToMeeting: number;
  decay: number;
  verdict: Verdict;
}

/**
 * Verdict rules, ordered, first match wins. Thresholds come from ensemble.config.json → verdicts
 * (defaults shown).
 *  (wait)   fewer than minSends sends: ITERATE, "too early to call" (minSends 0 = off)
 *  KILL     cliché hits in the opener AND reply rate decaying week over week
 *  KILL     meeting rate under killMeetingRate, the break-even floor from their economics (null = off)
 *  SCALE    meeting rate ≥ 1.5% of sent
 *  TRAP     reply rate ≥ 7.5% but meeting rate < 1.0% (people answer, nobody books)
 *  ITERATE  everything else
 * The setup skill can set every threshold from the installer's own economics (see ensemble.config.json → economics).
 */
export function verdictFor(c: Campaign): Verdict {
  const replyRate = pct(c.replies, c.sent);
  const meetingRate = pct(c.meetings, c.sent);
  const w = c.weeklyReply;
  const decay = w.length > 1 ? w[w.length - 1] - w[0] : 0;
  const v = CONFIG.verdicts;
  if (v.minSends > 0 && c.sent < v.minSends) {
    return { kind: "ITERATE", label: "ITERATE: Too Early to Call", reason: `${fmtInt(c.sent)} of ${fmtInt(v.minSends)} sends needed before a verdict` };
  }
  if (c.clicheHits > 0 && decay < -v.killReplyDropPts) {
    return { kind: "KILL", label: "KILL: Cliché Opener Decay", reason: `${c.clicheHits} banned phrases; reply rate fell ${Math.abs(decay).toFixed(1)} pts since launch` };
  }
  if (v.killMeetingRate !== null && meetingRate < v.killMeetingRate) {
    return { kind: "KILL", label: "KILL: Below Break-Even", reason: `${fmtPct(meetingRate, 2)} of sends book, under the ${fmtPct(v.killMeetingRate, 2)} it takes to pay for the sends` };
  }
  if (meetingRate >= v.scaleMeetingRate) {
    return { kind: "SCALE", label: "SCALE: High Booking Conv.", reason: `${fmtPct(meetingRate)} of sends book, at or above your ${fmtPct(v.scaleMeetingRate)} scale line` };
  }
  if (replyRate >= v.trapReplyRate && meetingRate < v.trapMeetingRate) {
    return { kind: "TRAP", label: "TRAP: High Replies / Low Meetings", reason: `${fmtPct(replyRate)} reply but only ${fmtPct(meetingRate)} book: curiosity, not intent` };
  }
  return { kind: "ITERATE", label: "ITERATE: Hold & Retest", reason: "Middle of the pack: swap the proof asset or tighten the CTA" };
}

export function withStats(c: Campaign): CampaignStats {
  const w = c.weeklyReply;
  return {
    ...c,
    replyRate: pct(c.replies, c.sent),
    positiveRate: pct(c.positive, c.replies),
    meetingRate: pct(c.meetings, c.sent),
    replyToMeeting: pct(c.meetings, c.replies),
    decay: w.length > 1 ? w[w.length - 1] - w[0] : 0,
    verdict: verdictFor(c),
  };
}

export function rollup(cs: Campaign[]) {
  const sent = cs.reduce((a, c) => a + c.sent, 0);
  const replies = cs.reduce((a, c) => a + c.replies, 0);
  const positive = cs.reduce((a, c) => a + c.positive, 0);
  const meetings = cs.reduce((a, c) => a + c.meetings, 0);
  const dedupe = cs.reduce((a, c) => a + c.dedupeCaught, 0);
  return { count: cs.length, sent, replies, positive, meetings, dedupe, replyRate: pct(replies, sent), meetingRate: pct(meetings, sent) };
}
