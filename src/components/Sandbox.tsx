"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Check, Cpu, Fingerprint, Loader2, ScanText, ShieldAlert, Sparkles, X } from "lucide-react";
import { SAMPLE_JOB_POSTS } from "@/data/sampleJobPosts";
import { DEDUPE_COLLISION_FIXTURES, PROSPECTS } from "@/data/mockExperiments";
import {
  BANNED_PHRASES,
  CLAY_CELL_BUDGET,
  CLEAN_TEXT_CAP,
  TARGET_RANGE,
  WORD_LIMIT,
  dedupeGate,
  extractSignals,
  guardrailedOutput,
  lintCopy,
  sanitizeHtml,
  standardClayOutput,
  type LintReport,
  type RawIdentity,
} from "@/lib/engine";
import { sendFingerprint } from "@/lib/features";
import { fmtInt } from "@/lib/metrics";
import { Badge, Card, JsonView, Meter, cx } from "./ui";

const EXISTING_CRM: RawIdentity[] = PROSPECTS.map((p) => ({ ...p.raw, first_name: p.firstName, last_name: p.lastName }));

/** The inbound identity row that arrives with each sample job post. */
const SAMPLE_IDENTITIES: Record<string, { name: string; raw: RawIdentity }> = {
  ledgerline: { name: "Tobias Grünwald · CRO", raw: { linkedin_url: "https://www.linkedin.com/in/tobias-grünwald/", domain: "https://www.ledgerline.io/careers", hubspot_contact_id: 91002, first_name: "Tobias", last_name: "Grünwald" } },
  tessellate: { name: "Nora Lindqvist · VP RevOps", raw: { linkedin_url: "linkedin.com/in/NoraLindqvist", domain: "www.tessellate.dev", hubspot_contact_id: "77301.0", first_name: "Nora", last_name: "Lindqvist" } },
  fieldnote: { name: "Marco Ruiz · VP Sales", raw: { linkedin_url: "https://www.linkedin.com/in/marco-ruiz-sales/", domain: "fieldnotehealth.com", hubspot_contact_id: "", first_name: "Marco", last_name: "Ruiz" } },
};

