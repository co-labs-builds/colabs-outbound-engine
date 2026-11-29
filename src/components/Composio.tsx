"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, Check, ExternalLink, Loader2, Plug, Zap } from "lucide-react";
import type { ConnStatus } from "./Connect";
import { Badge, Card, cx } from "./ui";

interface Coverage {
  toolkit: string;
  name: string;
  mode: "push" | "pull" | "direct";
  detail: string;
}
interface CzStatus {
  connected: boolean;
  masked?: string;
  webhookSecret?: boolean;
  coverage: Coverage[];
  accounts: { id: string; toolkit: string; status: string; reason: string | null }[];
  error?: string;
}

const MODE: Record<Coverage["mode"], { label: string; tone: "good" | "warm" | "muted" }> = {
  push: { label: "Push", tone: "good" },
  pull: { label: "Pulled on sync", tone: "warm" },
  direct: { label: "Direct", tone: "muted" },
};

export function ComposioCard({ status, refresh }: { status: ConnStatus; refresh: () => void }) {
  const [cz, setCz] = useState<CzStatus | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [log, setLog] = useState<{ toolkit: string; ok: boolean; detail: string }[]>([]);

  const load = useCallback(() => {
    fetch("/api/composio").then((r) => r.json()).then(setCz).catch(() => setCz(null));
  }, []);
  useEffect(load, [load, status.composio?.connected]);

  async function post(url: string, body: unknown) {
    return fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
  }

  async function saveKey(value: string | null) {
    setBusy("key");
    setMsg(null);
    const r = await post("/api/connections", { service: "composio", value });
    setBusy(null);
    if (r.error) return setMsg({ tone: "bad", text: r.error });
    setKey("");
    refresh();
    load();
  }

  async function connect(toolkit: string) {
    setBusy(toolkit);
    setMsg(null);
    const r = await post("/api/composio", { action: "connect", toolkit });
    setBusy(null);
    if (r.error) return setMsg({ tone: "bad", text: r.error });
    window.open(r.url, "_blank", "noopener");
    setMsg({ tone: "good", text: "Finish connecting in the Composio tab, then come back and refresh." });
  }

  async function setup() {
    setBusy("setup");
    setMsg(null);
    const r = await post("/api/composio", { action: "setup" });
    setBusy(null);
    if (r.error) return setMsg({ tone: "bad", text: r.error });
    setLog(r.triggers);
    setMsg({ tone: "good", text: `Event delivery is pointed at this app${r.subscription?.secretSaved ? " and signed" : ""}.` });
    load();
  }

  async function sync() {
    setBusy("sync");
    setMsg(null);
    const r = await post("/api/composio/sync?days=30", {});
    setBusy(null);
    if (r.error) return setMsg({ tone: "bad", text: r.error });
    setLog(r.results.map((x: { toolkit: string; ok: boolean; fetched: number; inserted: number; detail?: string }) => ({ toolkit: x.toolkit, ok: x.ok, detail: x.ok ? `${x.fetched} fetched · ${x.inserted} new events` : x.detail ?? "failed" })));
    refresh();
  }

  const acct = (tk: string) => cz?.accounts.find((a) => a.toolkit === tk);

  return (
    <Card title="Composio · one connector" icon={<Plug size={14} />} right={cz?.connected ? <Badge tone="good">key {cz.masked}</Badge> : <Badge tone="muted">not connected</Badge>}>
      <div className="space-y-3 p-4">
        {!cz?.connected ? (
          <div className="space-y-2">
            <p className="text-[12.5px] leading-relaxed text-dim">
              Connect each tool once inside Composio, and this app gets everything from one place: transcripts are pushed as they happen, and the tools Composio can&apos;t push are pulled on a schedule. Paste a Composio <span className="text-ink">project API key</span> (Settings → API keys).
            </p>
            <div className="flex gap-2">
              <input value={key} onChange={(e) => setKey(e.target.value)} type="password" placeholder="Composio project API key" disabled={status.readOnlyHost} className="min-w-0 flex-1 rounded-md border border-line bg-sunk px-2.5 py-1.5 font-mono text-[12px] text-ink outline-none" />
              <button onClick={() => saveKey(key)} disabled={!key || busy === "key"} className="rounded-md bg-ink px-3 py-1.5 text-[12px] font-medium text-bg disabled:opacity-40">
                {busy === "key" ? <Loader2 size={13} className="animate-spin" /> : "Test & save"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={setup} disabled={busy !== null} className="inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-[12px] font-medium text-bg disabled:opacity-40">
              {busy === "setup" ? <Loader2 size={13} className="animate-spin" /> : <Zap size={13} />} Set up event delivery
            </button>
            <button onClick={sync} disabled={busy !== null} className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-[12px] text-ink disabled:opacity-40">
              {busy === "sync" ? <Loader2 size={13} className="animate-spin" /> : <ArrowDownToLine size={13} />} Sync now (30 days)
            </button>
            {!status.readOnlyHost && <button onClick={() => saveKey(null)} className="text-[11px] text-faint underline hover:text-ink">disconnect</button>}
          </div>
        )}

        {msg && <p className={cx("text-[12px]", msg.tone === "good" ? "text-good" : "text-bad")}>{msg.text}</p>}
        {cz?.error && <p className="text-[12px] text-bad">{cz.error}</p>}

        <table className="w-full text-[12px]">
          <tbody className="divide-y divide-line/60">
            {(cz?.coverage ?? []).map((c) => {
              const a = acct(c.toolkit);
              const result = log.find((l) => l.toolkit === c.name);
              return (
                <tr key={c.toolkit} className="align-top">
                  <td className="py-2 pr-3 text-ink">{c.name}</td>
                  <td className="py-2 pr-3"><Badge tone={MODE[c.mode].tone}>{MODE[c.mode].label}</Badge></td>
                  <td className="py-2 pr-3 text-dim">
                    {c.detail}
                    {result && <div className={cx("mt-0.5 text-[11px]", result.ok ? "text-good" : "text-bad")}>{result.detail}</div>}
                  </td>
                  <td className="py-2 text-right">
                    {c.mode === "direct" ? (
                      <span className="text-[11px] text-faint">see below</span>
                    ) : a?.status === "ACTIVE" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-good"><Check size={11} /> connected</span>
                    ) : cz?.connected ? (
                      <button onClick={() => connect(c.toolkit)} disabled={busy !== null} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] text-ink disabled:opacity-40">
                        {busy === c.toolkit ? <Loader2 size={11} className="animate-spin" /> : <ExternalLink size={11} />} {a ? a.status.toLowerCase() : "Connect"}
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-[11px] leading-relaxed text-faint">
          Composio has no EmailBison or RB2B integration, and Lemlist, HeyReach and Cal.com have no event triggers there, only read tools. So the Composio path covers connection and transcripts in real time, and pulls the rest. For real-time email and LinkedIn events, also add the direct webhooks below; duplicates are dropped. To pull on a schedule, have a cron call <code className="font-mono">POST /api/composio/sync?key=…</code>.
        </p>
      </div>
    </Card>
  );
}
