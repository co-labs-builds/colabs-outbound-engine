"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Database, Link2, Loader2, Radio } from "lucide-react";
import type { ConnStatus } from "./Connect";
import { Badge, Card, cx } from "./ui";

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (id: string, text: string) =>
    navigator.clipboard.writeText(text).then(() => {
      setCopied(id);
      setTimeout(() => setCopied(null), 1400);
    });
  return { copied, copy };
}

function CopyBtn({ id, text, c }: { id: string; text: string; c: ReturnType<typeof useCopy> }) {
  return (
    <button onClick={() => c.copy(id, text)} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-[11px] text-dim hover:text-ink">
      {c.copied === id ? <Check size={11} className="text-good" /> : <Copy size={11} />} {c.copied === id ? "Copied" : "Copy"}
    </button>
  );
}

export function DatabaseCard({ status }: { status: ConnStatus }) {
  const db = status.db;
  return (
    <Card title="Single source of truth" icon={<Database size={14} />} right={db ? <Badge tone={db.ok ? "good" : "bad"}>{db.backend === "postgres" ? "Postgres" : "Local files"}</Badge> : null}>
      <div className="space-y-2 p-4 text-[12.5px] leading-relaxed text-dim">
        <p>
          Every send, open, click, attachment view, LinkedIn touch, reply, booking, show-up and call transcript from every tool lands in one table, matched to one person (email and LinkedIn merged) and one company.
        </p>
        <div className="flex items-baseline gap-2 tabular-nums text-[12px]">
          <span className="text-[20px] font-semibold text-ink">{(db?.touches ?? 0).toLocaleString("en-US")}</span> events stored
        </div>
        {db?.backend === "local" && (
          <p className="text-[11.5px]">
            Running on local files. To deploy, set <code className="font-mono text-ink">DATABASE_URL</code> to any Postgres (Supabase works; use the pooled connection string). Tables are created on first use.
          </p>
        )}
        {db?.error && <p className="text-[11.5px] text-bad">{db.error}</p>}
      </div>
    </Card>
  );
}

const TOOLS: {
  id: string;
  name: string;
  what: string;
  events: string;
  where: string;
  secret?: { name: string; label: string };
  extraSecret?: { name: string; label: string };
}[] = [
  { id: "emailbison", name: "EmailBison", what: "Email sends, opens, replies, bounces, unsubscribes", events: "email_sent, email_opened, lead_replied, untracked_reply_received, email_bounced, lead_unsubscribed", where: "Settings → Webhooks → add URL, tick the events. Turn on open tracking per campaign." },
  { id: "heyreach", name: "HeyReach", what: "LinkedIn connection requests, accepts, messages, replies", events: "CONNECTION_REQUEST_SENT, CONNECTION_REQUEST_ACCEPTED, MESSAGE_SENT, INMAIL_SENT, EVERY_MESSAGE_REPLY_RECEIVED, VIEWED_PROFILE", where: "Settings → Integrations → Webhooks. One webhook per event, all to the same URL." },
  { id: "lemlist", name: "Lemlist", what: "Email and LinkedIn: sends, opens, clicks, invites, accepts, replies", events: "All events (register without a type)", where: "POST /api/hooks with this URL as targetUrl, no type. Lemlist allows one webhook per URL." },
  { id: "calcom", name: "Cal.com", what: "Bookings, reschedules, cancels, no-shows, Cal Video transcripts", events: "BOOKING_CREATED, BOOKING_RESCHEDULED, BOOKING_CANCELLED, BOOKING_NO_SHOW_UPDATED, AFTER_GUESTS_CAL_VIDEO_NO_SHOW, RECORDING_TRANSCRIPTION_GENERATED", where: "Settings → Developer → Webhooks. Set a secret and paste it here.", secret: { name: "CALCOM_WEBHOOK_SECRET", label: "Webhook secret" } },
  { id: "fathom", name: "Fathom", what: "Call transcripts (speaker-labeled) and show-ups", events: "New meeting content ready, with include_transcript on", where: "Settings → API Access → Webhooks. Paste the whsec_ secret here.", secret: { name: "FATHOM_WEBHOOK_SECRET", label: "Webhook secret (whsec_…)" } },
  { id: "unipile", name: "Unipile", what: "LinkedIn and WhatsApp messages (sent and received), LinkedIn accepts", events: "messaging: message_received · users: new_relation", where: "POST /api/v1/webhooks twice (source messaging, then users) with this URL as request_url. Unipile doesn't sign webhooks, so the ?key= in the URL is the auth.", secret: { name: "UNIPILE_SELF_IDS", label: "Your own provider ids (only if sent messages show up as replies)" } },
  { id: "fireflies", name: "Fireflies", what: "Call transcripts and show-ups", events: "meeting.transcribed (webhooks V2)", where: "app.fireflies.ai/integrations/api/webhook. The transcript is fetched with your API key.", secret: { name: "FIREFLIES_API_KEY", label: "API key (to fetch transcripts)" }, extraSecret: { name: "FIREFLIES_WEBHOOK_SECRET", label: "Signing secret (optional)" } },
];

