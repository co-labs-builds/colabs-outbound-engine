/**
 * Clay → Colabs Outbound Engine enrichment endpoint.
 *
 * Point a Clay "HTTP API" column here (POST, header x-ensemble-key). Send the job-post
 * URL (or raw HTML) plus identity columns; map the flat JSON response back into
 * Clay columns. The raw HTML never has to live in a Clay cell.
 */
import { NextResponse } from "next/server";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { PROSPECTS } from "@/data/mockExperiments";
import { dedupeGate, extractSignals, guardrailedOutput, humanize, lintCopy, sanitizeHtml, canonicalKeys } from "@/lib/engine";
import { qualify } from "@/lib/qualify";
import { CONFIG, fitValue } from "@/lib/config";
import { segmentOf } from "@/lib/insights";
import { findDuplicate } from "@/lib/server/hubspot";
import { bumpStat, getSecret } from "@/lib/server/store";
import { ingestAuthorized } from "@/lib/server/auth";
import { saveAccount } from "@/lib/server/db";
import { employeeBand, firmographicsFromText, normalizeFundingStage, normalizeIndustry, parseNumberish, revenueBand } from "@/lib/features";
import type { Account } from "@/lib/schema";
import { llmOpener } from "@/lib/server/synth";
import { briefFor, type Brief } from "@/lib/playbook";
import { currentPlaybook, currentRows } from "@/lib/server/playbook";
import { buildMix, type Mix } from "@/lib/mix";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_HTML_BYTES = 2_000_000;

function isPrivateIp(ip: string) {
  if (isIP(ip) === 6) return ip === "::1" || /^f[cd]/i.test(ip) || /^fe80/i.test(ip) || ip.startsWith("::ffff:127.") || ip.startsWith("::ffff:10.") || ip.startsWith("::ffff:192.168.");
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/** Fetch a public job-post page. Blocks private/internal addresses. */
async function fetchJobPost(rawUrl: string): Promise<string> {
  const url = new URL(rawUrl);
  if (!/^https?:$/.test(url.protocol)) throw new Error("job_post_url must be http(s)");
  const { address } = await lookup(url.hostname);
  if (isPrivateIp(address)) throw new Error("job_post_url resolves to a private address");
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000), headers: { "user-agent": "Mozilla/5.0 (compatible; GTM-enrichment/1.0)" } });
  if (!res.ok) throw new Error(`job_post_url returned ${res.status}`);
  const buf = await res.arrayBuffer();
  return new TextDecoder().decode(buf.slice(0, MAX_HTML_BYTES));
}

