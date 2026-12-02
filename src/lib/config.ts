/**
 * Installer settings from ensemble.config.json (repo root). Bundled at build time,
 * so client components can read it too. Missing or null values fall back to defaults.
 */
import raw from "../../ensemble.config.json";

type Range = { min: number | null; max: number | null };

export interface EnsembleConfig {
  writing: {
    voice: string;
    wordLimit: number;
    targetRange: [number, number];
    questions: number;
    extraBannedPhrases: string[];
    allowedPhrases: string[];
    aiTells: Record<AiTellId, boolean>;
  };
  qualification: {
    employees: Range;
    revenueUsd: Range;
    fundingStages: string[];
    industries: string[];
    excludeIndustries: string[];
    titleKeywords: string[];
    excludeTitleKeywords: string[];
    notes: string;
  };
  verdicts: {
    scaleMeetingRate: number;
    trapReplyRate: number;
    trapMeetingRate: number;
    killReplyDropPts: number;
    /** Economic floor: kill a campaign whose meeting rate (% of sends) stays under this. null = off. */
    killMeetingRate: number | null;
    /** No verdict but "too early" until a campaign has this many sends. 0 = judge from the first send. */
    minSends: number;
  };
  fit: {
    /** Dimension id the playbook segments by and the opener brief looks up (e.g. "employee_band", "industry", "fit_locations"). */
    segmentBy: string;
    dimensions: FitDimension[];
    /** Lookalike matching order for the per-prospect mix (most important first). Empty = role, persona, segment, fit attributes, industry. */
    matchOn: string[];
  };
}

/**
 * A fit attribute the installer wants to test inside their (already qualified) list.
 * Values arrive from Clay as a column named `key` or `fit_<key>` and are stored on the account.
 */
export interface FitDimension {
  key: string;
  label: string;
  type: "category" | "number" | "boolean";
  /** number only: upper edges, e.g. [5, 20, 100] → "≤5", "6–20", "21–100", "100+" */
  bands?: number[];
  /** category only: display order */
  order?: string[];
}

export type AiTellId = "emDash" | "notXButY" | "triads" | "aiVocabulary" | "fillerPhrases" | "hedging" | "exclamation" | "rhetoricalSetups";

/* eslint-disable @typescript-eslint/no-explicit-any */
const r = raw as any;
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const strs = (v: unknown) => (Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : []);
const range = (v: any): Range => ({ min: typeof v?.min === "number" ? v.min : null, max: typeof v?.max === "number" ? v.max : null });
const tells = r?.writing?.aiTells ?? {};
const on = (k: AiTellId) => tells[k] !== false;

export const CONFIG: EnsembleConfig = {
  writing: {
    voice: typeof r?.writing?.voice === "string" && r.writing.voice.trim() ? r.writing.voice.trim() : "Plain, direct, peer to peer. Short sentences.",
    wordLimit: num(r?.writing?.wordLimit, 75),
    targetRange: Array.isArray(r?.writing?.targetRange) && r.writing.targetRange.length === 2 ? [num(r.writing.targetRange[0], 25), num(r.writing.targetRange[1], 55)] : [25, 55],
    questions: num(r?.writing?.questions, 1),
    extraBannedPhrases: strs(r?.writing?.extraBannedPhrases),
    allowedPhrases: strs(r?.writing?.allowedPhrases).map((s) => s.toLowerCase()),
    aiTells: { emDash: on("emDash"), notXButY: on("notXButY"), triads: on("triads"), aiVocabulary: on("aiVocabulary"), fillerPhrases: on("fillerPhrases"), hedging: on("hedging"), exclamation: on("exclamation"), rhetoricalSetups: on("rhetoricalSetups") },
  },
  qualification: {
    employees: range(r?.qualification?.employees),
    revenueUsd: range(r?.qualification?.revenueUsd),
    fundingStages: strs(r?.qualification?.fundingStages),
    industries: strs(r?.qualification?.industries),
    excludeIndustries: strs(r?.qualification?.excludeIndustries),
    titleKeywords: strs(r?.qualification?.titleKeywords),
    excludeTitleKeywords: strs(r?.qualification?.excludeTitleKeywords),
    notes: String(r?.qualification?.notes ?? ""),
  },
  verdicts: {
    scaleMeetingRate: num(r?.verdicts?.scaleMeetingRate, 1.5),
    trapReplyRate: num(r?.verdicts?.trapReplyRate, 7.5),
    trapMeetingRate: num(r?.verdicts?.trapMeetingRate, 1.0),
    killReplyDropPts: num(r?.verdicts?.killReplyDropPts, 1.5),
    killMeetingRate: typeof r?.verdicts?.killMeetingRate === "number" ? r.verdicts.killMeetingRate : null,
    minSends: num(r?.verdicts?.minSends, 0),
  },
  fit: {
    segmentBy: typeof r?.fit?.segmentBy === "string" && r.fit.segmentBy.trim() ? r.fit.segmentBy.trim() : "employee_band",
    dimensions: (Array.isArray(r?.fit?.dimensions) ? r.fit.dimensions : [])
      .filter((d: any) => typeof d?.key === "string" && /^[a-z0-9_]{1,40}$/i.test(d.key))
      .map((d: any): FitDimension => ({
        key: d.key.toLowerCase(),
        label: typeof d.label === "string" && d.label.trim() ? d.label.trim() : d.key,
        type: d.type === "number" || d.type === "boolean" ? d.type : "category",
        bands: Array.isArray(d.bands) ? d.bands.filter((n: unknown) => typeof n === "number").sort((a: number, b: number) => a - b) : undefined,
        order: Array.isArray(d.order) ? d.order.map(String) : undefined,
      })),
    matchOn: strs(r?.fit?.matchOn),
  },
};

const fmt = (n: number) => n.toLocaleString("en-US");

/** Ordered labels for a numeric fit dimension's bands. */
export function bandLabels(edges: number[]): string[] {
  if (!edges.length) return [];
  const out = [`≤${fmt(edges[0])}`];
  for (let i = 1; i < edges.length; i++) out.push(`${fmt(edges[i - 1] + 1)}–${fmt(edges[i])}`);
  out.push(`${fmt(edges.at(-1)! + 1)}+`);
  return out;
}

/** Turn a raw Clay value into the stored label for one fit dimension. Empty string = unknown. */
export function fitValue(dim: FitDimension, raw: unknown): string {
  if (raw === undefined || raw === null || String(raw).trim() === "") return "";
  if (dim.type === "boolean") {
    const s = String(raw).trim().toLowerCase();
    if (["true", "yes", "y", "1"].includes(s)) return "Yes";
    if (["false", "no", "n", "0"].includes(s)) return "No";
    return "";
  }
  if (dim.type === "number") {
    const n = Number(String(raw).replace(/[$,\s]/g, ""));
    if (!Number.isFinite(n)) return "";
    if (!dim.bands?.length) return fmt(n);
    const labels = bandLabels(dim.bands);
    const i = dim.bands.findIndex((e) => n <= e);
    return labels[i === -1 ? labels.length - 1 : i];
  }
  return String(raw).trim().slice(0, 60);
}
