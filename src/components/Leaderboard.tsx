"use client";

import { useMemo, useState } from "react";
import { ArrowDownUp, Scale } from "lucide-react";
import { CAMPAIGNS, ICP_SEGMENTS, PARADOX_PAIR, VARIANTS, type Campaign } from "@/data/mockExperiments";
import { fmtInt, fmtPct, pct, rollup, withStats, type CampaignStats, type VerdictKind } from "@/lib/metrics";
import { Badge, Card, Segmented, Sparkline, StatRow, cx, type Tone } from "./ui";

const VERDICT_TONE: Record<VerdictKind, Tone> = { SCALE: "good", TRAP: "warn", KILL: "bad", ITERATE: "muted" };

type SortKey = "name" | "wordCount" | "sent" | "replies" | "replyRate" | "positiveRate" | "meetings" | "meetingRate";

/** Known values first (in their canonical order), then anything else the CRM holds. */
function orderedUnique(values: string[], known: readonly string[]) {
  const set = new Set(values);
  return [...known.filter((k) => set.has(k)), ...[...set].filter((v) => !known.includes(v)).sort()];
}

export default function Leaderboard({ campaigns = CAMPAIGNS, dedupeTotal, live = false }: { campaigns?: Campaign[]; dedupeTotal?: number; live?: boolean }) {
  const [icp, setIcp] = useState<string | "all">("all");
  const [variant, setVariant] = useState<string | "all">("all");
  const icps = useMemo(() => orderedUnique(campaigns.map((c) => c.icp), ICP_SEGMENTS), [campaigns]);
  const variants = useMemo(() => orderedUnique(campaigns.map((c) => c.variant), VARIANTS), [campaigns]);
  const since = useMemo(() => campaigns.map((c) => c.launched).sort()[0], [campaigns]);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "meetingRate", dir: -1 });

  const all = useMemo(() => campaigns.map(withStats), [campaigns]);
  const filtered = useMemo(
    () => all.filter((c) => (icp === "all" || c.icp === icp) && (variant === "all" || c.variant === variant)),
    [all, icp, variant],
  );
  const rows = useMemo(
    () =>
      [...filtered].sort((a, b) => {
        const av = a[sort.key];
        const bv = b[sort.key];
        return (typeof av === "string" ? av.localeCompare(bv as string) : (av as number) - (bv as number)) * sort.dir;
      }),
    [filtered, sort],
  );
  const r = rollup(filtered);
  const dedupe = dedupeTotal ?? r.dedupe;

  const head = (key: SortKey, label: string, align: "left" | "right" = "right") => (
    <th className={cx("whitespace-nowrap px-3 py-2 font-medium", align === "right" ? "text-right" : "text-left")}>
      <button
        onClick={() => setSort((s) => ({ key, dir: s.key === key ? ((s.dir * -1) as 1 | -1) : -1 }))}
        className={cx("inline-flex items-center gap-1 hover:text-ink", sort.key === key && "text-ink")}
      >
        {label}
        <ArrowDownUp size={11} className={sort.key === key ? "opacity-100" : "opacity-30"} />
      </button>
    </th>
  );

  return (
    <div className="space-y-5">
      <StatRow
        items={[
          { label: "Experiments", value: String(r.count), sub: r.count === all.length ? `${variants.length} variants × ${icps.length} ICPs` : `of ${all.length} in filter` },
          { label: "Sent", value: fmtInt(r.sent), sub: since ? `since ${new Date(since + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "" },
          { label: "Reply rate", value: fmtPct(r.replyRate), sub: `${fmtInt(r.replies)} replies` },
          { label: "Meetings booked", value: String(r.meetings), sub: `${fmtPct(r.meetingRate, 2)} of sends` },
          { label: "Duplicates caught", value: fmtInt(dedupe), sub: live ? "by the Clay endpoint" : "before enrichment or send" },
        ]}
      />

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <Segmented options={icps} value={icp} onChange={setIcp} all="All ICPs" />
        <Segmented options={variants} value={variant} onChange={setVariant} all="All variants" />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card title="Experiment leaderboard" icon={<Scale size={14} />} right={<span className="tabular-nums text-[11px] text-faint">{rows.length} rows · sorted by {sort.key}</span>}>
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead className="border-b border-line text-[11px] text-dim">
                <tr>
                  {head("name", "Campaign", "left")}
                  <th className="px-3 py-2 text-left font-medium">ICP</th>
                  {head("wordCount", "Words")}
                  {head("sent", "Sent")}
                  {head("replies", "Replies")}
                  {head("replyRate", "Reply %")}
                  {head("positiveRate", "Positive %")}
                  {head("meetings", "Mtgs")}
                  {head("meetingRate", "Meeting %")}
                  <th className="px-3 py-2 text-left font-medium">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {rows.map((c) => (
                  <Row key={c.id} c={c} />
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-3 py-10 text-center text-dim">No experiment in that ICP × variant cell yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-5">
          {!live && <Paradox />}
          <Matrix all={all} icps={icps} variants={variants} />
        </div>
      </div>
    </div>
  );
}

function Row({ c }: { c: CampaignStats }) {
  const tone = VERDICT_TONE[c.verdict.kind];
  return (
    <tr className="hover:bg-sunk/60">
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap tabular-nums text-[10.5px] text-faint">{c.id}</span>
          <span className="whitespace-nowrap font-medium text-ink">{c.name}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-faint">
          <span>{c.variant}</span>
          <Sparkline values={c.weeklyReply} tone={c.decay < -1.5 ? "bad" : c.decay > 0.4 ? "good" : "dim"} width={44} height={14} />
        </div>
      </td>
      <td className="whitespace-nowrap px-3 py-2.5 text-dim">{c.icp}</td>
      <td className={cx("px-3 py-2.5 text-right tabular-nums", c.wordCount > 75 ? "text-warn" : "text-dim")}>{c.wordCount}</td>
      <td className="px-3 py-2.5 text-right tabular-nums text-dim">{fmtInt(c.sent)}</td>
      <td className="px-3 py-2.5 text-right tabular-nums text-dim">{c.replies}</td>
      <td className="px-3 py-2.5 text-right tabular-nums text-ink">{fmtPct(c.replyRate)}</td>
      <td className="px-3 py-2.5 text-right tabular-nums text-dim">{fmtPct(c.positiveRate, 0)}</td>
      <td className="px-3 py-2.5 text-right tabular-nums text-dim">{c.meetings}</td>
      <td className={cx("px-3 py-2.5 text-right tabular-nums font-semibold", c.meetingRate >= 1.5 ? "text-good" : c.meetingRate < 1 ? "text-bad" : "text-ink")}>{fmtPct(c.meetingRate, 2)}</td>
      <td className="px-3 py-2.5">
        <Badge tone={tone} title={c.verdict.reason}>
          {c.verdict.label}
        </Badge>
      </td>
    </tr>
  );
}

function Paradox() {
  const control = CAMPAIGNS.find((c) => c.id === PARADOX_PAIR.control)!;
  const treat = CAMPAIGNS.find((c) => c.id === PARADOX_PAIR.treatment)!;
  const cr = pct(control.replies, control.sent);
  const tr = pct(treat.replies, treat.sent);
  const cm = pct(control.meetings, control.sent);
  const tm = pct(treat.meetings, treat.sent);
  const scale = 9;
  const Bar = ({ v, tone }: { v: number; tone: string }) => (
    <div className="h-2 w-full rounded-full bg-sunk">
      <div className={cx("h-2 rounded-full", tone)} style={{ width: `${(v / scale) * 100}%` }} />
    </div>
  );
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line bg-sunk/50 px-4 py-3">
        <div className="text-[13px] font-medium text-ink">The reply-rate vs. booking-rate paradox</div>
        <div className="mt-0.5 text-[11.5px] text-dim">Series B+ CRO · same list source, same send window</div>
      </div>
      <div className="space-y-4 px-4 py-4">
        <div className="grid grid-cols-[88px_1fr_48px] items-center gap-x-3 gap-y-2 text-[12px]">
          <span className="col-span-3 text-[12px] font-medium text-dim">Reply rate</span>
          <span className="text-dim">No proof</span>
          <Bar v={cr} tone="bg-faint" />
          <span className="text-right tabular-nums text-ink">{fmtPct(cr)}</span>
          <span className="text-dim">+ Northwind</span>
          <Bar v={tr} tone="bg-faint" />
          <span className="text-right tabular-nums text-ink">{fmtPct(tr)}</span>

          <span className="col-span-3 mt-2 text-[12px] font-medium text-dim">Meeting rate</span>
          <span className="text-dim">No proof</span>
          <Bar v={cm * 3} tone="bg-bad/70" />
          <span className="text-right tabular-nums text-ink">{fmtPct(cm)}</span>
          <span className="text-dim">+ Northwind</span>
          <Bar v={tm * 3} tone="bg-good" />
          <span className="text-right tabular-nums font-semibold text-good">{fmtPct(tm)}</span>
        </div>
        <p className="text-[12px] leading-relaxed text-dim">
          Adding the Northwind 7-figure case study cut replies by <span className="tabular-nums text-ink">{(+cr.toFixed(1) - +tr.toFixed(1)).toFixed(1)} pts</span> and more than doubled bookings (
          <span className="tabular-nums text-ink">{(+tm.toFixed(1) / +cm.toFixed(1)).toFixed(1)}×</span>). Proof filters out curious non-buyers before they reply. Rank variants on meeting rate, not reply rate.
        </p>
      </div>
    </Card>
  );
}

function Matrix({ all, icps, variants }: { all: CampaignStats[]; icps: string[]; variants: string[] }) {
  const [metric, setMetric] = useState<"meeting" | "reply">("meeting");
  const cell = (v: string, i: string) => {
    const cs = all.filter((c) => c.variant === v && c.icp === i);
    if (!cs.length) return null;
    const r = rollup(cs);
    return metric === "meeting" ? r.meetingRate : r.replyRate;
  };
  const max = Math.max(0.1, ...variants.flatMap((v) => icps.map((i) => cell(v, i) ?? 0)));
  return (
    <Card
      title="Variant × ICP win rate"
      right={
        <div className="flex rounded-md border border-line p-0.5 text-[11px]">
          {(["meeting", "reply"] as const).map((m) => (
            <button key={m} onClick={() => setMetric(m)} className={cx("rounded px-2 py-0.5", metric === m ? "bg-sunk text-ink" : "text-dim")}>
              {m === "meeting" ? "Meeting %" : "Reply %"}
            </button>
          ))}
        </div>
      }
    >
      <div className="p-3">
        <table className="w-full table-fixed text-[11px]">
          <thead>
            <tr className="text-faint">
              <th className="w-[74px]" />
              {icps.map((i) => (
                <th key={i} className="px-1 pb-1.5 text-center font-normal leading-tight">
                  {i.replace("PE/VC Operating Partner", "PE/VC Op").replace("Series B+ CRO", "CRO").replace("Founder / CEO", "Founder")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {variants.map((v) => (
              <tr key={v}>
                <td className="pr-2 text-dim">{v.split(":")[0]} <span className="text-faint">{(v.split(":")[1] ?? "").trim().split(" ")[0]}</span></td>
                {icps.map((i) => {
                  const val = cell(v, i);
                  const a = val === null ? 0 : Math.min(1, val / max);
                  return (
                    <td key={i} className="p-0.5">
                      <div
                        className="flex h-8 items-center justify-center rounded tabular-nums text-[11px]"
                        style={{ background: val === null ? "transparent" : `rgb(var(--${metric === "meeting" ? "good" : "accent"}) / ${0.08 + a * 0.55})`, border: val === null ? "1px dashed rgb(var(--line))" : "none" }}
                      >
                        <span className={a > 0.6 ? "text-white" : "text-ink"}>{val === null ? "—" : fmtPct(val, metric === "meeting" ? 2 : 1)}</span>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11px] text-faint">Toggle to Reply % to watch v3 light up, then flip back. The bright row moves.</p>
      </div>
    </Card>
  );
}
