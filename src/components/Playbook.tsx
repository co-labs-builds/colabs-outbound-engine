"use client";

import { useEffect, useMemo, useState } from "react";
import { BookMarked, History, PenLine, Users } from "lucide-react";
import { getDemoDataset } from "@/data/deepDataset";
import { SAMPLE_JOB_POSTS } from "@/data/sampleJobPosts";
import { extractSignals, guardrailedOutput, sanitizeHtml } from "@/lib/engine";
import { fmtInt } from "@/lib/metrics";
import { briefFor, buildPlaybook, playbookTimeline, type Change, type Rule } from "@/lib/playbook";
import type { Dataset } from "@/lib/schema";
import { Badge, Card, StatRow, cx, type Tone } from "./ui";

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

interface StoredVersion {
  version: string;
  built_at: string;
  stats: { sends: number; booked: number; held: number };
  maturity: string;
  changes: Change[];
}

const CHANGE: Record<Change["kind"], { label: string; tone: Tone }> = {
  added: { label: "New", tone: "good" },
  firmed: { label: "Firmed up", tone: "accent" },
  dropped: { label: "Dropped", tone: "muted" },
};

function RuleLine({ r, goal }: { r: Rule; goal: string }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <span className={cx("text-[13px]", r.kind === "do" ? "text-ink" : "text-dim")}>{r.text}</span>
      <span className="flex shrink-0 items-center gap-2 text-[12px] tabular-nums text-faint">
        <span className={r.kind === "do" ? "text-good" : "text-bad"}>{r.ev.lift.toFixed(1)}× {goal}</span>
        <span>n={fmtInt(r.ev.n)}</span>
        {r.ev.confidence === "strong" ? <Badge tone="good">Strong</Badge> : <Badge>Directional</Badge>}
      </span>
    </li>
  );
}

/**
 * The memory the opener writer reads. Rebuilt from every reply, booking,
 * show-up and call, so it gets tighter as data comes in.
 */
