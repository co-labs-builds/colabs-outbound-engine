"use client";

import { useMemo, useState } from "react";
import { Building2, Mic, Workflow } from "lucide-react";
import type { Account, CallRecord } from "@/lib/schema";
import { DIMENSIONS, SEGMENT_DIM, callLanguageBy, channelFunnel, funnelBy, interaction, type Goal, type Row } from "@/lib/insights";
import { fmtInt } from "@/lib/metrics";
import { Badge, Card, cx } from "./ui";

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
/** Every account-level split: company size, revenue, funding, industry and the installer's own fit attributes. */
const ACCOUNT_DIMS = DIMENSIONS.filter((d) => d.layer === "Account");
const dimLabel = (id: string) => ACCOUNT_DIMS.find((d) => d.id === id)?.label ?? id;
/** Second axis for the grid: revenue next to size by default, otherwise the first other account split. */
const defaultPair = (a: string) => (a === "employee_band" ? "revenue_band" : ACCOUNT_DIMS.find((d) => d.id !== a)?.id ?? a);

function DimSelect({ value, onChange, exclude }: { value: string; onChange: (v: string) => void; exclude?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="rounded-md border border-line bg-sunk px-2 py-1 text-[11px] text-ink outline-none">
      {ACCOUNT_DIMS.filter((d) => d.id !== exclude).map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
    </select>
  );
}

/**
 * Fit inside the qualified list: every stage of the funnel, split by whichever account
 * attribute matters to this team (ensemble.config.json → fit.segmentBy by default).
 */
export function SizeFitCard({ rows, goal, minN }: { rows: Row[]; goal: Goal; minN: number }) {
  const [mode, setMode] = useState<"single" | "grid">("single");
  const [dimId, setDimId] = useState<string>(SEGMENT_DIM.id);
  const [pairId, setPairId] = useState<string>(defaultPair(SEGMENT_DIM.id));
  const f = useMemo(() => (mode === "grid" ? null : funnelBy(rows, dimId, minN)), [rows, mode, dimId, minN]);
  const grid = useMemo(
    () => (mode === "grid" ? interaction(rows, DIMENSIONS.find((d) => d.id === dimId)!, DIMENSIONS.find((d) => d.id === pairId)!, goal) : null),
    [rows, mode, dimId, pairId, goal],
  );
  const base = f?.total;
  const best = f ? [...f.rows].filter((r) => r.value !== "Unknown" && r.n >= minN).sort((a, b) => b.held - a.held)[0] : null;
  const gridBase = rows.length ? rows.filter((r) => (goal === "held" ? r.s.meeting_held : goal === "meeting" ? r.s.meeting_booked : goal === "positive" ? r.s.positive : r.s.replied)).length / rows.length : 0;

  const cols: { key: "opened" | "replied" | "positive" | "booked" | "held" | "showRate"; label: string }[] = [
    { key: "opened", label: "Opened" },
    { key: "replied", label: "Replied" },
    { key: "positive", label: "Positive" },
    { key: "booked", label: "Booked" },
    { key: "held", label: "Held" },
    { key: "showRate", label: "Show rate" },
  ];
  const colMax = f ? Object.fromEntries(cols.map((c) => [c.key, Math.max(...f.rows.filter((r) => r.n >= minN && r.value !== "Unknown").map((r) => r[c.key]), 0)])) : {};

  return (
    <Card
      title={`Fit by ${mode === "grid" ? `${dimLabel(dimId).toLowerCase()} × ${dimLabel(pairId).toLowerCase()}` : dimLabel(dimId).toLowerCase()} · every stage of the funnel`}
      icon={<Building2 size={14} />}
      right={
        <div className="flex items-center gap-2">
          <DimSelect value={dimId} onChange={(v) => { setDimId(v); if (v === pairId) setPairId(defaultPair(v)); }} />
          {mode === "grid" && (
            <>
              <span className="text-[11px] text-faint">×</span>
              <DimSelect value={pairId} onChange={setPairId} exclude={dimId} />
            </>
          )}
          <div className="flex rounded-lg border border-line bg-sunk p-0.5 text-[11px]">
            {([["single", "Funnel"], ["grid", "Compare two"]] as const).map(([v, l]) => (
              <button key={v} onClick={() => setMode(v)} className={cx("rounded-md px-2 py-1", mode === v ? "bg-panel text-ink ring-1 ring-line" : "text-dim hover:text-ink")}>{l}</button>
            ))}
          </div>
        </div>
      }
    >
      {f && base && (
        <div className="scroll-thin overflow-x-auto p-4">
          <table className="w-full text-[12px]">
            <thead className="text-[10.5px] text-faint">
              <tr>
                <th className="pb-2 text-left font-normal">{dimLabel(dimId)}</th>
                <th className="pb-2 text-right font-normal">Sends</th>
                {cols.map((c) => <th key={c.key} className="pb-2 text-right font-normal">{c.label}</th>)}
                <th className="pb-2 text-right font-normal">Held vs avg</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {f.rows.map((r) => {
                const thin = r.n < minN || r.value === "Unknown";
                const lift = base.held ? r.held / base.held : 0;
                return (
                  <tr key={r.value} className={thin ? "text-faint" : ""}>
                    <td className="py-2 pr-2 text-ink">{r.value}{thin && r.value !== "Unknown" && <span className="ml-1.5 text-[10px] text-faint">thin</span>}</td>
                    <td className="py-2 text-right tabular-nums text-dim">{fmtInt(r.n)}</td>
                    {cols.map((c) => {
                      const v = r[c.key];
                      const top = !thin && v > 0 && v === colMax[c.key];
                      return (
                        <td key={c.key} className="py-2 text-right tabular-nums">
                          <span className={cx("rounded px-1.5 py-0.5", top ? "bg-good/15 text-good" : thin ? "" : "text-ink")}>{pct(v, c.key === "opened" || c.key === "showRate" ? 0 : 1)}</span>
                        </td>
                      );
                    })}
                    <td className={cx("py-2 text-right tabular-nums", thin ? "" : lift >= 1.2 ? "text-good" : lift <= 0.8 ? "text-bad" : "text-dim")}>{lift.toFixed(2)}×</td>
                  </tr>
                );
              })}
              <tr className="border-t border-line text-dim">
                <td className="py-2">All</td>
                <td className="py-2 text-right tabular-nums">{fmtInt(base.n)}</td>
                {cols.map((c) => <td key={c.key} className="py-2 text-right tabular-nums">{pct(base[c.key], c.key === "opened" || c.key === "showRate" ? 0 : 1)}</td>)}
                <td className="py-2 text-right tabular-nums">1.00×</td>
              </tr>
            </tbody>
          </table>
          {best && (
            <p className="mt-3 text-[12px] leading-relaxed text-dim">
              <span className="text-ink">{best.value}</span> turns {pct(best.held, 1)} of sends into meetings that actually happen, {(best.held / (base.held || 1)).toFixed(1)}× the average, with a {pct(best.showRate, 0)} show rate. Booked and held split apart where companies book but don&apos;t show; that gap is wasted calendar, not pipeline.
            </p>
          )}
          <p className="mt-2 text-[11px] text-faint">Green marks the best group per stage among groups with at least {minN} sends. Opened is email only. Show rate = held ÷ booked.</p>
        </div>
      )}
      {grid && (
        <div className="scroll-thin overflow-x-auto p-4">
          <table className="w-full table-fixed text-[10.5px]">
            <thead>
              <tr className="text-faint">
                <th className="w-[90px] pb-1.5 text-left font-normal">{dimLabel(dimId)} ↓ · {dimLabel(pairId)} →</th>
                {grid.colLabels.map((c) => <th key={c} className="px-0.5 pb-1.5 text-center font-normal">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {grid.rowsLabels.map((rl, i) => (
                <tr key={rl}>
                  <td className="pr-2 text-dim">{rl}</td>
                  {grid.grid[i].map((g, j) => {
                    const lift = gridBase ? g.rate / gridBase : 0;
                    const a = Math.min(1, lift / 3.5);
                    const thin = g.n < 20;
                    return (
                      <td key={j} className="p-0.5">
                        <div
                          title={`${g.hits}/${g.n}`}
                          className="flex h-10 flex-col items-center justify-center rounded tabular-nums"
                          style={{ background: thin ? "transparent" : `rgb(var(--good) / ${0.04 + a * 0.62})`, border: thin ? "1px dashed rgb(var(--line))" : "none" }}
                        >
                          <span className={a > 0.6 && !thin ? "text-white" : thin ? "text-faint" : "text-ink"}>{g.n ? pct(g.rate, 1) : "—"}</span>
                          <span className={cx("text-[9px]", a > 0.6 && !thin ? "text-white/80" : "text-faint")}>{g.n ? `${lift.toFixed(1)}× · n=${g.n}` : ""}</span>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-[11px] text-faint">Uses the goal picked above. Dashed cells have fewer than 20 sends. This is where the niche gets narrower than your qualification rules: the dark cells are the profile to build the next list around.</p>
        </div>
      )}
    </Card>
  );
}

export function ChannelFunnelCard({ rows }: { rows: Row[] }) {
  const ch = useMemo(() => channelFunnel(rows), [rows]);
  return (
    <Card title="Funnel by channel" icon={<Workflow size={14} />}>
      <div className="space-y-4 p-4">
        {ch.map((c) => (
          <div key={c.channel}>
            <div className="mb-1.5 flex items-baseline justify-between text-[12px]">
              <span className="text-ink">{c.channel}</span>
              <span className="tabular-nums text-[10.5px] text-faint">{fmtInt(c.n)} sends</span>
            </div>
            <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${c.steps.length}, minmax(0,1fr))` }}>
              {c.steps.map((s) => (
                <div key={s.label} className="rounded-md bg-sunk p-2">
                  <div className="text-[10px] text-faint">{s.label}</div>
                  <div className="tabular-nums text-[13px] text-ink">{pct(s.rate, s.rate >= 0.1 ? 0 : 1)}</div>
                  <div className="mt-1 h-1 rounded-full bg-line"><div className="h-1 rounded-full bg-accent" style={{ width: `${Math.min(100, s.rate * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
        ))}
        <p className="text-[11px] text-faint">Every rate is a share of sends. Clicks include tracked attachment links; EmailBison doesn&apos;t report clicks on its own.</p>
      </div>
    </Card>
  );
}

export function CallLanguageCard({ calls, accounts }: { calls: CallRecord[]; accounts: Account[] }) {
  const [band, setBand] = useState<string>(SEGMENT_DIM.id);
  const groups = useMemo(() => callLanguageBy(calls, accounts, band), [calls, accounts, band]);
  const [sel, setSel] = useState<string | null>(null);
  const g = groups.find((x) => x.value === sel) ?? groups[0];
  if (!calls.length)
    return (
      <Card title="Customer language from calls" icon={<Mic size={14} />}>
        <p className="p-4 text-[12px] text-dim">No call transcripts yet. Connect Fathom, Fireflies or Cal.com recordings on the Connect tab.</p>
      </Card>
    );
  return (
    <Card
      title={`Customer language from calls, by ${dimLabel(band).toLowerCase()}`}
      icon={<Mic size={14} />}
      right={
        <div className="flex items-center gap-2">
          <DimSelect value={band} onChange={(v) => { setBand(v); setSel(null); }} />
          <span className="tabular-nums text-[11px] text-faint">{fmtInt(calls.length)} calls</span>
        </div>
      }
    >
      <div className="grid gap-0 lg:grid-cols-[200px_minmax(0,1fr)]">
        <div className="border-b border-line p-2 lg:border-b-0 lg:border-r">
          {groups.map((x) => (
            <button key={x.value} onClick={() => setSel(x.value)} className={cx("flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[12px]", g?.value === x.value ? "bg-sunk text-ink" : "text-dim hover:text-ink")}>
              <span>{x.value}</span>
              <span className="tabular-nums text-[10.5px] text-faint">{x.calls}</span>
            </button>
          ))}
        </div>
        {g && (
          <div className="grid gap-5 p-4 md:grid-cols-2">
            <div>
              <div className="mb-2 text-[11px] text-faint">Pains they raise (share of calls · vs all calls)</div>
              <div className="space-y-1.5">
                {g.pains.slice(0, 6).map((p) => (
                  <div key={p.label} className="grid grid-cols-[minmax(0,1fr)_90px] items-center gap-2 text-[12px]">
                    <div>
                      <div className="text-ink">{p.label}</div>
                      <div className="h-1 rounded-full bg-sunk"><div className="h-1 rounded-full bg-accent" style={{ width: `${p.share * 100}%` }} /></div>
                    </div>
                    <span className={cx("text-right tabular-nums text-[10.5px]", p.share > p.vsAll * 1.25 ? "text-good" : "text-faint")}>{pct(p.share, 0)} · {pct(p.vsAll, 0)}</span>
                  </div>
                ))}
              </div>
              {g.objections.length > 0 && (
                <>
                  <div className="mb-1.5 mt-4 text-[11px] text-faint">Objections</div>
                  <div className="flex flex-wrap gap-1.5">{g.objections.slice(0, 5).map((o) => <Badge key={o.label} tone="warn">{o.label} · {pct(o.share, 0)}</Badge>)}</div>
                </>
              )}
            </div>
            <div>
              <div className="mb-2 text-[11px] text-faint">In their words</div>
              <div className="space-y-2">
                {g.quotes.map((q, i) => (
                  <blockquote key={i} className="border-l-2 border-accent/50 pl-3 text-[12px] italic leading-relaxed text-ink">
                    “{q.q}” <span className="not-italic text-faint">· {q.company}</span>
                  </blockquote>
                ))}
              </div>
              {g.phrases.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {g.phrases.map((p) => <span key={p.phrase} className="rounded-md border border-line px-2 py-0.5 text-[11px] text-dim">{p.phrase} <span className="tabular-nums text-[10px] text-faint">{p.count}</span></span>)}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <p className="border-t border-line px-4 py-2.5 text-[11px] text-faint">Only the prospect&apos;s side of each call is mined. Green = this group raises the pain noticeably more than average. Use it to write the next sequence for that group in their words.</p>
    </Card>
  );
}