export function SourcesCard({ status, refresh }: { status: ConnStatus; refresh: () => void }) {
  const c = useCopy();
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const key = status.clay.ingestKey;
  return (
    <Card title="Direct webhooks · one URL per tool" icon={<Radio size={14} />} right={<span className="text-[11px] text-faint">use these for any tool Composio doesn&apos;t cover</span>}>
      <div className="divide-y divide-line/60">
        {TOOLS.map((t) => {
          const url = `${origin}/api/hooks/${t.id}?key=${key}`;
          return (
            <div key={t.id} className="grid gap-3 p-4 lg:grid-cols-[160px_minmax(0,1fr)_minmax(0,0.9fr)]">
              <div>
                <div className="text-[13px] font-medium text-ink">{t.name}</div>
                <div className="mt-0.5 text-[11.5px] text-dim">{t.what}</div>
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-md bg-sunk px-2 py-1.5 font-mono text-[10.5px] text-dim" title={url}>{url.replace(key, key.slice(0, 8) + "••••")}</code>
                  <CopyBtn id={t.id} text={url} c={c} />
                </div>
                <div className="text-[11px] text-faint"><span className="text-dim">Events:</span> {t.events}</div>
              </div>
              <div className="space-y-2 text-[11.5px] text-dim">
                <p>{t.where}</p>
                {t.secret && <SecretInput name={t.secret.name} label={t.secret.label} set={Boolean(status.secrets?.[t.secret.name])} readOnly={status.readOnlyHost} refresh={refresh} />}
                {t.extraSecret && <SecretInput name={t.extraSecret.name} label={t.extraSecret.label} set={Boolean(status.secrets?.[t.extraSecret.name])} readOnly={status.readOnlyHost} refresh={refresh} />}
              </div>
            </div>
          );
        })}
      </div>
      <p className="border-t border-line px-4 py-2.5 text-[11px] text-faint">
        The key in each URL is your ingest key (same as Clay). Replays are safe: every event has a stable id, so duplicates are dropped. Website visitors (RB2B, Claydar) and anything else can post to <code className="font-mono">/api/events/site_visit</code> and the other event types listed in the README.
      </p>
    </Card>
  );
}