export default function Sandbox() {
  const [sampleId, setSampleId] = useState(SAMPLE_JOB_POSTS[0].id);
  const sample = SAMPLE_JOB_POSTS.find((s) => s.id === sampleId)!;
  const [raw, setRaw] = useState(sample.raw);
  const deferredRaw = useDeferredValue(raw);
  const [live, setLive] = useState(false);
  const [liveAvailable, setLiveAvailable] = useState<boolean | null>(null);
  const [liveResult, setLiveResult] = useState<{ opener: string; model: string } | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/synthesize")
      .then((r) => r.json())
      .then((d) => setLiveAvailable(Boolean(d.live)))
      .catch(() => setLiveAvailable(false));
  }, []);

  const pipeline = useMemo(() => {
    const t0 = performance.now();
    const clean = sanitizeHtml(deferredRaw);
    const t1 = performance.now();
    const sig = extractSignals(clean, { company: sample.company, role: sample.role });
    const structured = {
      company: sig.company,
      role_title: sig.role_title,
      detected_stack: sig.detected_stack,
      hiring_pain_signals: sig.hiring_pain_signals,
      workflow_gaps: sig.workflow_gaps,
      research_confidence: sig.research_confidence,
    };
    const structuredChars = JSON.stringify(structured).length;
    const t2 = performance.now();
    const identity = SAMPLE_IDENTITIES[sample.id];
    const dedupe = dedupeGate(identity.raw, EXISTING_CRM);
    const prospect = { firstName: sample.firstName, company: sample.company };
    const standard = standardClayOutput(sig, prospect);
    const guarded = guardrailedOutput(sig, prospect);
    const t3 = performance.now();
    return {
      clean,
      sig,
      structured,
      structuredChars,
      identity,
      dedupe,
      standard,
      standardLint: lintCopy(standard, guarded.evidence_terms),
      guarded,
      timings: { sanitize: t1 - t0, extract: t2 - t1, synth: t3 - t2 },
    };
  }, [deferredRaw, sample]);

  // Reset live output whenever the input changes.
  useEffect(() => {
    setLiveResult(null);
    setLiveError(null);
  }, [deferredRaw, sampleId]);

  async function runLive() {
    setLiveLoading(true);
    setLiveError(null);
    try {
      const res = await fetch("/api/synthesize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ signals: pipeline.structured, evidence: pipeline.sig.evidence_quotes, prospect: { firstName: sample.firstName, company: sample.company } }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Request failed");
      setLiveResult({ opener: d.recommended_opening, model: d.model });
    } catch (e) {
      setLiveError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setLiveLoading(false);
    }
  }

  const rawChars = deferredRaw.length;
  const guardedText = live && liveResult ? liveResult.opener : pipeline.guarded.opener;
  const guardedLint = live && liveResult ? lintCopy(liveResult.opener, pipeline.guarded.evidence_terms) : pipeline.guarded.lint;
  const reduction = rawChars ? 100 - (pipeline.structuredChars / rawChars) * 100 : 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* LEFT — input */}
      <Card title="Raw job post input" icon={<ScanText size={14} />} right={<span className={cx("tabular-nums text-[11px]", rawChars > CLAY_CELL_BUDGET ? "text-bad" : "text-faint")}>{fmtInt(rawChars)} chars</span>}>
        <div className="space-y-3 p-4">
          <div className="flex flex-col gap-1">
            {SAMPLE_JOB_POSTS.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  setSampleId(s.id);
                  setRaw(s.raw);
                }}
                className={cx(
                  "flex items-center justify-between rounded-lg border px-3 py-2 text-left text-[12px] transition-colors",
                  s.id === sampleId ? "border-accent/40 bg-accent/5 text-ink" : "border-line text-dim hover:text-ink",
                )}
              >
                <span>{s.label}</span>
                <span className="tabular-nums text-[10.5px] text-faint">{fmtInt(s.raw.length)}</span>
              </button>
            ))}
          </div>
          <textarea
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            spellCheck={false}
            className="scroll-thin h-[460px] w-full resize-none rounded-lg border border-line bg-sunk p-3 font-mono text-[11px] leading-relaxed text-dim outline-none focus:border-accent/50"
          />
          {rawChars > CLAY_CELL_BUDGET && (
            <div className="flex items-start gap-2 rounded-lg border border-bad/25 bg-bad/5 px-3 py-2 text-[11.5px] text-bad">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                {fmtInt(rawChars)} chars is {(rawChars / CLAY_CELL_BUDGET).toFixed(1)}× the {fmtInt(CLAY_CELL_BUDGET)}-char cell budget. In Clay this row truncates or fails silently. Paste anything here; the pipeline re-runs on every keystroke.
              </span>
            </div>
          )}
        </div>
      </Card>

      {/* MIDDLE — pipeline inspector */}
      <div className="space-y-5">
        <Card
          title={<>Step A · HTML sanitizer &amp; token reducer</>}
          icon={<Cpu size={14} />}
          right={<span className="tabular-nums text-[10.5px] text-faint">{(pipeline.timings.sanitize + pipeline.timings.extract).toFixed(1)} ms</span>}
        >
          <div className="space-y-4 p-4">
            <div className="flex flex-wrap items-center gap-2 tabular-nums text-[13px]">
              <span className="text-bad">{fmtInt(rawChars)} raw</span>
              <ArrowRight size={13} className="text-faint" />
              <span className="text-warn">{fmtInt(pipeline.clean.length)} clean text</span>
              <ArrowRight size={13} className="text-faint" />
              <span className="font-semibold text-good">{fmtInt(pipeline.structuredChars)} chars structured JSON</span>
              <Badge tone="good">−{reduction.toFixed(1)}%</Badge>
            </div>
            <div className="space-y-1.5">
              <Meter value={pipeline.structuredChars} max={CLAY_CELL_BUDGET} tone="good" />
              <div className="flex justify-between text-[10.5px] text-faint">
                <span>Fits {Math.floor(CLAY_CELL_BUDGET / Math.max(1, pipeline.structuredChars))}× inside one cell budget</span>
                <span>clean text capped at {fmtInt(CLEAN_TEXT_CAP)}</span>
              </div>
            </div>
            <div className="grid gap-2">
              <SignalList title="detected_stack" items={pipeline.sig.detected_stack} tone="accent" />
              <SignalList title="hiring_pain_signals" items={pipeline.sig.hiring_pain_signals} tone="warn" />
              <SignalList title="workflow_gaps" items={pipeline.sig.workflow_gaps} tone="muted" />
            </div>
            <div className="flex items-center gap-2 text-[11.5px] text-dim">
              research_confidence
              <Badge tone={pipeline.sig.research_confidence === "high" ? "good" : pipeline.sig.research_confidence === "medium" ? "warn" : "bad"}>{pipeline.sig.research_confidence}</Badge>
            </div>
            <JsonView data={pipeline.structured} className="max-h-40" />
          </div>
        </Card>

        <Card title="Step B · Type-safe dedupe gate" icon={<Fingerprint size={14} />} right={pipeline.dedupe.isDuplicate ? <Badge tone="bad">BLOCKED · duplicate</Badge> : <Badge tone="good">CLEAR · new contact</Badge>}>
          <div className="space-y-3 p-4">
            <div className="text-[11.5px] text-dim">
              Inbound row: <span className="text-ink">{pipeline.identity.name}</span>
            </div>
            <div className="overflow-hidden rounded-lg border border-line">
              <table className="w-full text-[11px]">
                <thead className="bg-sunk text-faint">
                  <tr>
                    <th className="px-2.5 py-1.5 text-left font-normal">field</th>
                    <th className="px-2.5 py-1.5 text-left font-normal">raw (as received)</th>
                    <th className="px-2.5 py-1.5 text-left font-normal">canonical</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular-nums">
                  <KeyRow f="linkedin_url" raw={pipeline.identity.raw.linkedin_url} canon={pipeline.dedupe.keys.linkedin_slug} hit={pipeline.dedupe.matchedOn.includes("linkedin_slug")} />
                  <KeyRow f="domain" raw={pipeline.identity.raw.domain} canon={pipeline.dedupe.keys.root_domain} />
                  <KeyRow f="hubspot_contact_id" raw={pipeline.identity.raw.hubspot_contact_id} canon={pipeline.dedupe.keys.hubspot_contact_id} hit={pipeline.dedupe.matchedOn.includes("hubspot_contact_id")} />
                  <KeyRow f="company_contact_hash" raw={undefined} canon={pipeline.dedupe.keys.company_contact_hash} hit={pipeline.dedupe.matchedOn.includes("company_contact_hash")} />
                </tbody>
              </table>
            </div>
            {pipeline.dedupe.isDuplicate ? (
              <div className="flex items-start gap-2 rounded-lg border border-bad/25 bg-bad/5 px-3 py-2 text-[11.5px] text-bad">
                <ShieldAlert size={14} className="mt-0.5 shrink-0" />
                <span>
                  Matched existing CRM record on <b>{pipeline.dedupe.matchedOn.join(", ")}</b>. Row dropped before LLM spend.
                  {pipeline.dedupe.naiveWouldMiss && " A strict === check would have missed this and double-sent."}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-good/25 bg-good/5 px-3 py-2 text-[11.5px] text-good">
                <Check size={14} /> No canonical key collision across {PROSPECTS.length} CRM records. Cleared for enrichment.
              </div>
            )}
            <div className="pt-1">
              <div className="mb-1.5 text-[11px] text-faint">Silent-failure fixtures, run against the same gate</div>
              <div className="space-y-1">
                {DEDUPE_COLLISION_FIXTURES.map((fx) => {
                  const res = dedupeGate(fx.candidate, EXISTING_CRM);
                  return (
                    <div key={fx.label} className="flex items-center justify-between gap-2 rounded-md bg-sunk px-2.5 py-1.5 text-[11px]">
                      <span className="text-dim">{fx.label}</span>
                      <span className="flex items-center gap-1.5">
                        {res.naiveWouldMiss && <Badge tone="warn">naive === misses</Badge>}
                        <Badge tone={res.isDuplicate ? "good" : "bad"}>{res.isDuplicate ? `caught · ${res.matchedOn[0]}` : "missed"}</Badge>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>

        <Card title="Step C · Guardrail linter" icon={<ShieldAlert size={14} />}>
          <div className="space-y-3 p-4">
            <div className="grid grid-cols-2 gap-3">
              <LintSummary title="Standard Clay prompt" lint={pipeline.standardLint} />
              <LintSummary title={live && liveResult ? `Guardrailed · ${liveResult.model}` : "Guardrailed engine"} lint={guardedLint} />
            </div>
            <div className="flex flex-wrap gap-1">
              {BANNED_PHRASES.map((b) => {
                const hitStd = pipeline.standardLint.bannedHits.some((h) => h.label === b.label);
                const hitG = guardedLint.bannedHits.some((h) => h.label === b.label);
                return (
                  <Badge key={b.label} tone={hitG ? "bad" : hitStd ? "warn" : "muted"} className={!hitStd && !hitG ? "opacity-60" : ""}>
                    {b.label}
                  </Badge>
                );
              })}
            </div>
            <div className="text-[10.5px] text-faint">
              Rules: zero banned phrases · no AI tells (dashes, "not X, it's Y", lists of three, AI vocabulary) · ≤ {WORD_LIMIT} words (target {TARGET_RANGE[0]}–{TARGET_RANGE[1]}) · exactly one question · must reference a verified evidence term. Amber = standard output hit, red = guardrailed hit.
            </div>
          </div>
        </Card>
      </div>

      {/* RIGHT — output comparison */}
      <div className="space-y-5">
        <Card title="Standard Clay prompt output" icon={<X size={14} />} right={<Badge tone="bad">{pipeline.standardLint.words} words · score {pipeline.standardLint.score}</Badge>}>
          <div className="p-4">
            <p className="text-[13px] leading-relaxed text-dim">
              <Highlight text={pipeline.standard} mode="banned" />
            </p>
            <div className="mt-3 text-[11px] text-faint">Prompt: “Write a personalized opener for {"{{first_name}}"} using {"{{job_post}}"}.” No evidence lock, no length cap, no linter.</div>
          </div>
        </Card>

        <Card
          title="Guardrailed engine output"
          icon={<Sparkles size={14} />}
          right={<Badge tone={guardedLint.pass ? "good" : "bad"}>{guardedLint.words} words · score {guardedLint.score}</Badge>}
        >
          <div className="space-y-3 p-4">
            <p className="text-[14px] leading-relaxed text-ink">
              <Highlight text={guardedText} mode="evidence" evidence={pipeline.guarded.evidence_terms} />
            </p>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <Badge tone="accent">hook: {pipeline.guarded.personalization_hook}</Badge>
              <Badge tone="muted">gap: {pipeline.guarded.workflow_gap}</Badge>
              {!liveResult && <Badge tone="muted">template attempts: {pipeline.guarded.attempts}</Badge>}
            </div>

            <div className="rounded-lg border border-line bg-sunk p-3">
              <label className="flex items-center justify-between gap-3 text-[12px]">
                <span className="text-dim">
                  Live LLM synthesis
                  <span className="ml-1.5 text-faint">
                    {liveAvailable === null ? "checking…" : liveAvailable ? "(OPENAI_API_KEY detected)" : "(no OPENAI_API_KEY — local engine only)"}
                  </span>
                </span>
                <button
                  disabled={!liveAvailable}
                  onClick={() => setLive((v) => !v)}
                  className={cx("relative h-5 w-9 rounded-full transition-colors disabled:opacity-40", live ? "bg-accent" : "bg-line")}
                  aria-pressed={live}
                >
                  <span className={cx("absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all", live ? "left-[18px]" : "left-0.5")} />
                </button>
              </label>
              {live && (
                <button onClick={runLive} disabled={liveLoading} className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-[12px] font-medium text-bg disabled:opacity-50">
                  {liveLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  Generate with guardrailed prompt
                </button>
              )}
              {liveError && <div className="mt-2 text-[11px] text-bad">{liveError} — showing local engine output.</div>}
            </div>
          </div>
        </Card>

        <Card title="Send fingerprint · logged with every send" icon={<Fingerprint size={14} />}>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-b-xl bg-line text-[11.5px]">
            {(["Standard", "Guardrailed"] as const).map((label) => {
              const fp = sendFingerprint({ body: label === "Standard" ? pipeline.standard : guardedText, company: sample.company, evidence: pipeline.sig.detected_stack });
              return (
                <div key={label} className="space-y-1.5 bg-panel p-3">
                  <div className={cx("font-medium", label === "Standard" ? "text-bad" : "text-good")}>{label}</div>
                  {[["framework", fp.framework], ["angle", fp.angle], ["cta_type", fp.cta_type], ["word_count", fp.word_count], ["questions", fp.question_count], ["personalization", `${fp.personalization_depth}/3`], ["cliché_hits", fp.cliche_hits]].map(([k, v]) => (
                    <div key={k as string} className="flex justify-between gap-2">
                      <span className="tabular-nums text-faint">{k}</span>
                      <span className="text-right text-ink">{v}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </Card>

        <Card title="Why the guardrailed version wins">
          <ul className="space-y-2 p-4 text-[12px] leading-relaxed text-dim">
            <li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-good" />Every noun traces to the job post: {pipeline.guarded.evidence_terms.join(", ") || "role title"} and “{pipeline.guarded.personalization_hook}”.</li>
            <li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-good" />{pipeline.standardLint.words - guardedLint.words} fewer words, one question, no calendar ask in the opener.</li>
            <li className="flex gap-2"><Check size={14} className="mt-0.5 shrink-0 text-good" />Failed drafts are discarded and regenerated, so nothing that trips the linter reaches the sequencer.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

function SignalList({ title, items, tone }: { title: string; items: string[]; tone: "accent" | "warn" | "muted" }) {
  return (
    <div className="rounded-lg border border-line p-2.5">
      <div className="mb-1.5 tabular-nums text-[10.5px] text-faint">{title}</div>
      <div className="flex flex-wrap gap-1">
        {items.length ? items.map((i) => <Badge key={i} tone={tone} className="whitespace-normal">{i}</Badge>) : <span className="text-[11px] text-faint">none found</span>}
      </div>
    </div>
  );
}

function KeyRow({ f, raw, canon, hit }: { f: string; raw: unknown; canon: string; hit?: boolean }) {
  const shown = raw === "" || raw === undefined ? "∅" : typeof raw === "number" ? `${raw}  (int)` : JSON.stringify(raw);
  return (
    <tr className={hit ? "bg-bad/5" : ""}>
      <td className="px-2.5 py-1.5 text-faint">{f}</td>
      <td className="max-w-[160px] truncate px-2.5 py-1.5 text-dim" title={String(raw)}>{shown}</td>
      <td className={cx("px-2.5 py-1.5", hit ? "font-semibold text-bad" : "text-ink")}>{canon || "∅"}</td>
    </tr>
  );
}

function LintSummary({ title, lint }: { title: string; lint: LintReport }) {
  return (
    <div className={cx("rounded-lg border p-3", lint.pass ? "border-good/30 bg-good/5" : "border-bad/30 bg-bad/5")}>
      <div className="flex items-center justify-between text-[11.5px]">
        <span className="truncate text-dim">{title}</span>
        {lint.pass ? <Badge tone="good">PASS</Badge> : <Badge tone="bad">FAIL</Badge>}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 text-center tabular-nums text-[11px]">
        <div><div className={lint.bannedHits.length ? "text-bad" : "text-good"}>{lint.bannedHits.reduce((a, h) => a + h.count, 0)}</div><div className="text-[9.5px] text-faint">clichés</div></div>
        <div><div className={lint.words > WORD_LIMIT ? "text-bad" : "text-good"}>{lint.words}</div><div className="text-[9.5px] text-faint">words</div></div>
        <div><div className={lint.questions !== 1 ? "text-bad" : "text-good"}>{lint.questions}</div><div className="text-[9.5px] text-faint">questions</div></div>
      </div>
      {lint.issues.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[10.5px] text-bad">
          {lint.issues.slice(0, 4).map((i) => <li key={i.message}>• {i.message}</li>)}
          {lint.issues.length > 4 && <li>• +{lint.issues.length - 4} more</li>}
        </ul>
      )}
    </div>
  );
}

function Highlight({ text, mode, evidence = [] }: { text: string; mode: "banned" | "evidence"; evidence?: string[] }) {
  const terms = mode === "banned" ? BANNED_PHRASES.map((b) => b.re.source) : evidence.filter(Boolean).map((e) => `\\b${e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
  if (!terms.length) return <>{text}</>;
  const re = new RegExp(`(${terms.join("|")})`, "gi");
  const parts = text.split(re);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark key={i} className={mode === "banned" ? "rounded bg-bad/15 px-0.5 text-bad line-through decoration-bad/50" : "rounded bg-accent/10 px-0.5 text-accent"}>
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}
