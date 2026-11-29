"use client";

import { useCallback, useEffect, useState } from "react";
import { BookMarked, Brain, FlaskConical, Inbox, Loader2, Moon, Network, Plug, RefreshCw, ScanText, Sun } from "lucide-react";
import Insights from "@/components/Insights";
import Playbook from "@/components/Playbook";
import type { Dataset } from "@/lib/schema";
import Leaderboard from "@/components/Leaderboard";
import Sandbox from "@/components/Sandbox";
import ReplyTriage from "@/components/ReplyTriage";
import Architecture from "@/components/Architecture";
import Connect, { type ConnStatus } from "@/components/Connect";
import { cx } from "@/components/ui";
import type { Campaign } from "@/data/mockExperiments";
import type { ReplyView } from "@/lib/views";

const TABS = [
  { id: "leaderboard", label: "Experiment Leaderboard", icon: FlaskConical, blurb: "Every experiment, ranked on meetings booked, not replies." },
  { id: "sandbox", label: "Pre-Send Sandbox", icon: ScanText, blurb: "Raw job post in, evidence-locked opener out. Cell limits, dedupe and clichés checked before any spend." },
  { id: "replies", label: "Reply Triage", icon: Inbox, blurb: "Every reply classified, every objection tagged, every intent written back to the CRM." },
  { id: "insights", label: "Insights", icon: Brain, blurb: "Every account, send and reply joined, then mined for what actually books meetings." },
  { id: "playbook", label: "Playbook", icon: BookMarked, blurb: "What Insights learns, turned into rules every new opener follows. It tightens with every reply, meeting and call." },
  { id: "architecture", label: "n8n Architecture", icon: Network, blurb: "The production pipeline behind this dashboard. Click a node to inspect it." },
  { id: "connect", label: "Connect", icon: Plug, blurb: "Connect every outbound tool to one database. Keys are tested before they're saved and never leave the server." },
] as const;

type TabId = (typeof TABS)[number]["id"];
type Mode = "demo" | "live";

interface LiveData {
  loading: boolean;
  error: string | null;
  campaigns: Campaign[] | null;
  replies: ReplyView[] | null;
  dataset: Dataset | null;
  datasetError: string | null;
  dedupeCaught: number;
  contactCount: number;
  fetchedAt: string | null;
}

const EMPTY_LIVE: LiveData = { loading: false, error: null, campaigns: null, replies: null, dataset: null, datasetError: null, dedupeCaught: 0, contactCount: 0, fetchedAt: null };

