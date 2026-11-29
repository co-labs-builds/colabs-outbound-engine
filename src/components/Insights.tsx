"use client";

import { useMemo, useState } from "react";
import { ArrowRight, BookOpen, Brain, Clock, Database, Grid3x3, MessageCircleQuestion, TrendingDown, TrendingUp } from "lucide-react";
import { getDemoDataset } from "@/data/deepDataset";
import { DATA_DICTIONARY, type Dataset } from "@/lib/schema";
import { DIMENSIONS, GOALS, cut, fillRates, findings, interaction, joinDataset, recipe, replyLanguage, type Confidence, type Goal } from "@/lib/insights";
import { fmtInt } from "@/lib/metrics";
import { Badge, Card, cx, type Tone } from "./ui";
import { CallLanguageCard, ChannelFunnelCard, SizeFitCard } from "./SizeFit";

const CONF_TONE: Record<Confidence, Tone> = { strong: "good", directional: "warm", noise: "muted", thin: "muted" };
const CONF_LABEL: Record<Confidence, string> = { strong: "strong", directional: "directional", noise: "noise", thin: "not enough data" };
const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;

export default function Insights({ dataset, live = false, error }: { dataset?: Dataset; live?: boolean; error?: string | null }) {
  const data = useMemo(() => dataset ?? getDemoDataset(), [dataset]);
  const [goal, setGoal] = useState<Goal>("meeting");
  const [icp, setIcp] = useState<string>("all");
  const [dimId, setDimId] = useState("attachment_pain");
  const [ixA, setIxA] = useState("funding_stage");
  const [ixB, setIxB] = useState("hour");

  const allRows = useMemo(() => joinDataset(data), [data]);
  const icps = useMemo(() => [...new Set(allRows.map((r) => r.s.icp))].sort(), [allRows]);
  const rows = useMemo(() => (icp === "all" ? allRows : allRows.filter((r) => r.s.icp === icp)), [allRows, icp]);
  const minN = Math.max(30, Math.round(rows.length * 0.02));

  const f = useMemo(() => findings(rows, goal, minN), [rows, goal, minN]);
  const rec = useMemo(() => recipe(rows, goal, Math.max(25, Math.round(rows.length * 0.008))), [rows, goal]);
  const dim = DIMENSIONS.find((d) => d.id === dimId)!;
  const explorer = useMemo(() => cut(rows, dim, goal, minN), [rows, dim, goal, minN]);
  const ix = useMemo(() => interaction(rows, DIMENSIONS.find((d) => d.id === ixA)!, DIMENSIONS.find((d) => d.id === ixB)!, goal), [rows, ixA, ixB, goal]);
  const lang = useMemo(() => replyLanguage(rows), [rows]);
  const fill = useMemo(() => fillRates(data), [data]);
  const goalLabel = GOALS.find((g) => g.id === goal)!.label.toLowerCase();
  const base = explorer.baseline;

  if (!data.sends.length) {
    return (
      <div className="rounded-xl border border-line bg-panel p-8 text-center text-[13px] text-dim">
        {error ? (
          <span className="text-bad">Couldn&apos;t load the timeline: {error}</span>
        ) : (
          <>Nothing captured yet. Connect EmailBison, HeyReach or Lemlist, Cal.com and your call recorder on the Connect tab (or through Composio), and every send, reply, booking and call will land here.</>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* controls + depth */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="text-dim">Optimize for</span>
          <div className="flex rounded-lg border border-line bg-sunk p-1">
            {GOALS.map((g) => (
              <button key={g.id} onClick={() => setGoal(g.id)} className={cx("rounded-md px-2.5 py-1", goal === g.id ? "bg-panel text-ink ring-1 ring-line" : "text-dim hover:text-ink")}>
                {g.label}
              </button>
            ))}
          </div>
          <select value={icp} onChange={(e) => setIcp(e.target.value)} className="rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[12px] text-ink outline-none">
            <option value="all">All ICPs</option>
            {icps.map((i) => <option key={i}>{i}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap gap-4 tabular-nums text-[11.5px] text-dim">
          <span><span className="text-ink">{fmtInt(fill.accounts)}</span> accounts</span>
          <span><span className="text-ink">{fmtInt(rows.length)}</span> sends</span>
          <span><span className="text-ink">{fmtInt(lang.repliedCount)}</span> replies</span>
          <span>baseline {goalLabel}: <span className="text-ink">{pct(base, 2)}</span></span>
          {!live && <Badge tone="muted">synthetic</Badge>}
        </div>
      </div>

      <SizeFitCard rows={rows} goal={goal} minN={minN} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <ChannelFunnelCard rows={rows} />
        <CallLanguageCard calls={(data.calls ?? []).filter((c) => icp === "all" || rows.some((r) => r.s.send_id === c.send_id))} accounts={data.accounts} />
      </div>

      {/* recipe */}
      <Card title="Winning recipe" icon={<Brain size={14} />} right={<span className="text-[11px] text-faint">stacks the strongest segment from each dimension while the slice stays big enough to trust</span>}>
        <div className="flex flex-wrap items-center gap-2 p-4">
          <Step label="All sends" value={pct(rec.baseline, 2)} n={rows.length} />
          {rec.steps.map((s) => (
            <div key={s.dim.id} className="flex items-center gap-2">
              <ArrowRight size={14} className="text-faint" />
              <Step label={`${s.dim.label}: ${s.value}`} value={pct(s.rate, 1)} n={s.n} lift={rec.baseline ? s.rate / rec.baseline : 0} />
            </div>
          ))}
          {rec.steps.length === 0 && <span className="text-[12px] text-dim">No segment beats the baseline with enough volume yet.</span>}
        </div>
        {rec.steps.length > 0 && (
          <p className="border-t border-line px-4 py-3 text-[12px] leading-relaxed text-dim">
            Read it left to right: each arrow narrows the list. The last box is the profile to build your next list and send schedule around. Its sample is small, so treat it as the hypothesis for the next experiment, not a proven result.
          </p>
        )}
      </Card>

      {/* findings */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <Card title={`What's driving ${goalLabel}`} icon={<TrendingUp size={14} />}>
          <FindingList items={f.winners} base={base} empty="No segment is significantly above baseline yet." />
        </Card>
        <Card title={`What's dragging ${goalLabel} down`} icon={<TrendingDown size={14} />}>
          <FindingList items={f.losers} base={base} empty="No segment is significantly below baseline." />
        </Card>
      </div>

      {/* explorer + interaction */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card
          title="Dimension explorer"
          icon={<Database size={14} />}
          right={
            <select value={dimId} onChange={(e) => setDimId(e.target.value)} className="rounded-md border border-line bg-sunk px-2 py-1 text-[11.5px] text-ink outline-none">
              {(["Account", "Send", "Engagement"] as const).map((layer) => (
                <optgroup key={layer} label={layer}>
                  {DIMENSIONS.filter((d) => d.layer === layer).map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </optgroup>
              ))}
            </select>
          }
        >
          <div className="p-4">
            <table className="w-full text-[12px]">
              <thead className="text-[10.5px] text-faint">
                <tr>
                  <th className="pb-2 text-left font-normal">{dim.label}</th>
                  <th className="pb-2 text-right font-normal">Sends</th>
                  <th className="w-[38%] pb-2 pl-4 text-left font-normal">{GOALS.find((g) => g.id === goal)!.label} rate · 95% range</th>
                  <th className="pb-2 text-right font-normal">Lift</th>
                  <th className="pb-2 text-right font-normal">Signal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {explorer.cells.map((c) => {
                  const max = Math.max(...explorer.cells.map((x) => x.ci[1]), base * 2, 0.001);
                  return (
                    <tr key={c.value}>
                      <td className="py-2 pr-2 text-ink">{c.value}</td>
                      <td className="py-2 text-right tabular-nums text-dim">{fmtInt(c.n)}</td>
                      <td className="py-2 pl-4">
                        <div className="relative h-4">
                          <div className="absolute top-1/2 h-px w-full bg-line" />
                          <div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-accent/25" style={{ left: `${(c.ci[0] / max) * 100}%`, width: `${Math.max(1, ((c.ci[1] - c.ci[0]) / max) * 100)}%` }} />
                          <div className={cx("absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full", c.lift >= 1 ? "bg-good" : "bg-bad")} style={{ left: `${(c.rate / max) * 100}%` }} />
                          <div className="absolute top-0 h-4 w-px bg-faint" style={{ left: `${(base / max) * 100}%` }} title="baseline" />
                        </div>
                        <div className="tabular-nums text-[10.5px] text-dim">{pct(c.rate, 2)}</div>
                      </td>
                      <td className={cx("py-2 text-right tabular-nums", c.lift >= 1.2 ? "text-good" : c.lift <= 0.8 ? "text-bad" : "text-dim")}>{c.lift.toFixed(2)}×</td>
                      <td className="py-2 text-right"><Badge tone={CONF_TONE[c.confidence]}>{CONF_LABEL[c.confidence]}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-3 text-[11px] text-faint">Dot = observed rate, bar = 95% range, tick = baseline. &quot;Strong&quot; means 99% confidence vs. everything else; &quot;not enough data&quot; means fewer than {minN} sends.</p>
          </div>
        </Card>

        <Card
          title="Interaction"
          icon={<Grid3x3 size={14} />}
          right={
            <div className="flex items-center gap-1.5 text-[11px] text-faint">
              <DimSelect value={ixA} onChange={setIxA} /> × <DimSelect value={ixB} onChange={setIxB} />
            </div>
          }
        >
          <div className="scroll-thin overflow-x-auto p-4">
            <table className="w-full table-fixed text-[10.5px]">
              <thead>
                <tr className="text-faint">
                  <th className="w-[110px]" />
                  {ix.colLabels.map((c) => <th key={c} className="px-0.5 pb-1.5 text-center font-normal leading-tight">{c}</th>)}
                </tr>
              </thead>
              <tbody>
                {ix.rowsLabels.map((rl, i) => (
                  <tr key={rl}>
                    <td className="truncate pr-2 text-dim" title={rl}>{rl}</td>
                    {ix.grid[i].map((g, j) => {
                      const lift = base ? g.rate / base : 0;
                      const a = Math.min(1, lift / 4);
                      const thin = g.n < 20;
                      return (
                        <td key={j} className="p-0.5">
                          <div
                            title={`${g.hits}/${g.n}`}
                            className="flex h-9 flex-col items-center justify-center rounded tabular-nums"
                            style={{ background: thin ? "transparent" : `rgb(var(--good) / ${0.05 + a * 0.6})`, border: thin ? "1px dashed rgb(var(--line))" : "none" }}
                          >
                            <span className={a > 0.6 && !thin ? "text-white" : thin ? "text-faint" : "text-ink"}>{g.n ? pct(g.rate, 1) : "—"}</span>
                            <span className={cx("text-[9px]", a > 0.6 && !thin ? "text-white/80" : "text-faint")}>n={g.n}</span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-[11px] text-faint">Dashed cells have fewer than 20 sends. Combinations show where an effect only holds for part of the list.</p>
          </div>
        </Card>
      </div>

      {/* reply intelligence */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card title="What prospects ask, and which questions turn into meetings" icon={<MessageCircleQuestion size={14} />}>
          <div className="p-4">
            <table className="w-full text-[12px]">
              <thead className="text-[10.5px] text-faint">
                <tr>
                  <th className="pb-2 text-left font-normal">Question theme</th>
                  <th className="pb-2 text-right font-normal">Replies</th>
                  <th className="pb-2 pl-4 text-left font-normal">Book a meeting</th>
                  <th className="pb-2 text-right font-normal">Median reply</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {lang.themes.map((t) => (
                  <tr key={t.theme} className="align-top">
                    <td className="py-2.5 pr-3">
                      <div className="text-ink">{t.theme}</div>
                      <div className="mt-0.5 text-[11px] italic text-faint">“{t.examples[0]}”</div>
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-dim">{t.n}</td>
                    <td className="w-[34%] py-2.5 pl-4">
                      <div className="h-1.5 rounded-full bg-sunk"><div className={cx("h-1.5 rounded-full", t.lift >= 1 ? "bg-good" : "bg-bad/70")} style={{ width: `${t.conv * 100}%` }} /></div>
                      <div className="mt-1 tabular-nums text-[10.5px] text-dim">{pct(t.conv, 0)} · {t.lift.toFixed(1)}× avg reply</div>
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-dim">{t.medianHours.toFixed(1)}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 grid grid-cols-2 gap-3 text-[11.5px]">
              <Stat label="Replies with a question that book" value={pct(lang.askedQuestionConv, 0)} sub={`vs ${pct(lang.noQuestionConv, 0)} with no question · ${pct(lang.askedShare, 0)} ask one`} />
              <Stat label="Replies that echo our wording that book" value={pct(lang.mirroredConv, 0)} sub={`vs ${pct(lang.notMirroredConv, 0)} that don't`} />
            </div>
          </div>
        </Card>

        <div className="space-y-5">
          <Card title="Time to reply" icon={<Clock size={14} />}>
            <div className="space-y-3 p-4">
              {lang.speed.map((s) => (
                <div key={s.label} className="grid grid-cols-[80px_1fr_90px] items-center gap-3 text-[12px]">
                  <span className="text-dim">{s.label}</span>
                  <div className="h-2 rounded-full bg-sunk"><div className="h-2 rounded-full bg-accent" style={{ width: `${s.conv * 100}%` }} /></div>
                  <span className="text-right tabular-nums text-[11px] text-dim">{pct(s.conv, 0)} book · n={s.n}</span>
                </div>
              ))}
              <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
                {lang.speedByClass.map((c) => <Badge key={c.cls} tone="muted">{c.cls} · {c.median < 1 ? `${Math.round(c.median * 60)}m` : `${c.median.toFixed(1)}h`}</Badge>)}
              </div>
              <p className="text-[11px] text-faint">Median time to reply by intent. Fast replies are hand-raisers; objections take a day.</p>
            </div>
          </Card>
          <Card title="Their language" icon={<BookOpen size={14} />}>
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap gap-1.5">
                {lang.phrases.slice(0, 14).map((p) => (
                  <span key={p.phrase} title={`${p.n} replies · ${pct(p.conv, 0)} book`} className={cx("rounded-md border px-2 py-1 text-[11.5px]", p.positiveShare >= 0.5 ? "border-good/30 bg-good/5 text-good" : "border-bad/25 bg-bad/5 text-bad")}>
                    {p.phrase} <span className="tabular-nums text-[10px] opacity-70">{p.n}</span>
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                {lang.sentiment.map((s) => (
                  <div key={s.sentiment} className="rounded-lg bg-sunk p-2">
                    <div className="tabular-nums text-[15px] text-ink">{s.n}</div>
                    <div className="text-faint">{s.sentiment} · {pct(s.conv, 0)} book</div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-faint">Green phrases show up mostly in positive replies, red ones in objections. Hover for counts.</p>
            </div>
          </Card>
        </div>
      </div>

      {/* dictionary */}
      <Card title="What gets captured" icon={<Database size={14} />} right={<span className="tabular-nums text-[11px] text-faint">employee data {pct(fill.employee, 0)} filled · funding {pct(fill.funding, 0)} · questions found in {pct(fill.questionsCaptured, 0)} of replies</span>}>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="border-b border-line text-[10.5px] text-faint">
              <tr>
                <th className="px-4 py-2 text-left font-normal">Layer</th>
                <th className="px-4 py-2 text-left font-normal">Fields</th>
                <th className="px-4 py-2 text-left font-normal">Source</th>
                <th className="px-4 py-2 text-left font-normal">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {DATA_DICTIONARY.map((d) => (
                <tr key={d.field}>
                  <td className="px-4 py-2"><Badge tone={d.layer === "Account" ? "accent" : d.layer === "Send" ? "warn" : "good"}>{d.layer}</Badge></td>
                  <td className="px-4 py-2 tabular-nums text-[11px] text-ink">{d.field}</td>
                  <td className="px-4 py-2 text-dim">{d.source}</td>
                  <td className="px-4 py-2 text-dim">{d.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Step({ label, value, n, lift }: { label: string; value: string; n: number; lift?: number }) {
  return (
    <div className="rounded-lg border border-line bg-sunk px-3 py-2">
      <div className="text-[11px] text-dim">{label}</div>
      <div className="flex items-baseline gap-2">
        <span className="tabular-nums text-[17px] font-semibold text-ink">{value}</span>
        {lift !== undefined && <span className="tabular-nums text-[11px] text-good">{lift.toFixed(1)}×</span>}
      </div>
      <div className="tabular-nums text-[10px] text-faint">n={fmtInt(n)}</div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-lg bg-sunk p-3">
      <div className="text-faint">{label}</div>
      <div className="tabular-nums text-[17px] font-semibold text-ink">{value}</div>
      <div className="text-[10.5px] text-faint">{sub}</div>
    </div>
  );
}

function DimSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="max-w-[150px] rounded-md border border-line bg-sunk px-1.5 py-1 text-[11px] text-ink outline-none">
      {DIMENSIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
    </select>
  );
}

function FindingList({ items, base, empty }: { items: ReturnType<typeof findings>["winners"]; base: number; empty: string }) {
  if (!items.length) return <p className="p-4 text-[12px] text-dim">{empty}</p>;
  return (
    <ul className="divide-y divide-line/60">
      {items.map((f) => (
        <li key={f.dim.id + f.value} className="flex items-center gap-3 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] text-ink">
              <span className="text-dim">{f.dim.label}:</span> {f.value}
            </div>
            <div className="tabular-nums text-[10.5px] text-faint">
              {pct(f.rate, 2)} vs {pct(base, 2)} baseline · {f.hits}/{fmtInt(f.n)} sends
            </div>
          </div>
          <span className={cx("tabular-nums text-[13px] font-semibold", f.lift >= 1 ? "text-good" : "text-bad")}>{f.lift.toFixed(1)}×</span>
          <Badge tone={CONF_TONE[f.confidence]}>{CONF_LABEL[f.confidence]}</Badge>
        </li>
      ))}
    </ul>
  );
}