export async function POST(req: Request) {
  if (!ingestAuthorized(req)) return NextResponse.json({ status: "error", error: "Missing or wrong x-ensemble-key header" }, { status: 401 });

  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ status: "error", error: "Body must be JSON" }, { status: 400 });
  const s = (k: string) => (b[k] === undefined || b[k] === null ? "" : String(b[k]).trim());

  // 1 · Raw input → clean text → structured signals
  let raw = s("job_post_html") || s("job_post_text");
  let fetchError = "";
  if (!raw && s("job_post_url")) {
    try {
      raw = await fetchJobPost(s("job_post_url"));
    } catch (e) {
      fetchError = e instanceof Error ? e.message : "fetch failed";
    }
  }
  const clean = sanitizeHtml(raw);
  const sig = extractSignals(clean, { company: s("company") || undefined, role: s("role") || undefined });

  // 2 · Type-safe dedupe gate (HubSpot when connected, demo CRM otherwise)
  const identity = { linkedin_url: s("linkedin_url"), domain: s("domain") || s("website"), email: s("email"), hubspot_contact_id: b.hubspot_contact_id as string | number | undefined, first_name: s("first_name"), last_name: s("last_name") };
  const keys = canonicalKeys(identity);
  let duplicate = false;
  let matchedOn: string[] = [];
  let dedupeSource = "demo";
  if (getSecret("HUBSPOT_TOKEN")) {
    dedupeSource = "hubspot";
    try {
      const hit = await findDuplicate({ ...keys, email: s("email") });
      // A row that *is* the HubSpot contact it names is an update, not a duplicate.
      if (hit && hit.id !== keys.hubspot_contact_id) {
        duplicate = true;
        matchedOn = [hit.properties.ensemble_canonical_key === keys.company_contact_hash ? "company_contact_hash" : hit.properties.ensemble_linkedin_slug === keys.linkedin_slug ? "linkedin_slug" : "email"];
      }
    } catch (e) {
      dedupeSource = `hubspot_error: ${e instanceof Error ? e.message : "unknown"}`;
    }
  } else {
    const r = dedupeGate(identity, PROSPECTS.map((p) => ({ ...p.raw, first_name: p.firstName, last_name: p.lastName })));
    duplicate = r.isDuplicate;
    matchedOn = r.matchedOn;
  }
  if (duplicate) bumpStat("dedupe_caught");

  // 2b · Firmographics: Clay columns first, job-post text fills the gaps.
  const fromText = firmographicsFromText(clean);
  const employees = parseNumberish(b.employee_count) ?? fromText.employee_count;
  const revenue = parseNumberish(b.annual_revenue);
  const raised = parseNumberish(b.total_raised) ?? fromText.total_raised_usd;
  const stage = normalizeFundingStage(b.funding_stage, s("funding_stage") ? "" : clean);
  const account: Account = {
    root_domain: keys.root_domain,
    company: s("company") || keys.root_domain,
    employee_count: employees,
    employee_band: employeeBand(employees),
    annual_revenue_usd: revenue,
    revenue_band: revenueBand(revenue),
    funding_stage: stage,
    total_raised_usd: raised,
    last_funding_date: s("last_funding_date") || null,
    industry: normalizeIndustry(b.industry, clean),
    hq_timezone: s("timezone") || "America/New_York",
    tech_stack: sig.detected_stack,
    hiring_gtm_role: sig.hiring_pain_signals.length > 0 || /engineer|operations|revops|gtm/i.test(s("role")),
    open_roles: parseNumberish(b.open_roles),
    research_confidence: sig.research_confidence,
    researched_at: new Date().toISOString(),
    // Installer-defined fit columns from Clay: send each as `<key>` or `fit_<key>`.
    custom: Object.fromEntries(
      CONFIG.fit.dimensions.map((d) => [d.key, fitValue(d, (b as Record<string, unknown>)[d.key] ?? (b as Record<string, unknown>)[`fit_${d.key}`])] as const).filter(([, v]) => v),
    ),
  };
  if (keys.root_domain) {
    try {
      await saveAccount(account);
    } catch {
      /* read-only host: still return the fields to Clay */
    }
  }

  const fit = qualify({ employees: account.employee_count, revenueUsd: account.annual_revenue_usd, fundingStage: account.funding_stage, industry: account.industry, title: s("title") || s("job_title") });
  const base = {
    duplicate,
    qualified: fit.qualified === null ? "unknown" : fit.qualified ? "yes" : "no",
    qualification_reasons: fit.reasons.join("; "),
    fit_segment: segmentOf(account),
    fit_values: Object.entries(account.custom ?? {}).map(([k, v]) => `${k}: ${v}`).join("; "),
    employee_count: account.employee_count,
    employee_band: account.employee_band,
    annual_revenue_usd: account.annual_revenue_usd,
    revenue_band: account.revenue_band,
    funding_stage: account.funding_stage,
    total_raised_usd: account.total_raised_usd,
    industry: account.industry,
    hiring_gtm_role: account.hiring_gtm_role,
    dedupe_matched_on: matchedOn.join(","),
    dedupe_source: dedupeSource,
    company_contact_hash: keys.company_contact_hash,
    linkedin_slug: keys.linkedin_slug,
    root_domain: keys.root_domain,
    hubspot_contact_id: keys.hubspot_contact_id,
    raw_chars: raw.length,
    clean_chars: clean.length,
    detected_stack: sig.detected_stack.join(", "),
    hiring_pain_signals: sig.hiring_pain_signals.join("; "),
    workflow_gaps: sig.workflow_gaps.join("; "),
    research_confidence: sig.research_confidence,
    fetch_error: fetchError,
  };

  // Duplicates stop here, before any LLM spend.
  if (duplicate) return NextResponse.json({ status: "skipped_duplicate", ...base, recommended_opening: "", lint_pass: false, lint_issues: "duplicate" });
  if (!clean) return NextResponse.json({ status: "no_evidence", ...base, recommended_opening: "", lint_pass: false, lint_issues: fetchError || "empty job post" });

  // 3 · Opener + guardrail linter (LLM when asked and available, local engine as fallback)
  const prospect = { firstName: s("first_name") || "there", company: s("company") || keys.root_domain };
  // Playbook memory: what has booked and held meetings for companies this size.
  let brief: Brief | null = null;
  // Lookalike mix: the best ingredient mix for prospects like this one, and the mixes that failed for them.
  let mix: Mix | null = null;
  try {
    const pb = await currentPlaybook();
    if (pb) brief = briefFor(pb, account);
    const rows = await currentRows();
    if (rows.length) mix = buildMix(rows, { title: s("title") || s("job_title"), persona: s("persona") || s("icp"), account });
  } catch {
    /* no database yet: write without it */
  }
  const mixAngle = mix?.use.find((u) => u.ingredient === "angle")?.value;
  const avoidAngles = [...(brief?.avoid.filter((r) => r.dim === "angle").map((r) => r.value) ?? []), ...(mix?.avoid.filter((a) => a.ingredient === "angle").map((a) => a.value) ?? [])];
  const local = guardrailedOutput(sig, prospect, brief || mix ? { angle: mixAngle ?? brief?.preferAngle, avoidAngles } : undefined);
  let opener = local.opener;
  let hook = local.personalization_hook;
  let engine = "local";
  if (b.use_llm === true || s("use_llm") === "true") {
    try {
      const ask = { prospect, signals: { ...sig, evidence_quotes: undefined }, evidence: sig.evidence_quotes, playbook: [mix?.prompt, brief?.prompt].filter(Boolean).join("\n\n") || undefined };
      let llm = await llmOpener(ask);
      let draft = humanize(llm.recommended_opening);
      let lint = lintCopy(draft, local.evidence_terms);
      // One rewrite with the checker's exact issues before falling back to the local engine.
      if (!lint.pass) {
        llm = await llmOpener({ ...ask, previous: draft, feedback: lint.issues.map((i) => i.message) });
        draft = humanize(llm.recommended_opening);
        lint = lintCopy(draft, local.evidence_terms);
      }
      if (lint.pass) {
        opener = draft;
        hook = llm.personalization_hook || hook;
        engine = llm.model;
      } else {
        engine = `local (llm draft failed lint: ${lint.issues.map((i) => i.kind).join(",")})`;
      }
    } catch (e) {
      engine = `local (llm error: ${e instanceof Error ? e.message.slice(0, 80) : "unknown"})`;
    }
  }
  const lint = lintCopy(opener, local.evidence_terms);

  return NextResponse.json({
    status: "ok",
    ...base,
    personalization_hook: hook,
    workflow_gap: local.workflow_gap,
    recommended_opening: lint.pass ? opener : "",
    draft_status: lint.pass ? "ready" : "needs_rewrite",
    opener_word_count: lint.words,
    lint_pass: lint.pass,
    ai_tells: lint.aiTellHits.map((h) => h.label).join("; "),
    lint_issues: lint.issues.map((i) => i.message).join("; "),
    engine,
    opener_angle: local.angle,
    playbook_version: brief?.version ?? "",
    playbook_segment: brief?.segment ?? "",
    playbook_rules: brief ? brief.do.map((r) => r.text).join("; ") : "",
    mix_matched_on: mix ? mix.matchedOn.map((m) => `${m.label}: ${m.value}`).join("; ") || "everyone (not enough lookalikes yet)" : "",
    mix_sample: mix?.cohorts.at(-1)?.sends ?? 0,
    mix_use: mix ? mix.use.map((u) => `${u.label}: ${u.value} (${u.lift.toFixed(1)}×, n=${u.n})`).join("; ") : "",
    mix_avoid: mix ? mix.avoid.map((a) => `${a.label}: ${a.value} (${a.lift.toFixed(1)}×, n=${a.n}${a.override ? `; ${a.override}` : ""})`).join("; ") : "",
  });
}