export default function Playbook({ dataset, live = false }: { dataset?: Dataset; live?: boolean }) {
  const d = useMemo(() => dataset ?? getDemoDataset(), [dataset]);
  const pb = useMemo(() => buildPlaybook(d), [d]);
  const timeline = useMemo(() => (d.sends.length >= 200 ? playbookTimeline(d) : []), [d]);
  const [band, setBand] = useState<string>(() => pb.segments.find((s) => s.status !== "too early")?.band ?? pb.segments[0]?.band ?? "");
  const [sampleId, setSampleId] = useState(SAMPLE_JOB_POSTS[0].id);
  const [stored, setStored] = useState<StoredVersion[] | null>(null);

  useEffect(() => {
    if (!live) return;
    fetch("/api/playbook")
      .then((r) => r.json())
      .then((j) => setStored(j.history ?? []))
      .catch(() => setStored([]));
  }, [live]);

  const goalWord = pb.goal === "held" ? "held" : "booked";
  const seg = pb.segments.find((s) => s.band === band);
  const brief = useMemo(() => briefFor(pb, { employee_band: band }), [pb, band]);

  const sample = SAMPLE_JOB_POSTS.find((s) => s.id === sampleId)!;
  const openers = useMemo(() => {
    const sig = extractSignals(sanitizeHtml(sample.raw), { company: sample.company, role: sample.role });
    const prospect = { firstName: sample.firstName, company: sample.company };
    return {
      before: guardrailedOutput(sig, prospect),
      after: guardrailedOutput(sig, prospect, { angle: brief.preferAngle, avoidAngles: brief.avoid.filter((r) => r.dim === "angle").map((r) => r.value) }),
    };
  }, [sample, brief]);

  if (!d.sends.length) {
    return <Card title="Playbook memory" icon={<BookMarked size={14} />}><p className="p-4 text-[13px] text-dim">No sends yet. The playbook builds itself once sends, replies and meetings start landing in the database.</p></Card>;
  }

  return (
    <div className="space-y-5">
      <StatRow
        items={[
          { label: "Playbook version", value: `v${pb.version}`, sub: live ? "rebuilt every 10 minutes" : "demo data" },
          { label: "Learned from", value: `${fmtInt(pb.stats.sends)} sends`, sub: `${fmtInt(pb.stats.replies)} replies, ${pb.stats.calls} calls` },
          { label: "Meetings", value: `${pb.stats.booked} booked`, sub: `${pb.stats.held} held` },
          { label: "Optimizing for", value: pb.goal === "held" ? "Meetings held" : "Meetings booked", sub: pb.goal === "held" ? "enough show-ups to score on" : "switches to held at 30 show-ups" },
          { label: "Confidence", value: pb.maturity.label, sub: pb.maturity.note },
        ]}
      />

      {timeline.length > 0 && (
        <Card title="How the playbook tightened as data came in" icon={<History size={14} />}>
          <div className="scroll-thin overflow-x-auto p-4">
            <table className="w-full text-[12px]">
              <thead className="text-[11px] text-faint">
                <tr>
                  <th className="pb-2 text-left font-normal">Data up to</th>
                  <th className="pb-2 text-right font-normal">Sends</th>
                  <th className="pb-2 text-right font-normal">Booked</th>
                  <th className="pb-2 pl-4 text-left font-normal">Confidence</th>
                  <th className="pb-2 text-right font-normal">Rules</th>
                  <th className="pb-2 pl-4 text-left font-normal">What changed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {timeline.map((t) => (
                  <tr key={t.until} className="align-top">
                    <td className="py-2.5 text-ink">{day(t.until)}</td>
                    <td className="py-2.5 text-right tabular-nums text-dim">{fmtInt(t.playbook.stats.sends)}</td>
                    <td className="py-2.5 text-right tabular-nums text-dim">{t.playbook.stats.booked}</td>
                    <td className="py-2.5 pl-4 text-dim">{t.playbook.maturity.label}</td>
                    <td className="py-2.5 text-right tabular-nums text-dim">{t.playbook.rules.length}</td>
                    <td className="py-2.5 pl-4">
                      <ul className="space-y-1">
                        {t.changes.slice(0, 3).map((c, i) => (
                          <li key={i} className="flex items-center gap-2"><Badge tone={CHANGE[c.kind].tone}>{CHANGE[c.kind].label}</Badge><span className="text-dim">{c.text}</span></li>
                        ))}
                        {t.changes.length > 3 && <li className="text-faint">+{t.changes.length - 3} more</li>}
                        {t.changes.length === 0 && <li className="text-faint">No change</li>}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-[12px] text-faint">Early rules come from a handful of meetings and some get dropped. As meetings pile up, the ones that hold firm up and new ones clear the bar.</p>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <Card title="Rules for every company size" icon={<BookMarked size={14} />}>
          <div className="p-4">
            <ul className="divide-y divide-line">{pb.rules.filter((r) => r.kind === "do").slice(0, 8).map((r) => <RuleLine key={r.id} r={r} goal={goalWord} />)}</ul>
            <div className="mt-4 text-[12px] font-medium text-dim">Avoid</div>
            <ul className="divide-y divide-line">{pb.rules.filter((r) => r.kind === "avoid").slice(0, 5).map((r) => <RuleLine key={r.id} r={r} goal={goalWord} />)}</ul>
            {pb.traps.length > 0 && (
              <div className="mt-4 rounded-lg border border-line bg-sunk p-3 text-[12px] text-dim">
                <span className="font-medium text-ink">Don't copy: </span>
                {pb.traps.map((t) => `${t.variant} (${pct(t.replyRate)} replies, ${pct(t.meetingRate, 2)} meetings)`).join("; ")}
              </div>
            )}
          </div>
        </Card>

        <Card
          title="By company size"
          icon={<Users size={14} />}
          right={
            <select value={band} onChange={(e) => setBand(e.target.value)} className="rounded-md border border-line bg-sunk px-2 py-1 text-[12px] text-ink">
              {pb.segments.map((s) => <option key={s.band} value={s.band}>{s.band} employees</option>)}
            </select>
          }
        >
          {seg && (
            <div className="space-y-4 p-4">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-dim">
                <Badge tone={seg.status === "proven" ? "good" : seg.status === "learning" ? "accent" : "muted"}>{seg.status === "too early" ? "Too early" : seg.status === "learning" ? "Learning" : "Proven"}</Badge>
                <span className="tabular-nums">{fmtInt(seg.sends)} sends · {seg.booked} booked · {seg.held} held · {pct(seg.showRate, 0)} show rate</span>
              </div>
              {seg.rules.length ? (
                <ul className="divide-y divide-line">{seg.rules.map((r) => <RuleLine key={r.id} r={r} goal={goalWord} />)}</ul>
              ) : (
                <p className="text-[13px] text-dim">Not enough meetings at this size for its own rules yet. Openers for these companies use the rules for every size until it has them.</p>
              )}
              {(seg.pains.length > 0 || seg.objections.length > 0) && (
                <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-y-1.5 text-[12px]">
                  {seg.pains.length > 0 && <><dt className="text-faint">Pains on calls</dt><dd className="text-dim">{seg.pains.join(", ")}</dd></>}
                  {seg.objections.length > 0 && <><dt className="text-faint">Objections</dt><dd className="text-dim">{seg.objections.join(", ")}</dd></>}
                  {seg.phrases.length > 0 && <><dt className="text-faint">Their words</dt><dd className="text-dim">{seg.phrases.map((p) => `"${p}"`).join(", ")}</dd></>}
                </dl>
              )}
              {seg.quotes[0] && <blockquote className="border-l-2 border-line pl-3 text-[13px] italic text-dim">"{seg.quotes[0]}"</blockquote>}
            </div>
          )}
        </Card>
      </div>

      <Card
        title={`What the opener writer gets for a ${band}-employee company`}
        icon={<PenLine size={14} />}
        right={
          <select value={sampleId} onChange={(e) => setSampleId(e.target.value)} className="rounded-md border border-line bg-sunk px-2 py-1 text-[12px] text-ink">
            {SAMPLE_JOB_POSTS.map((s) => <option key={s.id} value={s.id}>{s.company}</option>)}
          </select>
        }
      >
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 p-4 lg:grid-cols-2">
          <div>
            <div className="mb-2 text-[12px] font-medium text-dim">Brief added to the prompt</div>
            <pre className="scroll-thin max-h-[340px] overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-sunk p-3 font-mono text-[11.5px] leading-relaxed text-dim">{brief.prompt}</pre>
            <p className="mt-2 text-[12px] text-faint">The Clay endpoint adds this to every opener prompt automatically. n8n or any other LLM step can fetch it from <code className="font-mono">/api/playbook/brief?employees=…</code>.</p>
          </div>
          <div className="space-y-3">
            <div className="rounded-lg border border-line p-3">
              <div className="mb-1.5 flex items-center justify-between text-[12px] text-faint"><span>Without the playbook</span><span>{openers.before.angle}</span></div>
              <p className="text-[13px] leading-relaxed text-dim">{openers.before.opener}</p>
            </div>
            <div className="rounded-lg border border-accent/40 p-3">
              <div className="mb-1.5 flex items-center justify-between text-[12px] text-faint"><span className="text-accent">With the playbook</span><span>{openers.after.angle}</span></div>
              <p className="text-[13px] leading-relaxed text-ink">{openers.after.opener}</p>
              {openers.after.opener === openers.before.opener && <p className="mt-2 text-[12px] text-faint">Same draft: this prospect already lands on the angle the playbook prefers. Try another company.</p>}
            </div>
            <p className="text-[12px] text-faint">The local writer picks the template that matches the winning angle. With an OpenAI key connected, the model gets the full brief: angle, asset, length, objections to pre-empt and the buyer's own words.</p>
          </div>
        </div>
      </Card>

      {live && stored && stored.length > 0 && (
        <Card title="Saved versions" icon={<History size={14} />}>
          <ul className="divide-y divide-line">
            {stored.map((v) => (
              <li key={v.version} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[12px]">
                <span className="font-medium text-ink">v{v.version}</span>
                <span className="text-dim">{day(v.built_at)}</span>
                <span className="tabular-nums text-faint">{fmtInt(v.stats.sends)} sends · {v.stats.booked} booked · {v.maturity}</span>
                <span className="text-faint">{v.changes.length} changes</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
