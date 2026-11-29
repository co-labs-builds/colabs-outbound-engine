"use client";

import { Fragment, useMemo, useState } from "react";
import { ChevronDown, Inbox, Search, Webhook } from "lucide-react";
import { CAMPAIGNS, REPLIES, enrichReply } from "@/data/mockExperiments";
import type { ReplyView } from "@/lib/views";
import { REPLY_CLASS_META, type ReplyClass } from "@/lib/engine";
import { Badge, Card, JsonView, Segmented, cx } from "./ui";

const CLASSES = Object.keys(REPLY_CLASS_META) as ReplyClass[];

const DEMO_REPLIES = REPLIES.map(enrichReply);

export default function ReplyTriage({ replies = DEMO_REPLIES, live = false }: { replies?: ReplyView[]; live?: boolean }) {
  const all = useMemo(() => [...replies].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)), [replies]);
  const variants = useMemo(() => [...new Set(all.map((r) => r.campaign.variant).filter(Boolean))].sort(), [all]);
  const campaignCount = useMemo(() => (live ? new Set(all.map((r) => r.campaign.id)).size : CAMPAIGNS.length), [all, live]);
  const [writeState, setWriteState] = useState<{ busy: boolean; msg: string | null; confirm: boolean }>({ busy: false, msg: null, confirm: false });
  const [q, setQ] = useState("");
  const [cls, setCls] = useState<ReplyClass | "all">("all");
  const [variant, setVariant] = useState<string | "all">("all");
  const [crm, setCrm] = useState<"hubspot" | "attio">("hubspot");
  const [open, setOpen] = useState<string | null>(all[0]?.id ?? null);

  const rows = all.filter((r) => {
    if (cls !== "all" && r.classification.reply_classification !== cls) return false;
    if (variant !== "all" && r.campaign.variant !== variant) return false;
    if (q) {
      const hay = `${r.prospect.firstName} ${r.prospect.lastName} ${r.prospect.company} ${r.snippet} ${r.signal} ${r.campaign.name}`.toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  });

  const counts = CLASSES.map((c) => ({ c, n: all.filter((r) => r.classification.reply_classification === c).length }));
  const labeled = all.filter((r) => r.correct !== undefined);
  const accuracy = labeled.length ? labeled.filter((r) => r.correct).length / labeled.length : null;

  async function writeBack(dryRun: boolean) {
    setWriteState({ busy: true, msg: null, confirm: false });
    const items = rows.filter((r) => r.hubspotContactId).map((r) => ({ id: r.hubspotContactId, properties: r.writeback.hubspot.properties }));
    try {
      const res = await fetch("/api/live/writeback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items, dryRun }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setWriteState({ busy: false, confirm: dryRun, msg: dryRun ? `Dry run OK: ${d.wouldUpdate} contacts would be updated. Nothing was written yet.` : `Wrote intent to ${d.updated} HubSpot contacts.` });
    } catch (e) {
      setWriteState({ busy: false, confirm: false, msg: e instanceof Error ? e.message : "Write failed" });
    }
  }
  const handRaisers = all.filter((r) => ["positive_meeting", "interested_send_workflows", "referral_redirect"].includes(r.classification.reply_classification)).length;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <div className="flex flex-wrap gap-1.5">
          {counts.map(({ c, n }) => {
            const meta = REPLY_CLASS_META[c];
            return (
              <button
                key={c}
                onClick={() => setCls(cls === c ? "all" : c)}
                className={cx("flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors", cls === c ? "border-accent/50 bg-accent/5" : "border-line bg-panel hover:border-faint")}
              >
                <Badge tone={meta.tone}>{c}</Badge>
                <span className="tabular-nums text-[13px] text-ink">{n}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-4 rounded-lg border border-line bg-panel px-4 py-2 text-[12px]">
          <div>
            <div className="tabular-nums text-[18px] font-semibold text-ink">{accuracy === null ? all.length : `${Math.round(accuracy * 100)}%`}</div>
            <div className="text-faint">{accuracy === null ? "replies classified" : "classifier vs. human label"}</div>
          </div>
          <div className="h-8 w-px bg-line" />
          <div>
            <div className="tabular-nums text-[18px] font-semibold text-good">{handRaisers}</div>
            <div className="text-faint">hand-raisers routed</div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter by prospect, company, reply text…"
            className="w-full rounded-lg border border-line bg-panel py-2 pl-9 pr-3 text-[12.5px] text-ink outline-none placeholder:text-faint focus:border-accent/50"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented options={variants} value={variant} onChange={setVariant} all="All variants" />
          <div className="flex rounded-lg border border-line bg-sunk p-1 text-[12px]">
            {(["hubspot", "attio"] as const).map((c) => (
              <button key={c} onClick={() => setCrm(c)} className={cx("rounded-md px-2.5 py-1", crm === c ? "bg-panel text-ink ring-1 ring-line" : "text-dim")}>
                {c === "hubspot" ? "HubSpot" : "Attio"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {live && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 text-[12px]">
          <span className="text-dim">Write the {rows.length} visible classifications back to HubSpot (ensemble_* properties only).</span>
          <button disabled={writeState.busy || !rows.length} onClick={() => writeBack(true)} className="rounded-md border border-line px-3 py-1.5 text-ink hover:bg-sunk disabled:opacity-40">Dry run</button>
          {writeState.confirm && (
            <button disabled={writeState.busy} onClick={() => writeBack(false)} className="rounded-md bg-ink px-3 py-1.5 font-medium text-bg disabled:opacity-40">Confirm: write to HubSpot</button>
          )}
          {writeState.msg && <span className="text-dim">{writeState.msg}</span>}
        </div>
      )}

      <Card title="Reply triage feed" icon={<Inbox size={14} />} right={<span className="tabular-nums text-[11px] text-faint">{rows.length} of {all.length} replies · {campaignCount} campaigns</span>}>
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead className="border-b border-line text-[11px] text-dim">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Prospect</th>
                <th className="px-3 py-2 text-left font-medium">Company &amp; ICP</th>
                <th className="px-3 py-2 text-left font-medium">Variant</th>
                <th className="px-3 py-2 text-left font-medium">Reply</th>
                <th className="px-3 py-2 text-left font-medium">Classification</th>
                <th className="px-3 py-2 text-left font-medium">Objection / signal</th>
                <th className="px-3 py-2 text-right font-medium">Writeback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {rows.map((r) => {
                const meta = REPLY_CLASS_META[r.classification.reply_classification];
                const isOpen = open === r.id;
                return (
                  <Fragment key={r.id}>
                    <tr className={cx("cursor-pointer align-top hover:bg-sunk/60", isOpen && "bg-sunk/60")} onClick={() => setOpen(isOpen ? null : r.id)}>
                      <td className="whitespace-nowrap px-3 py-3">
                        <div className="font-medium text-ink">{r.prospect.firstName} {r.prospect.lastName}</div>
                        <div className="text-[11px] text-faint">{r.prospect.title}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <div className="text-ink">{r.prospect.company}</div>
                        <div className="text-[11px] text-faint">{r.prospect.icp}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <div className="tabular-nums text-[11px] text-dim">{r.campaign.id} · {r.campaign.variant.split(":")[0]}</div>
                        <div className="text-[11px] text-faint">{(r.campaign.variant.split(":")[1] ?? "").trim()}</div>
                      </td>
                      <td className="min-w-[260px] max-w-[340px] px-3 py-3 text-dim">“{r.snippet}”</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <Badge tone={meta.tone}>{r.classification.reply_classification}</Badge>
                        <div className="mt-1 tabular-nums text-[10.5px] text-faint">conf {r.classification.confidence.toFixed(2)}{r.correct === false && <span className="text-warn"> · review</span>}</div>
                      </td>
                      <td className="min-w-[180px] px-3 py-3">
                        <div className="text-[12px] text-ink">{r.classification.objection_theme}</div>
                        <div className="text-[11px] text-faint">{r.signal}</div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <span className="inline-flex items-center gap-1 text-[11px] text-dim">
                          <Webhook size={12} /> {crm === "hubspot" ? "HubSpot" : "Attio"}
                          <ChevronDown size={13} className={cx("transition-transform", isOpen && "rotate-180")} />
                        </span>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-sunk/40">
                        <td colSpan={7} className="px-3 pb-4 pt-1">
                          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
                            <div>
                              <div className="mb-1.5 tabular-nums text-[11px] text-faint">{crm === "hubspot" ? r.writeback.hubspot.endpoint : r.writeback.attio.endpoint}</div>
                              <JsonView data={crm === "hubspot" ? { properties: r.writeback.hubspot.properties } : { data: { values: r.writeback.attio.values } }} className="max-h-64" />
                            </div>
                            <div className="space-y-2 text-[11.5px]">
                              <div className="rounded-lg border border-line bg-panel p-3">
                                <div className="text-faint">Next action</div>
                                <div className="mt-0.5 tabular-nums text-ink">{r.writeback.hubspot.properties.ensemble_next_action}</div>
                              </div>
                              <div className="rounded-lg border border-line bg-panel p-3">
                                <div className="text-faint">Canonical key</div>
                                <div className="mt-0.5 tabular-nums text-ink">{r.prospect.keys.company_contact_hash}</div>
                                <div className="mt-0.5 tabular-nums text-[10.5px] text-faint">{r.prospect.keys.linkedin_slug} · {r.prospect.keys.root_domain}</div>
                              </div>
                              <div className="rounded-lg border border-line bg-panel p-3">
                                <div className="text-faint">Opener that earned this reply</div>
                                <div className="mt-0.5 leading-relaxed text-dim">{r.prospect.opener}</div>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-10 text-center text-dim">No replies match those filters.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
