/**
 * Recommend Scale / Trap / Kill / Iterate lines from a team's own unit economics.
 * Used by the setup skill: npx tsx -e "import {recommendVerdicts} from './src/lib/economics'; console.log(recommendVerdicts({...}).explain.join('\n'))"
 *
 *   value of a booked meeting = deal value × show rate × close rate (from a held meeting)
 *   break-even meeting rate   = cost per send ÷ value of a booked meeting
 *   Kill  = under break-even: the sends cost more than the meetings they make are worth
 *   Scale = target return × break-even, and never below 1.25× their current meeting rate
 *   Trap  = replies well above normal while meetings stay under the Scale line
 *   Wait  = enough sends to expect about 3 meetings at the Scale line
 */

export interface Economics {
  /** First-year value of a new customer, USD */
  dealValueUsd: number;
  /** Share of held meetings that become customers, 0–1 */
  closeRateFromHeld: number;
  /** Share of booked meetings that happen, 0–1 (about 0.7 if unknown) */
  showRate: number;
  /** All-in cost of one send: tools, data, domains, and people time, USD */
  costPerSendUsd: number;
  /** How many times its cost a campaign must return to be worth scaling (default 3) */
  targetReturn?: number;
}

export interface Baseline {
  /** Current reply rate, % of sends */
  replyRate?: number | null;
  /** Current meetings booked, % of sends */
  meetingRate?: number | null;
}

export interface VerdictLines {
  scaleMeetingRate: number;
  trapReplyRate: number;
  trapMeetingRate: number;
  killMeetingRate: number;
  minSends: number;
  valuePerBookedUsd: number;
  breakEvenMeetingRate: number;
  explain: string[];
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const usd = (n: number) => (n < 10 ? `$${n.toFixed(2)}` : `$${Math.round(n).toLocaleString("en-US")}`);

export function recommendVerdicts(e: Economics, base: Baseline = {}): VerdictLines {
  const R = e.targetReturn && e.targetReturn > 0 ? e.targetReturn : 3;
  const valuePerBooked = e.dealValueUsd * e.showRate * e.closeRateFromHeld;
  if (!(valuePerBooked > 0) || !(e.costPerSendUsd >= 0)) throw new Error("Deal value, show rate and close rate must all be above zero");
  const breakEven = (100 * e.costPerSendUsd) / valuePerBooked; // % of sends
  const fromEconomics = breakEven * R;
  const fromBaseline = base.meetingRate ? base.meetingRate * 1.25 : 0;
  const scale = round(Math.max(fromEconomics, fromBaseline, 0.05));
  const kill = round(breakEven, 3);
  const trapReply = round(base.replyRate ? Math.max(5, base.replyRate * 1.5) : 7.5, 1);
  const minSends = Math.min(2000, Math.max(150, Math.ceil(3 / (scale / 100) / 50) * 50));

  const explain = [
    `A booked meeting is worth about ${usd(valuePerBooked)} to you (${usd(e.dealValueUsd)} deal × ${Math.round(e.showRate * 100)}% show × ${Math.round(e.closeRateFromHeld * 100)}% close).`,
    `At ${usd(e.costPerSendUsd)} a send, you break even when ${round(breakEven, 3)}% of sends book a meeting.`,
    `Kill: under ${kill}% of sends booking. The campaign costs more than it earns.`,
    fromBaseline > fromEconomics
      ? `Scale: ${scale}% or more. Your target return (${R}×) would be ${round(fromEconomics)}%, but you already book ${base.meetingRate}%, so Scale is set 25% above what you do today.`
      : `Scale: ${scale}% or more. That returns ${R}× what the sends cost.`,
    `Trap: ${trapReply}%+ reply rate while meetings stay under ${scale}%. People are curious, not buying.`,
    `Iterate: everything in between. Change one ingredient and retest.`,
    `Too early to call: under ${minSends.toLocaleString("en-US")} sends, enough to expect about 3 meetings at the Scale line.`,
  ];
  return { scaleMeetingRate: scale, trapReplyRate: trapReply, trapMeetingRate: scale, killMeetingRate: kill, minSends, valuePerBookedUsd: round(valuePerBooked, 0), breakEvenMeetingRate: round(breakEven, 3), explain };
}