function SecretInput({ name, label, set, readOnly, refresh }: { name: string; label: string; set: boolean; readOnly: boolean; refresh: () => void }) {
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save(value: string | null) {
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/connections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ service: "secret", name, value }) }).then((x) => x.json());
    setBusy(false);
    if (r.error) setErr(r.error);
    else {
      setV("");
      refresh();
    }
  }
  if (set)
    return (
      <div className="flex items-center gap-2">
        <Badge tone="good">{label} saved</Badge>
        {!readOnly && <button onClick={() => save(null)} className="text-[11px] text-faint underline hover:text-ink">remove</button>}
      </div>
    );
  return (
    <div className="flex items-center gap-1.5">
      <input value={v} onChange={(e) => setV(e.target.value)} type="password" placeholder={label} disabled={readOnly} className="min-w-0 flex-1 rounded-md border border-line bg-sunk px-2 py-1 font-mono text-[11px] text-ink outline-none" />
      <button onClick={() => save(v)} disabled={!v || busy || readOnly} className="rounded-md border border-line px-2 py-1 text-[11px] text-ink disabled:opacity-40">{busy ? <Loader2 size={11} className="animate-spin" /> : "Save"}</button>
      {err && <span className="text-[11px] text-bad">{err}</span>}
    </div>
  );
}

interface Asset {
  id: string;
  url: string;
  label: string;
  pain: string;
}

const PAINS = ["Proof it works at our stage", "Agency already in place", "Timing / bandwidth", "Data quality / dedupe", "Board CAC pressure", "How it works / implementation"];

export function AssetsCard() {
  const c = useCopy();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [form, setForm] = useState({ url: "", label: "", pain: PAINS[0] });
  const [err, setErr] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
    fetch("/api/assets").then((r) => r.json()).then((a) => Array.isArray(a) && setAssets(a)).catch(() => {});
  }, []);
  async function add() {
    setErr(null);
    const r = await fetch("/api/assets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) }).then((x) => x.json());
    if (r.error) return setErr(r.error);
    setAssets((a) => [r, ...a]);
    setForm({ url: "", label: "", pain: form.pain });
  }
  return (
    <Card title="Tracked attachments" icon={<Link2 size={14} />} right={<span className="text-[11px] text-faint">case studies, Looms, one-pagers</span>}>
      <div className="space-y-3 p-4">
        <p className="text-[12px] leading-relaxed text-dim">
          Campaign emails can&apos;t carry attachments, and no sending tool reports whether one was read. Send each asset as a tracked link instead. When the prospect opens it, the timeline records who, which asset, and the objection it answers, then forwards them to the file. Link scanners are filtered out.
        </p>
        <div className="grid gap-2 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://… (PDF, Loom, Notion page)" className="rounded-md border border-line bg-sunk px-2.5 py-1.5 text-[12px] text-ink outline-none" />
          <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Label, e.g. Series B case study" className="rounded-md border border-line bg-sunk px-2.5 py-1.5 text-[12px] text-ink outline-none" />
          <select value={form.pain} onChange={(e) => setForm({ ...form, pain: e.target.value })} className="rounded-md border border-line bg-sunk px-2 py-1.5 text-[12px] text-ink outline-none">
            {PAINS.map((p) => <option key={p}>{p}</option>)}
          </select>
          <button onClick={add} disabled={!form.url || !form.label} className="rounded-md bg-ink px-3 py-1.5 text-[12px] font-medium text-bg disabled:opacity-40">Create link</button>
        </div>
        {err && <p className="text-[11.5px] text-bad">{err}</p>}
        {assets.length > 0 && (
          <ul className="divide-y divide-line/60 rounded-lg border border-line">
            {assets.map((a) => {
              const link = `${origin}/a/${a.id}?e={{email}}`;
              return (
                <li key={a.id} className="flex items-center gap-3 px-3 py-2 text-[12px]">
                  <div className="min-w-0 flex-1">
                    <div className="text-ink">{a.label} <span className="text-faint">· answers “{a.pain || "untagged"}”</span></div>
                    <code className="block truncate font-mono text-[10.5px] text-dim">{link}</code>
                  </div>
                  <CopyBtn id={a.id} text={link} c={c} />
                </li>
              );
            })}
          </ul>
        )}
        <p className={cx("text-[11px] text-faint")}>Replace <code className="font-mono">{"{{email}}"}</code> with your sequencer&apos;s merge tag for the lead&apos;s email. For LinkedIn messages, pass the profile URL tag as <code className="font-mono">li=</code> instead.</p>
      </div>
    </Card>
  );
}