export default function Page() {
  const [tab, setTab] = useState<TabId>("leaderboard");
  const [dark, setDark] = useState(true);
  const [mode, setMode] = useState<Mode>("demo");
  const [status, setStatus] = useState<ConnStatus | null>(null);
  const [live, setLive] = useState<LiveData>(EMPTY_LIVE);

  const refreshStatus = useCallback(() => {
    fetch("/api/connections")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  const loadLive = useCallback(async () => {
    setLive((l) => ({ ...l, loading: true, error: null }));
    try {
      const ev = await fetch("/api/live/dataset?days=180").then((x) => x.json());
      if (ev.error) throw new Error(ev.error);
      const dataset = ev.dataset as Dataset;
      setLive({ loading: false, error: null, campaigns: ev.campaigns, replies: ev.replies, dataset, datasetError: null, dedupeCaught: 0, contactCount: ev.meta?.people ?? 0, fetchedAt: ev.meta?.fetchedAt ?? null });
    } catch (e) {
      setLive((l) => ({ ...l, loading: false, error: e instanceof Error ? e.message : "Failed to load live data" }));
    }
  }, []);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    const fromHash = window.location.hash.replace("#", "") as TabId;
    if (TABS.some((t) => t.id === fromHash)) setTab(fromHash);
    if (localStorage.getItem("ensemble-mode") === "live") setMode("live");
    refreshStatus();
  }, [refreshStatus]);

  const hubspotReady = Boolean(status?.hubspot.connected || (status?.db?.touches ?? 0) > 0);
  const isLive = mode === "live" && hubspotReady;

  useEffect(() => {
    if (isLive && !live.campaigns && !live.loading && !live.error) loadLive();
  }, [isLive, live.campaigns, live.loading, live.error, loadLive]);

  function switchMode(m: Mode) {
    setMode(m);
    localStorage.setItem("ensemble-mode", m);
    if (m === "live") setLive(EMPTY_LIVE);
  }

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("ensemble-theme", next ? "ink" : "paper");
    } catch {}
  }

  function go(id: TabId) {
    setTab(id);
    history.replaceState(null, "", `#${id}`);
  }

  const active = TABS.find((t) => t.id === tab)!;
  const needsLiveData = isLive && (tab === "leaderboard" || tab === "replies" || tab === "insights" || tab === "playbook");

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-bg">
        <div className="mx-auto flex max-w-[1560px] items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-3">
            <div role="img" aria-label="Ensemble" className="ensemble-mark h-7 w-12 bg-ink" />
            <div>
              <div className="text-[13.5px] font-semibold leading-tight text-ink">Ensemble · Outbound Experiment Analyzer</div>
              <div className="text-[11px] text-faint">{isLive ? `Live · ${status?.db?.backend === "postgres" ? "database" : "local store"}${live.fetchedAt ? ` · synced ${new Date(live.fetchedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : ""}` : "Demo · synthetic data"}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-line bg-sunk p-0.5 text-[11.5px]">
              {(["demo", "live"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => (m === "live" && !hubspotReady ? go("connect") : switchMode(m))}
                  title={m === "live" && !hubspotReady ? "Connect a source first" : undefined}
                  className={cx("flex items-center gap-1.5 rounded-md px-2.5 py-1", (m === "live") === isLive ? "bg-panel text-ink ring-1 ring-line" : "text-dim hover:text-ink")}
                >
                  {m === "live" && <span className={cx("h-1.5 w-1.5 rounded-full", hubspotReady ? "bg-good" : "bg-faint")} />}
                  {m === "demo" ? "Demo" : "Live"}
                </button>
              ))}
            </div>
            {isLive && (
              <button onClick={loadLive} disabled={live.loading} aria-label="Refresh live data" className="rounded-md border border-line p-1.5 text-dim hover:text-ink disabled:opacity-40">
                <RefreshCw size={14} className={live.loading ? "animate-spin" : ""} />
              </button>
            )}
            <button onClick={toggleTheme} aria-label="Toggle theme" className="rounded-md border border-line p-1.5 text-dim hover:text-ink">
              {dark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-[1560px] gap-1 overflow-x-auto px-6">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => go(t.id)}
                className={cx(
                  "flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-[12.5px] transition-colors",
                  tab === t.id ? "border-ink text-ink" : "border-transparent text-dim hover:text-ink",
                  t.id === "connect" && "ml-auto",
                )}
              >
                <Icon size={14} />
                {t.label}
                {t.id === "connect" && status && !hubspotReady && <span className="h-1.5 w-1.5 rounded-full bg-warn" />}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-[1560px] px-6 py-6">
        <p className="mb-5 text-[13px] text-dim">{active.blurb}</p>

        {needsLiveData && live.loading && !live.campaigns && (
          <div className="flex items-center gap-2 py-16 text-[13px] text-dim"><Loader2 size={15} className="animate-spin" /> Building the timeline…</div>
        )}
        {needsLiveData && live.error && (
          <div className="mb-5 rounded-lg border border-bad/30 bg-bad/5 px-4 py-3 text-[12.5px] text-bad">
            Couldn&apos;t load live data: {live.error}{" "}
            <button onClick={loadLive} className="underline">Retry</button> or <button onClick={() => switchMode("demo")} className="underline">go back to demo</button>.
          </div>
        )}
        {needsLiveData && live.campaigns && live.campaigns.length === 0 && tab === "leaderboard" && (
          <div className="rounded-xl border border-line bg-panel p-8 text-center text-[13px] text-dim">
            Nothing has been captured yet. Hook up EmailBison, HeyReach or Lemlist on the <button onClick={() => go("connect")} className="text-accent underline">Connect</button> tab and campaigns show up here as sends arrive.
          </div>
        )}

        {tab === "leaderboard" && (!isLive ? <Leaderboard /> : live.campaigns && live.campaigns.length > 0 && <Leaderboard campaigns={live.campaigns} dedupeTotal={live.dedupeCaught} live />)}
        {tab === "sandbox" && <Sandbox />}
        {tab === "replies" && (!isLive ? <ReplyTriage /> : live.replies && <ReplyTriage replies={live.replies} live />)}
        {tab === "insights" && (!isLive ? <Insights /> : live.dataset && <Insights dataset={live.dataset} error={live.datasetError} live />)}
        {tab === "playbook" && (!isLive ? <Playbook /> : live.dataset && <Playbook dataset={live.dataset} live />)}
        {tab === "architecture" && <Architecture />}
        {tab === "connect" && <Connect status={status} refresh={refreshStatus} onGoLive={() => { switchMode("live"); go("leaderboard"); }} />}
      </main>
    </div>
  );
}
