/**
 * Qualified or not, by the installer's own criteria (ensemble.config.json → qualification).
 * With no criteria set, every prospect comes back `null` (unknown) rather than guessed.
 */
import { CONFIG } from "./config";

export interface QualifyInput {
  employees?: number | null;
  revenueUsd?: number | null;
  fundingStage?: string | null;
  industry?: string | null;
  title?: string | null;
}

export interface Qualification {
  /** true = fits, false = fails at least one rule, null = no rules set or no data to judge */
  qualified: boolean | null;
  reasons: string[];
}

const has = (list: string[], v?: string | null) => Boolean(v) && list.some((x) => v!.toLowerCase().includes(x.toLowerCase()));

export function qualify(p: QualifyInput): Qualification {
  const q = CONFIG.qualification;
  const fails: string[] = [];
  const passes: string[] = [];
  let judged = 0;

  const inRange = (label: string, v: number | null | undefined, r: { min: number | null; max: number | null }) => {
    if (r.min === null && r.max === null) return;
    if (v === null || v === undefined) return;
    judged++;
    if (r.min !== null && v < r.min) fails.push(`${label} ${v.toLocaleString("en-US")} is under ${r.min.toLocaleString("en-US")}`);
    else if (r.max !== null && v > r.max) fails.push(`${label} ${v.toLocaleString("en-US")} is over ${r.max.toLocaleString("en-US")}`);
    else passes.push(`${label} in range`);
  };
  inRange("Employees", p.employees, q.employees);
  inRange("Revenue", p.revenueUsd, q.revenueUsd);

  const list = (label: string, v: string | null | undefined, allow: string[], deny: string[] = []) => {
    if (!v || (!allow.length && !deny.length)) return;
    judged++;
    if (deny.length && has(deny, v)) fails.push(`${label} "${v}" is excluded`);
    else if (allow.length && !has(allow, v)) fails.push(`${label} "${v}" isn't a target`);
    else passes.push(`${label} fits`);
  };
  list("Funding stage", p.fundingStage, q.fundingStages);
  list("Industry", p.industry, q.industries, q.excludeIndustries);
  list("Title", p.title, q.titleKeywords, q.excludeTitleKeywords);

  if (!judged) return { qualified: null, reasons: [] };
  return fails.length ? { qualified: false, reasons: fails } : { qualified: true, reasons: passes };
}
